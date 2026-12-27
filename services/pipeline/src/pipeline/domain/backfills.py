"""Domain types and repository protocol for pipeline backfill request records."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol
from uuid import UUID


@dataclass(frozen=True, slots=True)
class BackfillRecord:
    id: UUID
    source_key: str
    date_from: date
    date_to: date
    reason: str
    actor_id: UUID
    status: str
    created_at: datetime


class BackfillStore(Protocol):
    def add(self, record: BackfillRecord) -> None: ...

    def get(self, backfill_id: UUID) -> BackfillRecord | None: ...

    def list(self, *, limit: int = 50) -> Sequence[BackfillRecord]: ...

    def update_status(self, backfill_id: UUID, status: str) -> None: ...
