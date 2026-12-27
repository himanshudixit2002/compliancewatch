"""Domain types and repository protocol for enterprise API keys and impersonation records."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

from domain_kernel.ids import TenantId


@dataclass(frozen=True, slots=True)
class ApiKeyRecord:
    id: UUID
    tenant_id: TenantId
    label: str
    prefix: str
    key_hash: str
    scopes: tuple[str, ...]
    created_by: str | None
    created_at: datetime
    revoked_at: datetime | None = None


@dataclass(frozen=True, slots=True)
class CreatedApiKey:
    record: ApiKeyRecord
    raw_key: str


@dataclass(frozen=True, slots=True)
class ImpersonationRecord:
    id: UUID
    tenant_id: TenantId
    actor_id: str | None
    reason: str
    duration_minutes: int
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None


class EnterpriseStore(Protocol):
    def create_api_key(self, record: ApiKeyRecord) -> None: ...

    def list_api_keys(self, tenant_id: TenantId) -> Sequence[ApiKeyRecord]: ...

    def revoke_api_key(self, tenant_id: TenantId, key_id: UUID, at: datetime) -> bool: ...

    def find_api_key_by_hash(self, tenant_id: TenantId, key_hash: str) -> ApiKeyRecord | None: ...

    def record_impersonation(self, record: ImpersonationRecord) -> None: ...

    def list_impersonations(self, tenant_id: TenantId) -> Sequence[ImpersonationRecord]: ...

    def revoke_impersonation(
        self, tenant_id: TenantId, impersonation_id: UUID, at: datetime
    ) -> bool: ...
