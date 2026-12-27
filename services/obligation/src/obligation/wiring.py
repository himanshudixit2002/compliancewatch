"""What the API layer gets from the composition root, typed by protocols and use cases only, so
the api package never imports infrastructure (import-linter keeps api and infrastructure apart)."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from domain_kernel.erasure import ErasedTenants
from obligation.application.changes import ApplyDeadlineChange, CloseObligation, WithdrawRule
from obligation.application.error_reports import ListErrorReports, ReportError
from obligation.application.export import ExportTenantData
from obligation.application.materialise import MaterialiseObligations
from obligation.application.queries import ListBusinessObligations, ListObligations
from obligation.application.tracking import (
    AddComment,
    AssignObligation,
    ChangeStatus,
    ReadObligation,
)
from obligation.domain.evidence import EvidenceStore
from obligation.domain.repository import UnitOfWorkFactory
from obligation.settings import ObligationSettings
from py_common.idempotency import IdempotencyStore


@dataclass(frozen=True, slots=True)
class Wiring:
    settings: ObligationSettings
    unit_of_work: UnitOfWorkFactory
    store_ready: Callable[[], Awaitable[bool]]
    idempotency: IdempotencyStore
    materialise: MaterialiseObligations
    apply_deadline_change: ApplyDeadlineChange
    withdraw_rule: WithdrawRule
    close_obligation: CloseObligation
    list_obligations: ListObligations
    list_business_obligations: ListBusinessObligations
    read_obligation: ReadObligation
    change_status: ChangeStatus
    assign: AssignObligation
    add_comment: AddComment
    report_error: ReportError
    list_error_reports: ListErrorReports
    export_tenant_data: ExportTenantData
    evidence_store: EvidenceStore
    erased_tenants: ErasedTenants
    """The tenants the obligation service has erased: its routes answer them 410."""
