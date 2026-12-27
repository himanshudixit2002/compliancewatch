"""Obligation evidence metadata records and store protocol."""

import threading
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import PurePath
from uuid import UUID, uuid4

from domain_kernel.ids import ObligationId, TenantId
from obligation.domain.evidence import EvidenceRecord, EvidenceStore

ALLOWED_CONTENT_TYPES = frozenset(
    {
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
        "text/csv",
        "text/plain",
        "application/zip",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-excel",
    }
)


def sanitize_filename(name: str) -> str:
    cleaned = name.strip()
    if (
        not cleaned
        or "/" in cleaned
        or "\\" in cleaned
        or ".." in cleaned
        or any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned)
    ):
        raise ValueError("filename must be a plain basename with no path separators")
    return PurePath(cleaned).name[:200]


class MemoryEvidenceStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._records: list[EvidenceRecord] = []

    def add(self, record: EvidenceRecord) -> None:
        with self._lock:
            self._records.append(record)

    def list(self, tenant_id: TenantId, obligation_id: ObligationId) -> Sequence[EvidenceRecord]:
        with self._lock:
            items = [
                r
                for r in self._records
                if r.tenant_id == tenant_id and r.obligation_id == obligation_id
            ]
        items.sort(key=lambda r: (r.uploaded_at, r.id), reverse=True)
        return items

    def list_for_tenant(self, tenant_id: TenantId) -> Sequence[EvidenceRecord]:
        with self._lock:
            items = [r for r in self._records if r.tenant_id == tenant_id]
        items.sort(key=lambda r: (r.uploaded_at, r.id))
        return items

    def delete(self, tenant_id: TenantId, obligation_id: ObligationId, evidence_id: UUID) -> bool:
        with self._lock:
            for idx, r in enumerate(self._records):
                if (
                    r.id == evidence_id
                    and r.tenant_id == tenant_id
                    and r.obligation_id == obligation_id
                ):
                    del self._records[idx]
                    return True
            return False


def record_evidence(
    store: EvidenceStore,
    *,
    tenant_id: TenantId,
    obligation_id: ObligationId,
    filename: str,
    content_type: str,
    size_bytes: int,
    sha256: str,
    note: str,
    uploaded_by: str | None,
) -> EvidenceRecord:
    media = content_type.strip().lower().split(";", 1)[0][:120]
    if media not in ALLOWED_CONTENT_TYPES:
        raise ValueError(f"Unsupported evidence content_type: {media!r}")
    record = EvidenceRecord(
        id=uuid4(),
        tenant_id=tenant_id,
        obligation_id=obligation_id,
        filename=sanitize_filename(filename),
        content_type=media,
        size_bytes=size_bytes,
        sha256=sha256.lower(),
        note=note.strip()[:2000],
        uploaded_by=uploaded_by,
        uploaded_at=datetime.now(UTC),
    )
    store.add(record)
    return record
