"""Pipeline backfill request records and store protocol."""

import threading
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from pipeline.domain.backfills import BackfillRecord, BackfillStore


class MemoryBackfillStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._records: list[BackfillRecord] = []

    def add(self, record: BackfillRecord) -> None:
        with self._lock:
            self._records.append(record)

    def get(self, backfill_id: UUID) -> BackfillRecord | None:
        with self._lock:
            return next((r for r in self._records if r.id == backfill_id), None)

    def list(self, *, limit: int = 50) -> Sequence[BackfillRecord]:
        with self._lock:
            items = sorted(self._records, key=lambda r: (r.created_at, r.id), reverse=True)
        return items[:limit]

    def update_status(self, backfill_id: UUID, status: str) -> None:
        with self._lock:
            for idx, rec in enumerate(self._records):
                if rec.id == backfill_id:
                    self._records[idx] = replace(rec, status=status)
                    return


def record_backfill(
    store: BackfillStore,
    *,
    source_key: str,
    date_from: date,
    date_to: date,
    reason: str,
    actor_id: UUID,
    status: str = "queued",
) -> BackfillRecord:
    if date_to < date_from:
        raise ValueError("date_to must not precede date_from")
    if (date_to - date_from).days > 366:
        raise ValueError("backfill range must not exceed 366 days")
    record = BackfillRecord(
        id=uuid4(),
        source_key=source_key,
        date_from=date_from,
        date_to=date_to,
        reason=reason.strip(),
        actor_id=actor_id,
        status=status,
        created_at=datetime.now(UTC),
    )
    store.add(record)
    return record
