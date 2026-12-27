"""Enterprise identity extensions: API keys, audited impersonation records, and SSO exchange."""

import hashlib
import secrets
import threading
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from domain_kernel.ids import TenantId
from identity.domain.enterprise import (
    ApiKeyRecord,
    CreatedApiKey,
    EnterpriseStore,
    ImpersonationRecord,
)

API_KEY_PREFIX_LEN = 8
MAX_LABEL_LEN = 120


class MemoryEnterpriseStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._keys: dict[UUID, ApiKeyRecord] = {}
        self._impersonations: list[ImpersonationRecord] = []

    def create_api_key(self, record: ApiKeyRecord) -> None:
        with self._lock:
            self._keys[record.id] = record

    def list_api_keys(self, tenant_id: TenantId) -> Sequence[ApiKeyRecord]:
        with self._lock:
            items = [rec for rec in self._keys.values() if rec.tenant_id == tenant_id]
        items.sort(key=lambda rec: (rec.created_at, rec.id), reverse=True)
        return items

    def revoke_api_key(self, tenant_id: TenantId, key_id: UUID, at: datetime) -> bool:
        with self._lock:
            rec = self._keys.get(key_id)
            if rec is None or rec.tenant_id != tenant_id or rec.revoked_at is not None:
                return False
            self._keys[key_id] = replace(rec, revoked_at=at)
            return True

    def find_api_key_by_hash(self, tenant_id: TenantId, key_hash: str) -> ApiKeyRecord | None:
        with self._lock:
            return next(
                (
                    rec
                    for rec in self._keys.values()
                    if rec.tenant_id == tenant_id and rec.key_hash == key_hash
                ),
                None,
            )

    def record_impersonation(self, record: ImpersonationRecord) -> None:
        with self._lock:
            self._impersonations.append(record)

    def list_impersonations(self, tenant_id: TenantId) -> Sequence[ImpersonationRecord]:
        with self._lock:
            items = [rec for rec in self._impersonations if rec.tenant_id == tenant_id]
        items.sort(key=lambda rec: (rec.created_at, rec.id), reverse=True)
        return items

    def revoke_impersonation(
        self, tenant_id: TenantId, impersonation_id: UUID, at: datetime
    ) -> bool:
        with self._lock:
            for idx, rec in enumerate(self._impersonations):
                if (
                    rec.id == impersonation_id
                    and rec.tenant_id == tenant_id
                    and rec.revoked_at is None
                ):
                    self._impersonations[idx] = replace(rec, revoked_at=at)
                    return True
            return False


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def verify_api_key(
    store: EnterpriseStore, tenant_id: TenantId, raw_key: str
) -> ApiKeyRecord | None:
    if not raw_key.startswith("cw_live_"):
        return None
    rec = store.find_api_key_by_hash(tenant_id, hash_api_key(raw_key))
    if rec is None or rec.revoked_at is not None:
        return None
    return rec


def issue_api_key(
    store: EnterpriseStore,
    *,
    tenant_id: TenantId,
    label: str,
    scopes: Sequence[str],
    created_by: str | None,
) -> CreatedApiKey:
    prefix = secrets.token_hex(API_KEY_PREFIX_LEN // 2)
    secret = secrets.token_urlsafe(24)
    raw = f"cw_live_{prefix}_{secret}"
    key_hash = hash_api_key(raw)
    record = ApiKeyRecord(
        id=uuid4(),
        tenant_id=tenant_id,
        label=label.strip()[:MAX_LABEL_LEN],
        prefix=prefix,
        key_hash=key_hash,
        scopes=tuple(sorted({s.strip() for s in scopes if s.strip()})),
        created_by=created_by,
        created_at=datetime.now(UTC),
    )
    store.create_api_key(record)
    return CreatedApiKey(record=record, raw_key=raw)


def start_impersonation(
    store: EnterpriseStore,
    *,
    tenant_id: TenantId,
    actor_id: str | None,
    reason: str,
    duration_minutes: int,
) -> ImpersonationRecord:
    now = datetime.now(UTC)
    record = ImpersonationRecord(
        id=uuid4(),
        tenant_id=tenant_id,
        actor_id=actor_id,
        reason=reason.strip(),
        duration_minutes=duration_minutes,
        created_at=now,
        expires_at=now + timedelta(minutes=duration_minutes),
    )
    store.record_impersonation(record)
    return record
