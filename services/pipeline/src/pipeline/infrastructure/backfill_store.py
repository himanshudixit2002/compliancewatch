"""Postgres implementation of BackfillStore (global platform table)."""

from collections.abc import Sequence
from datetime import UTC
from uuid import UUID

from sqlalchemy import (
    Column,
    Date,
    DateTime,
    MetaData,
    String,
    Table,
    Text,
    Uuid,
    create_engine,
    insert,
    select,
    update,
)
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool

from pipeline.domain.backfills import BackfillRecord

_meta = MetaData()

backfill_table = Table(
    "pipeline_backfill",
    _meta,
    Column("id", Uuid, primary_key=True),
    Column("source_key", String(63), nullable=False),
    Column("date_from", Date, nullable=False),
    Column("date_to", Date, nullable=False),
    Column("reason", Text, nullable=False),
    Column("actor_id", Uuid, nullable=False),
    Column("status", String(24), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)


class PostgresBackfillStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @classmethod
    def from_url(cls, database_url: str) -> "PostgresBackfillStore":
        return cls(create_engine(database_url, poolclass=NullPool))

    def add(self, record: BackfillRecord) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                insert(backfill_table).values(
                    id=record.id,
                    source_key=record.source_key,
                    date_from=record.date_from,
                    date_to=record.date_to,
                    reason=record.reason,
                    actor_id=record.actor_id,
                    status=record.status,
                    created_at=record.created_at,
                )
            )

    def get(self, backfill_id: UUID) -> BackfillRecord | None:
        with self._engine.begin() as conn:
            row = (
                conn.execute(select(backfill_table).where(backfill_table.c.id == backfill_id))
                .mappings()
                .first()
            )
            if row is None:
                return None
            return BackfillRecord(
                id=row["id"],
                source_key=row["source_key"],
                date_from=row["date_from"],
                date_to=row["date_to"],
                reason=row["reason"],
                actor_id=row["actor_id"],
                status=row["status"],
                created_at=row["created_at"].astimezone(UTC),
            )

    def list(self, *, limit: int = 50) -> Sequence[BackfillRecord]:
        with self._engine.begin() as conn:
            rows = conn.execute(
                select(backfill_table)
                .order_by(backfill_table.c.created_at.desc(), backfill_table.c.id.desc())
                .limit(limit)
            ).mappings()
            return [
                BackfillRecord(
                    id=row["id"],
                    source_key=row["source_key"],
                    date_from=row["date_from"],
                    date_to=row["date_to"],
                    reason=row["reason"],
                    actor_id=row["actor_id"],
                    status=row["status"],
                    created_at=row["created_at"].astimezone(UTC),
                )
                for row in rows
            ]

    def update_status(self, backfill_id: UUID, status: str) -> None:
        with self._engine.begin() as conn:
            conn.execute(
                update(backfill_table)
                .where(backfill_table.c.id == backfill_id)
                .values(status=status)
            )
