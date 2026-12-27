"""Domain records for eval operations: Q&A triage, delivery snapshots, budget alarms,
cost summaries, run comparisons, golden-set approvals, coverage and public quality views.
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from domain_kernel._validation import require_aware, require_instance, require_text
from domain_kernel.errors import InvariantViolationError
from domain_kernel.ids import EntityId
from eval_service.domain.errors import TriageAlreadyDecidedError
from eval_service.domain.model import EvalRun, EvalRunId, Profile, Suite


@dataclass(frozen=True, slots=True)
class TriageItemId(EntityId):
    """One Q&A feedback triage item."""


@dataclass(frozen=True, slots=True)
class ComparisonId(EntityId):
    """One stored comparison between two eval runs."""


class TriageStatus(StrEnum):
    OPEN = "open"
    ACCEPTED = "accepted"
    DISMISSED = "dismissed"
    PROMOTED = "promoted"


class TriageDecision(StrEnum):
    ACCEPTED = "accepted"
    DISMISSED = "dismissed"
    PROMOTED = "promoted"


class FeedbackRating(StrEnum):
    THUMBS_DOWN = "thumbs_down"
    INACCURATE = "inaccurate"
    MISSING_CITATION = "missing_citation"


@dataclass(frozen=True, slots=True, kw_only=True)
class TriageItem:
    id: TriageItemId
    question_masked: str
    answer_excerpt_masked: str
    feedback: FeedbackRating
    reason: str
    status: TriageStatus
    decision: TriageDecision | None = None
    decision_note: str = ""
    decided_by: str | None = None
    decided_at: datetime | None = None
    created_by: str | None = None
    created_at: datetime

    def __post_init__(self) -> None:
        require_instance(self.id, TriageItemId, "id")
        require_text(self.question_masked, "question_masked")
        require_instance(self.feedback, FeedbackRating, "feedback")
        require_instance(self.status, TriageStatus, "status")
        require_aware(self.created_at, "created_at")
        if self.decided_at is not None:
            require_aware(self.decided_at, "decided_at")

    def decide(
        self,
        *,
        decision: TriageDecision,
        note: str,
        actor_id: str | None,
        at: datetime,
    ) -> "TriageItem":
        if self.status is not TriageStatus.OPEN:
            raise TriageAlreadyDecidedError(str(self.id), self.status.value)
        return TriageItem(
            id=self.id,
            question_masked=self.question_masked,
            answer_excerpt_masked=self.answer_excerpt_masked,
            feedback=self.feedback,
            reason=self.reason,
            status=TriageStatus(decision.value),
            decision=decision,
            decision_note=note.strip(),
            decided_by=actor_id,
            decided_at=at,
            created_by=self.created_by,
            created_at=self.created_at,
        )


@dataclass(frozen=True, slots=True, kw_only=True)
class DeliverySnapshot:
    id: str
    period_label: str
    channel: str
    sent: int
    delivered: int
    failed: int
    recorded_at: datetime

    @property
    def bounce_rate(self) -> float:
        return 0.0 if self.sent <= 0 else round(self.failed / self.sent, 4)


@dataclass(frozen=True, slots=True, kw_only=True)
class BudgetAlarm:
    id: str
    scope: str
    scope_key: str
    month: str
    spent_usd: float
    budget_usd: float
    raised_at: datetime

    @property
    def ratio(self) -> float:
        return 0.0 if self.budget_usd <= 0 else round(self.spent_usd / self.budget_usd, 4)


@dataclass(frozen=True, slots=True, kw_only=True)
class CostRecord:
    id: str
    month: str
    feature: str
    model: str
    calls: int
    input_tokens: int
    output_tokens: int
    total_usd: float
    recorded_at: datetime


@dataclass(frozen=True, slots=True, kw_only=True)
class GateComparison:
    name: str
    metric: str
    baseline_value: float | None
    candidate_value: float | None
    delta: float | None
    baseline_passed: bool | None
    candidate_passed: bool | None
    status: str


@dataclass(frozen=True, slots=True, kw_only=True)
class EvalComparison:
    id: ComparisonId
    baseline_run_id: EvalRunId
    candidate_run_id: EvalRunId
    suite: Suite
    gates: tuple[GateComparison, ...]
    created_by: str | None
    created_at: datetime

    @classmethod
    def between(
        cls,
        *,
        baseline: EvalRun,
        candidate: EvalRun,
        created_by: str | None,
        at: datetime,
    ) -> "EvalComparison":
        if baseline.suite is not candidate.suite:
            raise InvariantViolationError("compared runs must belong to the same suite")
        if baseline.id == candidate.id:
            raise InvariantViolationError("baseline and candidate runs must be different runs")
        lower_is_better = ("error", "cost", "latency", "bounce", "hallucination", "miss", "false_")
        base_map = {g.name: g for g in baseline.gates}
        cand_map = {g.name: g for g in candidate.gates}
        names = sorted(set(base_map) | set(cand_map))
        gates: list[GateComparison] = []
        for name in names:
            b = base_map.get(name)
            c = cand_map.get(name)
            bv = None if b is None else b.measurement.value
            cv = None if c is None else c.measurement.value
            delta = None if bv is None or cv is None else round(cv - bv, 6)
            if c is not None:
                metric = c.measurement.metric
            elif b is not None:
                metric = b.measurement.metric
            else:
                metric = name
            inverted = any(tok in metric.lower() or tok in name.lower() for tok in lower_is_better)
            if b is None:
                status = "added"
            elif c is None:
                status = "removed"
            elif delta is None or delta == 0:
                status = "unchanged"
            elif (delta < 0) if inverted else (delta > 0):
                status = "improved"
            else:
                status = "regressed"
            gates.append(
                GateComparison(
                    name=name,
                    metric=metric,
                    baseline_value=bv,
                    candidate_value=cv,
                    delta=delta,
                    baseline_passed=None if b is None else b.passed,
                    candidate_passed=None if c is None else c.passed,
                    status=status,
                )
            )
        return cls(
            id=ComparisonId.new(),
            baseline_run_id=baseline.id,
            candidate_run_id=candidate.id,
            suite=candidate.suite,
            gates=tuple(gates),
            created_by=created_by,
            created_at=at,
        )


@dataclass(frozen=True, slots=True, kw_only=True)
class GoldenSetApproval:
    id: str
    set_id: str
    version: str
    note: str
    approved_by: str | None
    approved_at: datetime


@dataclass(frozen=True, slots=True, kw_only=True)
class SuiteQualitySummary:
    suite: Suite
    profile: Profile | None
    run_id: EvalRunId | None
    completed_at: datetime | None
    passed: bool | None
    gates_passed: int
    gates_total: int
