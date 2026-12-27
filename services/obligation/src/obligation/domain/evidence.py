"""Domain types and repository protocol for obligation evidence metadata."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

from domain_kernel.ids import ObligationId, TenantId


@dataclass(frozen=True, slots=True)
class EvidenceRecord:
    id: UUID
    tenant_id: TenantId
    obligation_id: ObligationId
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    note: str
    uploaded_by: str | None
    uploaded_at: datetime


class EvidenceStore(Protocol):
    def add(self, record: EvidenceRecord) -> None: ...

    def list(
        self, tenant_id: TenantId, obligation_id: ObligationId
    ) -> Sequence[EvidenceRecord]: ...

    def list_for_tenant(self, tenant_id: TenantId) -> Sequence[EvidenceRecord]: ...

    def delete(
        self, tenant_id: TenantId, obligation_id: ObligationId, evidence_id: UUID
    ) -> bool: ...
