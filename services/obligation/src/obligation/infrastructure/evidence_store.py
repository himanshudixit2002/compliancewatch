"""Postgres implementation of EvidenceStore (RLS-scoped per tenant)."""

from collections.abc import Sequence
from datetime import UTC
from typing import Any
from uuid import UUID

from sqlalchemy import (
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

from domain_kernel.ids import ObligationId, TenantId
from obligation.domain.evidence import EvidenceRecord

_meta = MetaData()

evidence_table = Table(
    "obligation_evidence",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("tenant_id", Uuid, nullable=False),
    Column("obligation_id", Uuid, nullable=False),
    Column("filename", String(200), nullable=False),
    Column("content_type", String(120), nullable=False),
    Column("size_bytes", Integer, nullable=False),
    Column("sha256", String(64), nullable=False),
    Column("note", Text, nullable=False),
    Column("uploaded_by", String(128), nullable=True),
    Column("uploaded_at", DateTime(timezone=True), nullable=False),
)


class PostgresEvidenceStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @classmethod
    def from_url(cls, database_url: str) -> "PostgresEvidenceStore":
        return cls(create_engine(database_url, poolclass=NullPool))

    def _set_tenant(self, conn: Any, tenant_id: TenantId) -> None:
        conn.execute(
            text("SELECT set_config('app.tenant_id', :tid, true)"),
            {"tid": str(tenant_id.value)},
        )

    def add(self, record: EvidenceRecord) -> None:
        with self._engine.begin() as conn:
            self._set_tenant(conn, record.tenant_id)
            conn.execute(
                insert(evidence_table).values(
                    id=record.id,
                    tenant_id=record.tenant_id.value,
                    obligation_id=record.obligation_id.value,
                    filename=record.filename,
                    content_type=record.content_type,
                    size_bytes=record.size_bytes,
                    sha256=record.sha256,
                    note=record.note,
                    uploaded_by=record.uploaded_by,
                    uploaded_at=record.uploaded_at,
                )
            )

    def list(self, tenant_id: TenantId, obligation_id: ObligationId) -> Sequence[EvidenceRecord]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(evidence_table)
                .where(
                    evidence_table.c.tenant_id == tenant_id.value,
                    evidence_table.c.obligation_id == obligation_id.value,
                )
                .order_by(evidence_table.c.uploaded_at.desc(), evidence_table.c.id.desc())
            ).mappings()
            return [
                EvidenceRecord(
                    id=row["id"],
                    tenant_id=TenantId(row["tenant_id"]),
                    obligation_id=ObligationId(row["obligation_id"]),
                    filename=row["filename"],
                    content_type=row["content_type"],
                    size_bytes=row["size_bytes"],
                    sha256=row["sha256"],
                    note=row["note"],
                    uploaded_by=row["uploaded_by"],
                    uploaded_at=row["uploaded_at"].astimezone(UTC),
                )
                for row in rows
            ]

    def list_for_tenant(self, tenant_id: TenantId) -> Sequence[EvidenceRecord]:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            rows = conn.execute(
                select(evidence_table)
                .where(evidence_table.c.tenant_id == tenant_id.value)
                .order_by(evidence_table.c.uploaded_at.asc(), evidence_table.c.id.asc())
            ).mappings()
            return [
                EvidenceRecord(
                    id=row["id"],
                    tenant_id=TenantId(row["tenant_id"]),
                    obligation_id=ObligationId(row["obligation_id"]),
                    filename=row["filename"],
                    content_type=row["content_type"],
                    size_bytes=row["size_bytes"],
                    sha256=row["sha256"],
                    note=row["note"],
                    uploaded_by=row["uploaded_by"],
                    uploaded_at=row["uploaded_at"].astimezone(UTC),
                )
                for row in rows
            ]

    def delete(self, tenant_id: TenantId, obligation_id: ObligationId, evidence_id: UUID) -> bool:
        with self._engine.begin() as conn:
            self._set_tenant(conn, tenant_id)
            res = conn.execute(
                delete(evidence_table).where(
                    evidence_table.c.tenant_id == tenant_id.value,
                    evidence_table.c.obligation_id == obligation_id.value,
                    evidence_table.c.id == evidence_id,
                )
            )
            return bool(res.rowcount)
