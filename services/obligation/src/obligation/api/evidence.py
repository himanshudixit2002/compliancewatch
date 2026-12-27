"""Evidence metadata and bulk status routes under ``/v1/obligation``."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from domain_kernel.audit import AuditEntry
from domain_kernel.errors import DomainError
from domain_kernel.ids import ObligationId
from obligation.api.deps import Tenant, Wired, Writer
from obligation.application.evidence import record_evidence
from obligation.application.tracking import StatusAction, StatusChange
from obligation.domain.evidence import EvidenceRecord, EvidenceStore
from py_common.audit import current_correlation_id
from py_common.problems import problem_responses

router = APIRouter(prefix="/v1/obligation", tags=["obligation"])


def evidence_store(request: Request) -> EvidenceStore:
    store: EvidenceStore = request.app.state.evidence_store
    return store


Store = Annotated[EvidenceStore, Depends(evidence_store)]


class EvidenceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    filename: str = Field(min_length=1, max_length=200)
    content_type: str = Field(min_length=1, max_length=120)
    size_bytes: int = Field(ge=1, le=52_428_800)
    sha256: str = Field(pattern=r"^[0-9a-fA-F]{64}$")
    note: str = Field(default="", max_length=2000)


class EvidenceOut(BaseModel):
    id: UUID
    obligation_id: UUID
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    note: str
    uploaded_by: str | None
    uploaded_at: datetime

    @classmethod
    def from_record(cls, rec: EvidenceRecord) -> "EvidenceOut":
        return cls(
            id=rec.id,
            obligation_id=rec.obligation_id.value,
            filename=rec.filename,
            content_type=rec.content_type,
            size_bytes=rec.size_bytes,
            sha256=rec.sha256,
            note=rec.note,
            uploaded_by=rec.uploaded_by,
            uploaded_at=rec.uploaded_at.astimezone(UTC),
        )


class BulkStatusIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    obligation_ids: list[UUID] = Field(min_length=1, max_length=100)
    action: StatusAction
    reason: str = Field(default="", max_length=2000)


class BulkStatusItemOut(BaseModel):
    obligation_id: UUID
    ok: bool
    status: str | None = None
    error: str | None = None


class BulkStatusOut(BaseModel):
    results: list[BulkStatusItemOut]
    succeeded: int
    failed: int


@router.post(
    "/obligations/bulk-status",
    summary="Apply a status action across up to 100 obligations of the tenant",
    responses=problem_responses(401, 403, 422),
)
def bulk_status(body: BulkStatusIn, acting: Writer, wired: Wired) -> BulkStatusOut:
    seen: set[UUID] = set()
    unique_ids: list[UUID] = []
    for raw_id in body.obligation_ids:
        if raw_id not in seen:
            seen.add(raw_id)
            unique_ids.append(raw_id)
    results: list[BulkStatusItemOut] = []
    for raw_id in unique_ids:
        try:
            changed = wired.change_status.run(
                StatusChange(acting, ObligationId(raw_id), body.action, body.reason)
            )
            results.append(
                BulkStatusItemOut(obligation_id=raw_id, ok=True, status=changed.status.value)
            )
        except DomainError as exc:
            results.append(BulkStatusItemOut(obligation_id=raw_id, ok=False, error=str(exc)))
    ok_count = sum(1 for item in results if item.ok)
    return BulkStatusOut(results=results, succeeded=ok_count, failed=len(results) - ok_count)


@router.post(
    "/obligations/{obligation_id}/evidence",
    status_code=status.HTTP_201_CREATED,
    summary="Attach evidence metadata to an obligation",
    responses=problem_responses(401, 403, 404, 422),
)
def add_evidence(
    obligation_id: UUID, body: EvidenceIn, acting: Writer, store: Store, wired: Wired
) -> EvidenceOut:
    with wired.unit_of_work(acting.tenant_id) as uow:
        if uow.obligations.get(ObligationId(obligation_id)) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Obligation not found"
            )
    try:
        rec = record_evidence(
            store,
            tenant_id=acting.tenant_id,
            obligation_id=ObligationId(obligation_id),
            filename=body.filename,
            content_type=body.content_type,
            size_bytes=body.size_bytes,
            sha256=body.sha256,
            note=body.note,
            uploaded_by=None if acting.user_id is None else str(acting.user_id.value),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    with wired.unit_of_work(acting.tenant_id) as uow:
        uow.audit.write(
            AuditEntry(
                action="obligation.evidence.add",
                tenant_id=acting.tenant_id,
                subject_type="obligation_evidence",
                subject_id=str(rec.id),
                actor=acting.actor,
                reason=rec.filename,
                after={
                    "obligation_id": str(obligation_id),
                    "content_type": rec.content_type,
                    "size_bytes": rec.size_bytes,
                    "sha256": rec.sha256,
                },
                occurred_at=rec.uploaded_at,
                correlation_id=current_correlation_id(),
            )
        )
    return EvidenceOut.from_record(rec)


@router.get(
    "/obligations/{obligation_id}/evidence",
    summary="List evidence metadata attached to an obligation",
    responses=problem_responses(401, 403, 404),
)
def list_evidence(
    obligation_id: UUID, tenant: Tenant, store: Store, wired: Wired
) -> Sequence[EvidenceOut]:
    with wired.unit_of_work(tenant) as uow:
        if uow.obligations.get(ObligationId(obligation_id)) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Obligation not found"
            )
    return [EvidenceOut.from_record(rec) for rec in store.list(tenant, ObligationId(obligation_id))]


@router.delete(
    "/obligations/{obligation_id}/evidence/{evidence_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Remove an evidence metadata record attached to an obligation",
    responses=problem_responses(401, 403, 404),
)
def delete_evidence(
    obligation_id: UUID, evidence_id: UUID, acting: Writer, store: Store, wired: Wired
) -> Response:
    with wired.unit_of_work(acting.tenant_id) as uow:
        if uow.obligations.get(ObligationId(obligation_id)) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Obligation not found"
            )
    if not store.delete(acting.tenant_id, ObligationId(obligation_id), evidence_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    with wired.unit_of_work(acting.tenant_id) as uow:
        uow.audit.write(
            AuditEntry(
                action="obligation.evidence.delete",
                tenant_id=acting.tenant_id,
                subject_type="obligation_evidence",
                subject_id=str(evidence_id),
                actor=acting.actor,
                reason="evidence removed",
                before={"obligation_id": str(obligation_id)},
                occurred_at=datetime.now(UTC),
                correlation_id=current_correlation_id(),
            )
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
