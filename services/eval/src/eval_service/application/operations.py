"""Use cases for eval operations (WP27, WP28 and planned quality/comparison routes)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

from domain_kernel.pii import mask_pii_in
from eval_service.domain.errors import EvalRunNotFoundError, TriageItemNotFoundError
from eval_service.domain.model import EvalRunId, Profile, Suite
from eval_service.domain.operations import (
    BudgetAlarm,
    CostRecord,
    DeliverySnapshot,
    EvalComparison,
    FeedbackRating,
    GoldenSetApproval,
    SuiteQualitySummary,
    TriageDecision,
    TriageItem,
    TriageItemId,
    TriageStatus,
)
from eval_service.domain.repository import UnitOfWorkFactory


@dataclass(frozen=True, slots=True)
class QaCoverageReport:
    latest_run_id: EvalRunId | None
    latest_passed: bool | None
    gates_passed: int
    gates_total: int
    open_triage: int
    accepted_triage: int
    dismissed_triage: int
    promoted_triage: int
    coverage_ratio: float


class ListDeliveries:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, channel: str | None = None, limit: int = 50) -> Sequence[DeliverySnapshot]:
        with self._uow() as uow:
            return uow.ops.list_deliveries(channel=channel, limit=limit)


class ListBudgetAlarms:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, month: str | None = None, limit: int = 50) -> Sequence[BudgetAlarm]:
        with self._uow() as uow:
            return uow.ops.list_budget_alarms(month=month, limit=limit)


class ListCosts:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self, *, month: str | None = None, feature: str | None = None, limit: int = 100
    ) -> tuple[Sequence[CostRecord], float, int]:
        with self._uow() as uow:
            items = uow.ops.list_costs(month=month, feature=feature, limit=limit)
            total_usd, total_calls = uow.ops.cost_totals(month=month, feature=feature)
            return items, total_usd, total_calls


class RecordDelivery:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self, *, period_label: str, channel: str, sent: int, delivered: int, failed: int
    ) -> DeliverySnapshot:
        snap = DeliverySnapshot(
            id=str(uuid4()),
            period_label=period_label.strip(),
            channel=channel.strip(),
            sent=sent,
            delivered=delivered,
            failed=failed,
            recorded_at=datetime.now(UTC),
        )
        with self._uow() as uow:
            uow.ops.add_delivery(snap)
        return snap


class RecordBudgetAlarm:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self, *, scope: str, scope_key: str, month: str, spent_usd: float, budget_usd: float
    ) -> BudgetAlarm:
        alarm = BudgetAlarm(
            id=str(uuid4()),
            scope=scope.strip(),
            scope_key=scope_key.strip(),
            month=month,
            spent_usd=spent_usd,
            budget_usd=budget_usd,
            raised_at=datetime.now(UTC),
        )
        with self._uow() as uow:
            uow.ops.add_budget_alarm(alarm)
        return alarm


class RecordCost:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self,
        *,
        month: str,
        feature: str,
        model: str,
        calls: int,
        input_tokens: int,
        output_tokens: int,
        total_usd: float,
    ) -> CostRecord:
        record = CostRecord(
            id=str(uuid4()),
            month=month,
            feature=feature.strip(),
            model=model.strip(),
            calls=calls,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_usd=total_usd,
            recorded_at=datetime.now(UTC),
        )
        with self._uow() as uow:
            uow.ops.add_cost(record)
        return record


class ListComparisons:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, limit: int = 50) -> Sequence[EvalComparison]:
        with self._uow() as uow:
            return uow.ops.list_comparisons(limit=limit)


class ListGoldenApprovals:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, set_id: str | None = None, limit: int = 50) -> Sequence[GoldenSetApproval]:
        with self._uow() as uow:
            return uow.ops.list_golden_approvals(set_id=set_id, limit=limit)


class SubmitTriage:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self,
        *,
        question: str,
        answer_excerpt: str,
        feedback: FeedbackRating,
        reason: str,
        actor_id: str | None,
    ) -> TriageItem:
        item = TriageItem(
            id=TriageItemId.new(),
            question_masked=mask_pii_in(question.strip()),
            answer_excerpt_masked=mask_pii_in(answer_excerpt.strip()),
            feedback=feedback,
            reason=mask_pii_in(reason.strip()),
            status=TriageStatus.OPEN,
            created_by=actor_id,
            created_at=datetime.now(UTC),
        )
        with self._uow() as uow:
            uow.ops.add_triage(item)
        return item


class ListTriage:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, status: TriageStatus | None = None, limit: int = 50) -> Sequence[TriageItem]:
        with self._uow() as uow:
            return uow.ops.list_triage(status=status, limit=limit)


class DecideTriage:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self,
        *,
        item_id: TriageItemId,
        decision: TriageDecision,
        note: str,
        actor_id: str | None,
    ) -> TriageItem:
        with self._uow() as uow:
            current = uow.ops.get_triage(item_id)
            if current is None:
                raise TriageItemNotFoundError(str(item_id))
            updated = current.decide(
                decision=decision, note=note, actor_id=actor_id, at=datetime.now(UTC)
            )
            uow.ops.save_triage(updated)
            return updated


class GetQaCoverage:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self) -> QaCoverageReport:
        with self._uow() as uow:
            latest = uow.runs.recent(suite=Suite.QA, profile=None, limit=1)
            counts = uow.ops.triage_counts()
        run = latest[0] if latest else None
        gates_total = 0 if run is None else len(run.gates)
        gates_passed = 0 if run is None else sum(1 for gate in run.gates if gate.passed)
        ratio = 0.0 if gates_total == 0 else round(gates_passed / gates_total, 4)
        return QaCoverageReport(
            latest_run_id=None if run is None else run.id,
            latest_passed=None if run is None else run.passed,
            gates_passed=gates_passed,
            gates_total=gates_total,
            open_triage=counts.get(TriageStatus.OPEN, 0),
            accepted_triage=counts.get(TriageStatus.ACCEPTED, 0),
            dismissed_triage=counts.get(TriageStatus.DISMISSED, 0),
            promoted_triage=counts.get(TriageStatus.PROMOTED, 0),
            coverage_ratio=ratio,
        )


class GetQualitySummary:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(self, *, profile: Profile | None = None) -> Sequence[SuiteQualitySummary]:
        summaries: list[SuiteQualitySummary] = []
        with self._uow() as uow:
            for suite in Suite:
                recent = uow.runs.recent(suite=suite, profile=profile, limit=1)
                if not recent:
                    summaries.append(
                        SuiteQualitySummary(
                            suite=suite,
                            profile=profile,
                            run_id=None,
                            completed_at=None,
                            passed=None,
                            gates_passed=0,
                            gates_total=0,
                        )
                    )
                    continue
                run = recent[0]
                summaries.append(
                    SuiteQualitySummary(
                        suite=suite,
                        profile=run.profile,
                        run_id=run.id,
                        completed_at=run.completed_at,
                        passed=run.passed,
                        gates_passed=sum(1 for gate in run.gates if gate.passed),
                        gates_total=len(run.gates),
                    )
                )
        return summaries


class CompareRuns:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self,
        *,
        baseline_run_id: EvalRunId,
        candidate_run_id: EvalRunId,
        actor_id: str | None,
    ) -> EvalComparison:
        with self._uow() as uow:
            baseline = uow.runs.get(baseline_run_id)
            if baseline is None:
                raise EvalRunNotFoundError(str(baseline_run_id))
            candidate = uow.runs.get(candidate_run_id)
            if candidate is None:
                raise EvalRunNotFoundError(str(candidate_run_id))
            comparison = EvalComparison.between(
                baseline=baseline,
                candidate=candidate,
                created_by=actor_id,
                at=datetime.now(UTC),
            )
            uow.ops.add_comparison(comparison)
            return comparison


class ApproveGoldenSet:
    def __init__(self, unit_of_work: UnitOfWorkFactory) -> None:
        self._uow = unit_of_work

    def run(
        self, *, set_id: str, version: str, note: str, actor_id: str | None
    ) -> GoldenSetApproval:
        approval = GoldenSetApproval(
            id=str(uuid4()),
            set_id=set_id.strip(),
            version=version.strip(),
            note=note.strip(),
            approved_by=actor_id,
            approved_at=datetime.now(UTC),
        )
        with self._uow() as uow:
            uow.ops.add_golden_approval(approval)
        return approval
