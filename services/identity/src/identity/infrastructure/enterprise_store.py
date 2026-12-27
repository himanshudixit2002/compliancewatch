"""Postgres EnterpriseStore (RLS-scoped for tenant API keys and impersonations)."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    JSON,
    Column,
    DateTime,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    Uuid,
    create_engine,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool

from domain_kernel.ids import TenantId
from identity.domain.enterprise import ApiKeyRecord, ImpersonationRecord

_meta = MetaData()

api_key_table = Table(
    "api_key",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("tenant_id", Uuid, nullable=False),
    Column("label", String(120), nullable=False),
    Column("prefix", String(16), nullable=False),
    Column("key_hash", String(64), nullable=False),
    Column("scopes", JSON, nullable=False),
    Column("created_by", String(128), nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("revoked_at", DateTime(timezone=True), nullable=True),
)

impersonation_table = Table(
    "admin_impersonation",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("tenant_id", Uuid, nullable=False),
    Column("actor_id", String(128), nullable=True),
    Column("reason", Text, nullable=False),
    Column("duration_minutes", Integer, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("expires_at", DateTime(timezone=True), nullable=False),
    Column("revoked_at", DateTime(timezone=True), nullable=True),
)


class PostgresEnterpriseStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @classmethod
    def from_url(cls, database_url: str) -> "PostgresEnterpriseStore":
        return cls(create_engine(database_url, poolclass=NullPool))

    def _set_tenant(self, conn: Any, tenant_id: TenantId) -> None:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :tid, true)"),
            {"tid": str(tenant_id.value)},
        )

    def create_api_key(self, record: ApiKeyRecord) -> None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, record.tenant_id)
            conn.execute(
                insert(api_key_table).values(
                    id=record.id,
                    tenant_id=record.tenant_id.value,
                    label=record.label,
                    prefix=record.prefix,
                    key_hash=record.key_hash,
                    scopes=list(record.scopes),
                    created_by=record.created_by,
                    created_at=record.created_at,
                    revoked_at=record.revoked_at,
                )
            )

    def list_api_keys(self, tenant_id: TenantId) -> Sequence[ApiKeyRecord]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(api_key_table)
                .where(api_key_table.c.tenant_id == tenant_id.value)
                .order_by(api_key_table.c.created_at.desc(), api_key_table.c.id.desc())
            ).mappings()
            return [
                ApiKeyRecord(
                    id=row["id"],
                    tenant_id=TenantId(row["tenant_id"]),
                    label=row["label"],
                    prefix=row["prefix"],
                    key_hash=row["key_hash"],
                    scopes=tuple(row["scopes"] or ()),
                    created_by=row["created_by"],
                    created_at=row["created_at"].astimezone(UTC),
                    revoked_at=(
                        None if row["revoked_at"] is None else row["revoked_at"].astimezone(UTC)
                    ),
                )
                for row in rows
            ]

    def revoke_api_key(self, tenant_id: TenantId, key_id: UUID, at: datetime) -> bool:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            result = conn.execute(
                update(api_key_table)
                .where(
                    api_key_table.c.tenant_id == tenant_id.value,
                    api_key_table.c.id == key_id,
                    api_key_table.c.revoked_at.is_(None),
                )
                .values(revoked_at=at)
            )
            return bool(result.rowcount)

    def find_api_key_by_hash(self, tenant_id: TenantId, key_hash: str) -> ApiKeyRecord | None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            row = (
                conn.execute(
                    select(api_key_table).where(
                        api_key_table.c.tenant_id == tenant_id.value,
                        api_key_table.c.key_hash == key_hash,
                    )
                )
                .mappings()
                .first()
            )
            if row is None:
                return None
            return ApiKeyRecord(
                id=row["id"],
                tenant_id=TenantId(row["tenant_id"]),
                label=row["label"],
                prefix=row["prefix"],
                key_hash=row["key_hash"],
                scopes=tuple(row["scopes"] or ()),
                created_by=row["created_by"],
                created_at=row["created_at"].astimezone(UTC),
                revoked_at=(
                    None if row["revoked_at"] is None else row["revoked_at"].astimezone(UTC)
                ),
            )

    def record_impersonation(self, record: ImpersonationRecord) -> None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, record.tenant_id)
            conn.execute(
                insert(impersonation_table).values(
                    id=record.id,
                    tenant_id=record.tenant_id.value,
                    actor_id=record.actor_id,
                    reason=record.reason,
                    duration_minutes=record.duration_minutes,
                    created_at=record.created_at,
                    expires_at=record.expires_at,
                    revoked_at=record.revoked_at,
                )
            )

    def list_impersonations(self, tenant_id: TenantId) -> Sequence[ImpersonationRecord]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(impersonation_table)
                .where(impersonation_table.c.tenant_id == tenant_id.value)
                .order_by(impersonation_table.c.created_at.desc(), impersonation_table.c.id.desc())
            ).mappings()
            return [
                ImpersonationRecord(
                    id=row["id"],
                    tenant_id=TenantId(row["tenant_id"]),
                    actor_id=row["actor_id"],
                    reason=row["reason"],
                    duration_minutes=row["duration_minutes"],
                    created_at=row["created_at"].astimezone(UTC),
                    expires_at=row["expires_at"].astimezone(UTC),
                    revoked_at=(
                        None if row["revoked_at"] is None else row["revoked_at"].astimezone(UTC)
                    ),
                )
                for row in rows
            ]

    def revoke_impersonation(
        self, tenant_id: TenantId, impersonation_id: UUID, at: datetime
    ) -> bool:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            result = conn.execute(
                update(impersonation_table)
                .where(
                    impersonation_table.c.tenant_id == tenant_id.value,
                    impersonation_table.c.id == impersonation_id,
                    impersonation_table.c.revoked_at.is_(None),
                )
                .values(revoked_at=at)
            )
            return bool(result.rowcount)
