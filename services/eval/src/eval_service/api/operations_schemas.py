"""Request and response schemas for eval operations routes."""

from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from eval_service.application.operations import QaCoverageReport
from eval_service.domain.model import Profile, Suite
from eval_service.domain.operations import (
    BudgetAlarm,
    CostRecord,
    DeliverySnapshot,
    EvalComparison,
    FeedbackRating,
    GateComparison,
    GoldenSetApproval,
    SuiteQualitySummary,
    TriageDecision,
    TriageItem,
    TriageStatus,
)


class DeliverySnapshotIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    period_label: str = Field(min_length=1, max_length=64)
    channel: str = Field(min_length=1, max_length=32)
    sent: int = Field(ge=0)
    delivered: int = Field(ge=0)
    failed: int = Field(ge=0)

    @model_validator(mode="after")
    def _counts_within_sent(self) -> "DeliverySnapshotIn":
        if self.delivered + self.failed > self.sent:
            raise ValueError("delivered + failed must not exceed sent")
        return self


class BudgetAlarmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scope: str = Field(min_length=1, max_length=32)
    scope_key: str = Field(min_length=1, max_length=128)
    month: str = Field(pattern=r"^\d{4}-\d{2}$")
    spent_usd: float = Field(ge=0.0)
    budget_usd: float = Field(gt=0.0)


class CostRecordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    month: str = Field(pattern=r"^\d{4}-\d{2}$")
    feature: str = Field(min_length=1, max_length=64)
    model: str = Field(min_length=1, max_length=128)
    calls: int = Field(ge=0)
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    total_usd: float = Field(ge=0.0)


class DeliverySnapshotOut(BaseModel):
    id: str
    period_label: str
    channel: str
    sent: int
    delivered: int
    failed: int
    bounce_rate: float
    recorded_at: datetime

    @classmethod
    def from_domain(cls, item: DeliverySnapshot) -> "DeliverySnapshotOut":
        return cls(
            id=item.id,
            period_label=item.period_label,
            channel=item.channel,
            sent=item.sent,
            delivered=item.delivered,
            failed=item.failed,
            bounce_rate=item.bounce_rate,
            recorded_at=item.recorded_at.astimezone(UTC),
        )


class BudgetAlarmOut(BaseModel):
    id: str
    scope: str
    scope_key: str
    month: str
    spent_usd: float
    budget_usd: float
    ratio: float
    raised_at: datetime

    @classmethod
    def from_domain(cls, item: BudgetAlarm) -> "BudgetAlarmOut":
        return cls(
            id=item.id,
            scope=item.scope,
            scope_key=item.scope_key,
            month=item.month,
            spent_usd=item.spent_usd,
            budget_usd=item.budget_usd,
            ratio=item.ratio,
            raised_at=item.raised_at.astimezone(UTC),
        )


class CostRecordOut(BaseModel):
    id: str
    month: str
    feature: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int
    total_usd: float
    recorded_at: datetime

    @classmethod
    def from_domain(cls, item: CostRecord) -> "CostRecordOut":
        return cls(
            id=item.id,
            month=item.month,
            feature=item.feature,
            model=item.model,
            calls=item.calls,
            input_tokens=item.input_tokens,
            output_tokens=item.output_tokens,
            total_usd=item.total_usd,
            recorded_at=item.recorded_at.astimezone(UTC),
        )


class CostsSummaryOut(BaseModel):
    items: list[CostRecordOut]
    total_usd: float
    total_calls: int


class TriageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=2000)
    answer_excerpt: str = Field(default="", max_length=4000)
    feedback: FeedbackRating = FeedbackRating.THUMBS_DOWN
    reason: str = Field(default="", max_length=2000)


class TriageDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: TriageDecision
    note: str = Field(default="", max_length=2000)


class TriageItemOut(BaseModel):
    id: UUID
    question_masked: str
    answer_excerpt_masked: str
    feedback: FeedbackRating
    reason: str
    status: TriageStatus
    decision: TriageDecision | None
    decision_note: str
    decided_by: str | None
    decided_at: datetime | None
    created_by: str | None
    created_at: datetime

    @classmethod
    def from_domain(cls, item: TriageItem) -> "TriageItemOut":
        return cls(
            id=item.id.value,
            question_masked=item.question_masked,
            answer_excerpt_masked=item.answer_excerpt_masked,
            feedback=item.feedback,
            reason=item.reason,
            status=item.status,
            decision=item.decision,
            decision_note=item.decision_note,
            decided_by=item.decided_by,
            decided_at=None if item.decided_at is None else item.decided_at.astimezone(UTC),
            created_by=item.created_by,
            created_at=item.created_at.astimezone(UTC),
        )


class QaCoverageOut(BaseModel):
    latest_run_id: UUID | None
    latest_passed: bool | None
    gates_passed: int
    gates_total: int
    open_triage: int
    accepted_triage: int
    dismissed_triage: int
    promoted_triage: int
    coverage_ratio: float

    @classmethod
    def from_domain(cls, report: QaCoverageReport) -> "QaCoverageOut":
        return cls(
            latest_run_id=None if report.latest_run_id is None else report.latest_run_id.value,
            latest_passed=report.latest_passed,
            gates_passed=report.gates_passed,
            gates_total=report.gates_total,
            open_triage=report.open_triage,
            accepted_triage=report.accepted_triage,
            dismissed_triage=report.dismissed_triage,
            promoted_triage=report.promoted_triage,
            coverage_ratio=report.coverage_ratio,
        )


class SuiteQualityOut(BaseModel):
    suite: Suite
    profile: Profile | None
    run_id: UUID | None
    completed_at: datetime | None
    passed: bool | None
    gates_passed: int
    gates_total: int

    @classmethod
    def from_domain(cls, item: SuiteQualitySummary) -> "SuiteQualityOut":
        return cls(
            suite=item.suite,
            profile=item.profile,
            run_id=None if item.run_id is None else item.run_id.value,
            completed_at=None if item.completed_at is None else item.completed_at.astimezone(UTC),
            passed=item.passed,
            gates_passed=item.gates_passed,
            gates_total=item.gates_total,
        )


class QualityOut(BaseModel):
    suites: list[SuiteQualityOut]


class ComparisonIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    baseline_run_id: UUID
    candidate_run_id: UUID


class GateComparisonOut(BaseModel):
    name: str
    metric: str
    baseline_value: float | None
    candidate_value: float | None
    delta: float | None
    baseline_passed: bool | None
    candidate_passed: bool | None
    status: str

    @classmethod
    def from_domain(cls, gate: GateComparison) -> "GateComparisonOut":
        return cls(
            name=gate.name,
            metric=gate.metric,
            baseline_value=gate.baseline_value,
            candidate_value=gate.candidate_value,
            delta=gate.delta,
            baseline_passed=gate.baseline_passed,
            candidate_passed=gate.candidate_passed,
            status=gate.status,
        )


class ComparisonOut(BaseModel):
    id: UUID
    baseline_run_id: UUID
    candidate_run_id: UUID
    suite: Suite
    gates: list[GateComparisonOut]
    created_by: str | None
    created_at: datetime

    @classmethod
    def from_domain(cls, item: EvalComparison) -> "ComparisonOut":
        return cls(
            id=item.id.value,
            baseline_run_id=item.baseline_run_id.value,
            candidate_run_id=item.candidate_run_id.value,
            suite=item.suite,
            gates=[GateComparisonOut.from_domain(g) for g in item.gates],
            created_by=item.created_by,
            created_at=item.created_at.astimezone(UTC),
        )


class GoldenSetApprovalIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: str = Field(min_length=1, max_length=64)
    note: str = Field(default="", max_length=2000)


class GoldenSetApprovalOut(BaseModel):
    id: str
    set_id: str
    version: str
    note: str
    approved_by: str | None
    approved_at: datetime

    @classmethod
    def from_domain(cls, item: GoldenSetApproval) -> "GoldenSetApprovalOut":
        return cls(
            id=item.id,
            set_id=item.set_id,
            version=item.version,
            note=item.note,
            approved_by=item.approved_by,
            approved_at=item.approved_at.astimezone(UTC),
        )
