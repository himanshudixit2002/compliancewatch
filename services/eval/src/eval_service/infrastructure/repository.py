"""The Postgres unit of work: one transaction with the run repository on it and the outbox writer
as the event sink, so a run commits or rolls back with its ``eval.run.completed`` row."""

from collections.abc import Iterator, Sequence
from contextlib import AbstractContextManager, contextmanager
from datetime import UTC
from typing import Self

from sqlalchemy import Connection, Engine, create_engine, func, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from domain_kernel.events import DomainEvent
from eval_service.domain.model import (
    EvalRun,
    EvalRunId,
    GateMeasurement,
    GateResult,
    Profile,
    Suite,
)
from eval_service.domain.operations import (
    BudgetAlarm,
    CostRecord,
    DeliverySnapshot,
    EvalComparison,
    FeedbackRating,
    GoldenSetApproval,
    TriageDecision,
    TriageItem,
    TriageItemId,
    TriageStatus,
)
from eval_service.domain.repository import UnitOfWork
from eval_service.infrastructure.models import (
    EvalBudgetAlarmRow,
    EvalComparisonRow,
    EvalCostRecordRow,
    EvalDeliverySnapshotRow,
    EvalGateRow,
    EvalGoldenSetApprovalRow,
    EvalRunRow,
    EvalTriageItemRow,
)
from py_common.outbox import OutboxWriter


class SqlAlchemyEvalRunRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, run: EvalRun) -> None:
        self._session.add(_to_row(run))
        self._session.flush()

    def get(self, run_id: EvalRunId) -> EvalRun | None:
        row = self._session.get(EvalRunRow, run_id.value)
        return None if row is None else _to_run(row)

    def latest(self, suite: Suite, profile: Profile) -> EvalRun | None:
        found = self.recent(suite=suite, profile=profile, limit=1)
        return found[0] if found else None

    def recent(
        self, *, suite: Suite | None, profile: Profile | None, limit: int
    ) -> Sequence[EvalRun]:
        statement = (
            select(EvalRunRow)
            .order_by(EvalRunRow.started_at.desc(), EvalRunRow.id.desc())
            .limit(limit)
        )
        if suite is not None:
            statement = statement.where(EvalRunRow.suite == suite.value)
        if profile is not None:
            statement = statement.where(EvalRunRow.profile == profile.value)
        return [_to_run(row) for row in self._session.scalars(statement).all()]


class SqlAlchemyEvalOperationsRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def list_deliveries(self, *, channel: str | None, limit: int) -> Sequence[DeliverySnapshot]:
        stmt = (
            select(EvalDeliverySnapshotRow)
            .order_by(EvalDeliverySnapshotRow.recorded_at.desc(), EvalDeliverySnapshotRow.id.desc())
            .limit(limit)
        )
        if channel is not None:
            stmt = stmt.where(EvalDeliverySnapshotRow.channel == channel)
        return [
            DeliverySnapshot(
                id=row.id,
                period_label=row.period_label,
                channel=row.channel,
                sent=row.sent,
                delivered=row.delivered,
                failed=row.failed,
                recorded_at=row.recorded_at.astimezone(UTC),
            )
            for row in self._session.scalars(stmt).all()
        ]

    def list_budget_alarms(self, *, month: str | None, limit: int) -> Sequence[BudgetAlarm]:
        stmt = (
            select(EvalBudgetAlarmRow)
            .order_by(EvalBudgetAlarmRow.raised_at.desc(), EvalBudgetAlarmRow.id.desc())
            .limit(limit)
        )
        if month is not None:
            stmt = stmt.where(EvalBudgetAlarmRow.month == month)
        return [
            BudgetAlarm(
                id=row.id,
                scope=row.scope,
                scope_key=row.scope_key,
                month=row.month,
                spent_usd=row.spent_usd,
                budget_usd=row.budget_usd,
                raised_at=row.raised_at.astimezone(UTC),
            )
            for row in self._session.scalars(stmt).all()
        ]

    def add_delivery(self, snapshot: DeliverySnapshot) -> None:
        self._session.add(
            EvalDeliverySnapshotRow(
                id=snapshot.id,
                period_label=snapshot.period_label,
                channel=snapshot.channel,
                sent=snapshot.sent,
                delivered=snapshot.delivered,
                failed=snapshot.failed,
                recorded_at=snapshot.recorded_at,
            )
        )
        self._session.flush()

    def add_budget_alarm(self, alarm: BudgetAlarm) -> None:
        self._session.add(
            EvalBudgetAlarmRow(
                id=alarm.id,
                scope=alarm.scope,
                scope_key=alarm.scope_key,
                month=alarm.month,
                spent_usd=alarm.spent_usd,
                budget_usd=alarm.budget_usd,
                raised_at=alarm.raised_at,
            )
        )
        self._session.flush()

    def add_cost(self, record: CostRecord) -> None:
        self._session.add(
            EvalCostRecordRow(
                id=record.id,
                month=record.month,
                feature=record.feature,
                model=record.model,
                calls=record.calls,
                input_tokens=record.input_tokens,
                output_tokens=record.output_tokens,
                total_usd=record.total_usd,
                recorded_at=record.recorded_at,
            )
        )
        self._session.flush()

    def cost_totals(self, *, month: str | None, feature: str | None) -> tuple[float, int]:
        stmt = select(
            func.coalesce(func.sum(EvalCostRecordRow.total_usd), 0.0),
            func.coalesce(func.sum(EvalCostRecordRow.calls), 0),
        )
        if month is not None:
            stmt = stmt.where(EvalCostRecordRow.month == month)
        if feature is not None:
            stmt = stmt.where(EvalCostRecordRow.feature == feature)
        total_usd, total_calls = self._session.execute(stmt).one()
        return (round(float(total_usd), 6), int(total_calls))

    def list_costs(
        self, *, month: str | None, feature: str | None, limit: int
    ) -> Sequence[CostRecord]:
        stmt = (
            select(EvalCostRecordRow)
            .order_by(
                EvalCostRecordRow.month.desc(),
                EvalCostRecordRow.recorded_at.desc(),
                EvalCostRecordRow.id.desc(),
            )
            .limit(limit)
        )
        if month is not None:
            stmt = stmt.where(EvalCostRecordRow.month == month)
        if feature is not None:
            stmt = stmt.where(EvalCostRecordRow.feature == feature)
        return [
            CostRecord(
                id=row.id,
                month=row.month,
                feature=row.feature,
                model=row.model,
                calls=row.calls,
                input_tokens=row.input_tokens,
                output_tokens=row.output_tokens,
                total_usd=row.total_usd,
                recorded_at=row.recorded_at.astimezone(UTC),
            )
            for row in self._session.scalars(stmt).all()
        ]

    def add_triage(self, item: TriageItem) -> None:
        self._session.add(
            EvalTriageItemRow(
                id=item.id.value,
                question_masked=item.question_masked,
                answer_excerpt_masked=item.answer_excerpt_masked,
                feedback=item.feedback.value,
                reason=item.reason,
                status=item.status.value,
                decision=None if item.decision is None else item.decision.value,
                decision_note=item.decision_note,
                decided_by=item.decided_by,
                decided_at=item.decided_at,
                created_by=item.created_by,
                created_at=item.created_at,
            )
        )
        self._session.flush()

    def get_triage(self, item_id: TriageItemId) -> TriageItem | None:
        row = self._session.get(EvalTriageItemRow, item_id.value)
        return None if row is None else _to_triage(row)

    def save_triage(self, item: TriageItem) -> None:
        row = self._session.get(EvalTriageItemRow, item.id.value)
        if row is None:
            self.add_triage(item)
            return
        row.status = item.status.value
        row.decision = None if item.decision is None else item.decision.value
        row.decision_note = item.decision_note
        row.decided_by = item.decided_by
        row.decided_at = item.decided_at
        self._session.flush()

    def list_triage(self, *, status: TriageStatus | None, limit: int) -> Sequence[TriageItem]:
        stmt = (
            select(EvalTriageItemRow)
            .order_by(EvalTriageItemRow.created_at.desc(), EvalTriageItemRow.id.desc())
            .limit(limit)
        )
        if status is not None:
            stmt = stmt.where(EvalTriageItemRow.status == status.value)
        return [_to_triage(row) for row in self._session.scalars(stmt).all()]

    def triage_counts(self) -> dict[TriageStatus, int]:
        counts: dict[TriageStatus, int] = dict.fromkeys(TriageStatus, 0)
        stmt = select(EvalTriageItemRow.status, func.count()).group_by(EvalTriageItemRow.status)
        for status_val, count in self._session.execute(stmt).all():
            counts[TriageStatus(status_val)] = int(count)
        return counts

    def add_comparison(self, comparison: EvalComparison) -> None:
        self._session.add(
            EvalComparisonRow(
                id=comparison.id.value,
                baseline_run_id=comparison.baseline_run_id.value,
                candidate_run_id=comparison.candidate_run_id.value,
                suite=comparison.suite.value,
                gates=[
                    {
                        "name": g.name,
                        "metric": g.metric,
                        "baseline_value": g.baseline_value,
                        "candidate_value": g.candidate_value,
                        "delta": g.delta,
                        "baseline_passed": g.baseline_passed,
                        "candidate_passed": g.candidate_passed,
                        "status": g.status,
                    }
                    for g in comparison.gates
                ],
                created_by=comparison.created_by,
                created_at=comparison.created_at,
            )
        )
        self._session.flush()

    def add_golden_approval(self, approval: GoldenSetApproval) -> None:
        self._session.add(
            EvalGoldenSetApprovalRow(
                id=approval.id,
                set_id=approval.set_id,
                version=approval.version,
                note=approval.note,
                approved_by=approval.approved_by,
                approved_at=approval.approved_at,
            )
        )
        self._session.flush()

    def list_comparisons(self, *, limit: int) -> Sequence[EvalComparison]:
        stmt = (
            select(EvalComparisonRow)
            .order_by(EvalComparisonRow.created_at.desc(), EvalComparisonRow.id.desc())
            .limit(limit)
        )
        from eval_service.domain.operations import ComparisonId, GateComparison

        def _opt_float(val: object) -> float | None:
            return (
                float(val) if isinstance(val, int | float) and not isinstance(val, bool) else None
            )

        def _opt_bool(val: object) -> bool | None:
            return val if isinstance(val, bool) else None

        out: list[EvalComparison] = []
        for row in self._session.scalars(stmt).all():
            gates = tuple(
                GateComparison(
                    name=str(g["name"]),
                    metric=str(g["metric"]),
                    baseline_value=_opt_float(g.get("baseline_value")),
                    candidate_value=_opt_float(g.get("candidate_value")),
                    delta=_opt_float(g.get("delta")),
                    baseline_passed=_opt_bool(g.get("baseline_passed")),
                    candidate_passed=_opt_bool(g.get("candidate_passed")),
                    status=str(g["status"]),
                )
                for g in row.gates
            )
            out.append(
                EvalComparison(
                    id=ComparisonId(row.id),
                    baseline_run_id=EvalRunId(row.baseline_run_id),
                    candidate_run_id=EvalRunId(row.candidate_run_id),
                    suite=Suite(row.suite),
                    gates=gates,
                    created_by=row.created_by,
                    created_at=row.created_at.astimezone(UTC),
                )
            )
        return out

    def list_golden_approvals(
        self, *, set_id: str | None, limit: int
    ) -> Sequence[GoldenSetApproval]:
        stmt = (
            select(EvalGoldenSetApprovalRow)
            .order_by(
                EvalGoldenSetApprovalRow.approved_at.desc(),
                EvalGoldenSetApprovalRow.id.desc(),
            )
            .limit(limit)
        )
        if set_id is not None:
            stmt = stmt.where(EvalGoldenSetApprovalRow.set_id == set_id)
        return [
            GoldenSetApproval(
                id=row.id,
                set_id=row.set_id,
                version=row.version,
                note=row.note,
                approved_by=row.approved_by,
                approved_at=row.approved_at.astimezone(UTC),
            )
            for row in self._session.scalars(stmt).all()
        ]


class OutboxSink:
    def __init__(self, connection: Connection, writer: OutboxWriter) -> None:
        self._connection = connection
        self._writer = writer

    def publish(self, event: DomainEvent) -> None:
        self._writer.write(self._connection, event)


class SqlAlchemyUnitOfWork:
    def __init__(self, session: Session, writer: OutboxWriter) -> None:
        self.runs = SqlAlchemyEvalRunRepository(session)
        self.ops = SqlAlchemyEvalOperationsRepository(session)
        self.events = OutboxSink(session.connection(), writer)


class PostgresUnitOfWorkFactory:
    """``factory()`` opens one transaction; there is no tenant setting, eval runs are global."""

    def __init__(self, engine: Engine, *, writer: OutboxWriter | None = None) -> None:
        self._engine = engine
        self._writer = writer or OutboxWriter()

    @classmethod
    def from_url(cls, database_url: str) -> Self:
        return cls(create_engine(database_url, poolclass=NullPool))

    def __call__(self) -> AbstractContextManager[UnitOfWork]:
        return self._open()

    @contextmanager
    def _open(self) -> Iterator[UnitOfWork]:
        with Session(self._engine, expire_on_commit=False) as session, session.begin():
            yield SqlAlchemyUnitOfWork(session, self._writer)

    def ping(self) -> bool:
        with self._engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True


def _to_row(run: EvalRun) -> EvalRunRow:
    return EvalRunRow(
        id=run.id.value,
        suite=run.suite.value,
        profile=run.profile.value,
        started_at=run.started_at,
        completed_at=run.completed_at,
        previous_run_id=None if run.previous_run_id is None else run.previous_run_id.value,
        gates=[
            EvalGateRow(
                run_id=run.id.value,
                position=position,
                name=gate.name,
                metric=gate.measurement.metric,
                threshold=gate.measurement.threshold,
                value=gate.measurement.value,
                passed=gate.passed,
                previous_value=gate.previous_value,
            )
            for position, gate in enumerate(run.gates)
        ],
    )


def _to_run(row: EvalRunRow) -> EvalRun:
    return EvalRun(
        id=EvalRunId(row.id),
        suite=Suite(row.suite),
        profile=Profile(row.profile),
        started_at=row.started_at.astimezone(UTC),
        completed_at=row.completed_at.astimezone(UTC),
        gates=tuple(
            GateResult(
                GateMeasurement(
                    name=gate.name,
                    metric=gate.metric,
                    threshold=gate.threshold,
                    value=gate.value,
                    passed=gate.passed,
                ),
                gate.previous_value,
            )
            for gate in row.gates
        ),
        previous_run_id=None if row.previous_run_id is None else EvalRunId(row.previous_run_id),
    )


def _to_triage(row: EvalTriageItemRow) -> TriageItem:
    return TriageItem(
        id=TriageItemId(row.id),
        question_masked=row.question_masked,
        answer_excerpt_masked=row.answer_excerpt_masked,
        feedback=FeedbackRating(row.feedback),
        reason=row.reason,
        status=TriageStatus(row.status),
        decision=None if row.decision is None else TriageDecision(row.decision),
        decision_note=row.decision_note,
        decided_by=row.decided_by,
        decided_at=None if row.decided_at is None else row.decided_at.astimezone(UTC),
        created_by=row.created_by,
        created_at=row.created_at.astimezone(UTC),
    )
