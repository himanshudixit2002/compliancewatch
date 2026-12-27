"""Postgres implementation of WebhookStore (RLS-scoped per tenant)."""

from collections.abc import Sequence
from datetime import UTC
from typing import Any
from uuid import UUID

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    Uuid,
    create_engine,
    delete,
    insert,
    select,
    text,
)
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool

from domain_kernel.ids import TenantId
from notification.domain.webhooks import WebhookDelivery, WebhookRecord

_meta = MetaData()

webhook_table = Table(
    "webhook",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("tenant_id", Uuid, nullable=False),
    Column("url", Text, nullable=False),
    Column("events", JSON, nullable=False),
    Column("secret_prefix", String(16), nullable=False),
    Column("secret_hash", String(64), nullable=False),
    Column("secret_ciphertext", Text, nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

webhook_delivery_table = Table(
    "webhook_delivery",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("webhook_id", Uuid, nullable=False),
    Column("tenant_id", Uuid, nullable=False),
    Column("event_type", String(80), nullable=False),
    Column("status_code", Integer, nullable=True),
    Column("succeeded", Boolean, nullable=False),
    Column("attempted_at", DateTime(timezone=True), nullable=False),
)


class PostgresWebhookStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @classmethod
    def from_url(cls, database_url: str) -> "PostgresWebhookStore":
        return cls(create_engine(database_url, poolclass=NullPool))

    def _set_tenant(self, conn: Any, tenant_id: TenantId) -> None:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :tid, true)"),
            {"tid": str(tenant_id.value)},
        )

    def add(self, record: WebhookRecord) -> None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, record.tenant_id)
            conn.execute(
                insert(webhook_table).values(
                    id=record.id,
                    tenant_id=record.tenant_id.value,
                    url=record.url,
                    events=list(record.events),
                    secret_prefix=record.secret_prefix,
                    secret_hash=record.secret_hash,
                    secret_ciphertext=record.secret_ciphertext,
                    created_at=record.created_at,
                )
            )

    def list(self, tenant_id: TenantId) -> Sequence[WebhookRecord]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(webhook_table)
                .where(webhook_table.c.tenant_id == tenant_id.value)
                .order_by(webhook_table.c.created_at.desc(), webhook_table.c.id.desc())
            ).mappings()
            return [_row_to_webhook(row) for row in rows]

    def get(self, tenant_id: TenantId, webhook_id: UUID) -> WebhookRecord | None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            row = (
                conn.execute(
                    select(webhook_table).where(
                        webhook_table.c.tenant_id == tenant_id.value,
                        webhook_table.c.id == webhook_id,
                    )
                )
                .mappings()
                .first()
            )
            return None if row is None else _row_to_webhook(row)

    def delete(self, tenant_id: TenantId, webhook_id: UUID) -> bool:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            res = conn.execute(
                delete(webhook_table).where(
                    webhook_table.c.tenant_id == tenant_id.value,
                    webhook_table.c.id == webhook_id,
                )
            )
            return bool(res.rowcount)

    def add_delivery(self, delivery: WebhookDelivery) -> None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, delivery.tenant_id)
            conn.execute(
                insert(webhook_delivery_table).values(
                    id=delivery.id,
                    webhook_id=delivery.webhook_id,
                    tenant_id=delivery.tenant_id.value,
                    event_type=delivery.event_type,
                    status_code=delivery.status_code,
                    succeeded=delivery.succeeded,
                    attempted_at=delivery.attempted_at,
                )
            )

    def deliveries(self, tenant_id: TenantId, webhook_id: UUID) -> Sequence[WebhookDelivery]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(webhook_delivery_table)
                .where(
                    webhook_delivery_table.c.tenant_id == tenant_id.value,
                    webhook_delivery_table.c.webhook_id == webhook_id,
                )
                .order_by(
                    webhook_delivery_table.c.attempted_at.desc(),
                    webhook_delivery_table.c.id.desc(),
                )
            ).mappings()
            return [
                WebhookDelivery(
                    id=row["id"],
                    webhook_id=row["webhook_id"],
                    tenant_id=TenantId(row["tenant_id"]),
                    event_type=row["event_type"],
                    status_code=row["status_code"],
                    succeeded=bool(row["succeeded"]),
                    attempted_at=row["attempted_at"].astimezone(UTC),
                )
                for row in rows
            ]


def _row_to_webhook(row: Any) -> WebhookRecord:
    return WebhookRecord(
        id=row["id"],
        tenant_id=TenantId(row["tenant_id"]),
        url=row["url"],
        events=tuple(row["events"] or ()),
        secret_prefix=row["secret_prefix"],
        secret_hash=row["secret_hash"],
        created_at=row["created_at"].astimezone(UTC),
        secret_ciphertext=row.get("secret_ciphertext"),
    )
