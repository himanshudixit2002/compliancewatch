"""Backfill administration routes under ``/v1/pipeline/backfills``."""

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field

from domain_kernel.audit import AuditEntry
from pipeline.api.deps import SourceRead, SourceWrite, Wired, admin_actor
from pipeline.api.schemas import AdminWriteIn
from pipeline.application.backfill import BackfillRequest
from pipeline.application.backfills import record_backfill
from pipeline.domain.backfill import BackfillRow
from pipeline.domain.backfills import BackfillRecord, BackfillStore
from pipeline.domain.errors import (
    CrawlDisabledError,
    CrawlRunningError,
    CrawlUnavailableError,
    SourceNotListableError,
)
from pipeline.domain.sources import SOURCE_KEY_PATTERN
from py_common.audit import current_correlation_id
from py_common.problems import problem_responses

router = APIRouter(prefix="/v1/pipeline", tags=["pipeline"])


def backfill_store(request: Request) -> BackfillStore:
    store: BackfillStore = request.app.state.backfill_store
    return store


Store = Annotated[BackfillStore, Depends(backfill_store)]


class BackfillIn(AdminWriteIn):
    model_config = ConfigDict(extra="forbid")

    source_key: str = Field(pattern=SOURCE_KEY_PATTERN)
    date_from: date
    date_to: date


class BackfillOut(BaseModel):
    id: UUID
    source_key: str
    date_from: date
    date_to: date
    reason: str
    actor_id: UUID
    status: str
    created_at: datetime

    @classmethod
    def from_record(cls, rec: BackfillRecord) -> "BackfillOut":
        return cls(
            id=rec.id,
            source_key=rec.source_key,
            date_from=rec.date_from,
            date_to=rec.date_to,
            reason=rec.reason,
            actor_id=rec.actor_id,
            status=rec.status,
            created_at=rec.created_at.astimezone(UTC),
        )


@router.post(
    "/backfills",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Queue an audited backfill range for a regulatory source",
    responses=problem_responses(401, 403, 404, 422),
)
def create_backfill(
    body: BackfillIn, admin: SourceWrite, store: Store, wired: Wired
) -> BackfillOut:
    known_sources = {view.source.key for view in wired.list_sources.run()}
    if body.source_key not in known_sources:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown source_key: {body.source_key}",
        )
    actor_uuid = (
        admin.user_id.value
        if admin.is_authenticated and admin.user_id is not None
        else body.actor_id
    )
    try:
        record = record_backfill(
            store,
            source_key=body.source_key,
            date_from=body.date_from,
            date_to=body.date_to,
            reason=body.reason,
            actor_id=actor_uuid,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    actor = admin_actor(admin, actor_uuid)
    with wired.units() as unit:
        unit.audit.write(
            AuditEntry(
                action="pipeline.backfill.queue",
                tenant_id=None,
                subject_type="pipeline_backfill",
                subject_id=str(record.id),
                actor=actor,
                reason=record.reason,
                after={
                    "source_key": record.source_key,
                    "date_from": record.date_from.isoformat(),
                    "date_to": record.date_to.isoformat(),
                },
                occurred_at=record.created_at,
                correlation_id=current_correlation_id(),
            )
        )
    if wired.settings.pipeline_crawl_enabled:
        try:
            row = BackfillRow(
                source_key=body.source_key,
                since=body.date_from,
                until=body.date_to,
                note=body.reason[:500],
            )
            wired.start_backfill.run(
                row,
                row.limit,
                BackfillRequest(
                    actor=actor,
                    reason=body.reason,
                    correlation_id=current_correlation_id(),
                ),
            )
            store.update_status(record.id, "dispatched")
            record = store.get(record.id) or record
        except (
            CrawlDisabledError,
            CrawlRunningError,
            CrawlUnavailableError,
            SourceNotListableError,
        ) as exc:
            store.update_status(record.id, "failed")
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Backfill recorded as failed: {exc}",
            ) from exc
    return BackfillOut.from_record(record)


@router.get(
    "/backfills",
    summary="List recorded backfill requests, newest first",
    dependencies=[SourceRead],
    responses=problem_responses(401, 403, 422),
)
def list_backfills(
    store: Store,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Sequence[BackfillOut]:
    return [BackfillOut.from_record(rec) for rec in store.list(limit=limit)]


@router.get(
    "/backfills/{backfill_id}",
    summary="Read one recorded backfill request",
    dependencies=[SourceRead],
    responses=problem_responses(401, 403, 404),
)
def get_backfill(backfill_id: UUID, store: Store) -> BackfillOut:
    rec = store.get(backfill_id)
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backfill not found")
    return BackfillOut.from_record(rec)
