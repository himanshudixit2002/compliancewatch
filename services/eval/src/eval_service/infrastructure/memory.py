"""In-memory repository and unit of work: the fakes for tests and the app before Postgres.

A unit of work works on a copy of the runs and replaces them when the block exits cleanly; units
run one at a time (a store-level lock held from open to commit or rollback).
"""

import threading
from collections.abc import Iterator, Sequence
from contextlib import AbstractContextManager, contextmanager

from domain_kernel.events import DomainEvent
from eval_service.domain.model import EvalRun, EvalRunId, Profile, Suite
from eval_service.domain.operations import (
    BudgetAlarm,
    CostRecord,
    DeliverySnapshot,
    EvalComparison,
    GoldenSetApproval,
    TriageItem,
    TriageItemId,
    TriageStatus,
)
from eval_service.domain.repository import UnitOfWork


class MemoryEvalRunRepository:
    def __init__(self, store: dict[EvalRunId, EvalRun]) -> None:
        self._store = store

    def add(self, run: EvalRun) -> None:
        if run.id in self._store:
            raise ValueError(f"duplicate eval run {run.id}")
        self._store[run.id] = run

    def get(self, run_id: EvalRunId) -> EvalRun | None:
        return self._store.get(run_id)

    def latest(self, suite: Suite, profile: Profile) -> EvalRun | None:
        found = self.recent(suite=suite, profile=profile, limit=1)
        return found[0] if found else None

    def recent(
        self, *, suite: Suite | None, profile: Profile | None, limit: int
    ) -> Sequence[EvalRun]:
        found = [
            run
            for run in self._store.values()
            if (suite is None or run.suite is suite) and (profile is None or run.profile is profile)
        ]
        # The Postgres order: latest start first, then the larger id.
        found.sort(key=lambda run: (run.started_at, run.id.value), reverse=True)
        return found[:limit]


class MemoryEvalOperationsRepository:
    def __init__(
        self,
        deliveries: list[DeliverySnapshot],
        alarms: list[BudgetAlarm],
        costs: list[CostRecord],
        triage: dict[TriageItemId, TriageItem],
        comparisons: list[EvalComparison],
        approvals: list[GoldenSetApproval],
    ) -> None:
        self._deliveries = deliveries
        self._alarms = alarms
        self._costs = costs
        self._triage = triage
        self._comparisons = comparisons
        self._approvals = approvals

    def add_delivery(self, snapshot: DeliverySnapshot) -> None:
        self._deliveries.append(snapshot)

    def list_deliveries(self, *, channel: str | None, limit: int) -> Sequence[DeliverySnapshot]:
        items = [d for d in self._deliveries if channel is None or d.channel == channel]
        items.sort(key=lambda d: (d.recorded_at, d.id), reverse=True)
        return items[:limit]

    def add_budget_alarm(self, alarm: BudgetAlarm) -> None:
        self._alarms.append(alarm)

    def list_budget_alarms(self, *, month: str | None, limit: int) -> Sequence[BudgetAlarm]:
        items = [a for a in self._alarms if month is None or a.month == month]
        items.sort(key=lambda a: (a.raised_at, a.id), reverse=True)
        return items[:limit]

    def add_cost(self, record: CostRecord) -> None:
        self._costs.append(record)

    def list_costs(
        self, *, month: str | None, feature: str | None, limit: int
    ) -> Sequence[CostRecord]:
        items = [
            c
            for c in self._costs
            if (month is None or c.month == month) and (feature is None or c.feature == feature)
        ]
        items.sort(key=lambda c: (c.month, c.recorded_at, c.id), reverse=True)
        return items[:limit]

    def cost_totals(self, *, month: str | None, feature: str | None) -> tuple[float, int]:
        items = [
            c
            for c in self._costs
            if (month is None or c.month == month) and (feature is None or c.feature == feature)
        ]
        return (round(sum(c.total_usd for c in items), 6), sum(c.calls for c in items))

    def add_triage(self, item: TriageItem) -> None:
        if item.id in self._triage:
            raise ValueError(f"duplicate triage item {item.id}")
        self._triage[item.id] = item

    def get_triage(self, item_id: TriageItemId) -> TriageItem | None:
        return self._triage.get(item_id)

    def save_triage(self, item: TriageItem) -> None:
        self._triage[item.id] = item

    def list_triage(self, *, status: TriageStatus | None, limit: int) -> Sequence[TriageItem]:
        items = [i for i in self._triage.values() if status is None or i.status is status]
        items.sort(key=lambda i: (i.created_at, i.id.value), reverse=True)
        return items[:limit]

    def triage_counts(self) -> dict[TriageStatus, int]:
        counts: dict[TriageStatus, int] = dict.fromkeys(TriageStatus, 0)
        for item in self._triage.values():
            counts[item.status] += 1
        return counts

    def add_comparison(self, comparison: EvalComparison) -> None:
        self._comparisons.append(comparison)

    def list_comparisons(self, *, limit: int) -> Sequence[EvalComparison]:
        items = sorted(self._comparisons, key=lambda c: (c.created_at, c.id.value), reverse=True)
        return items[:limit]

    def add_golden_approval(self, approval: GoldenSetApproval) -> None:
        self._approvals.append(approval)

    def list_golden_approvals(
        self, *, set_id: str | None, limit: int
    ) -> Sequence[GoldenSetApproval]:
        items = [a for a in self._approvals if set_id is None or a.set_id == set_id]
        items.sort(key=lambda a: (a.approved_at, a.id), reverse=True)
        return items[:limit]


class MemoryEventSink:
    def __init__(self, published: list[DomainEvent]) -> None:
        self._published = published
        self.pending: list[DomainEvent] = []

    def publish(self, event: DomainEvent) -> None:
        self.pending.append(event)

    def commit(self) -> None:
        self._published.extend(self.pending)
        self.pending.clear()


class MemoryOpsState:
    def __init__(self) -> None:
        self.deliveries: list[DeliverySnapshot] = []
        self.alarms: list[BudgetAlarm] = []
        self.costs: list[CostRecord] = []
        self.triage: dict[TriageItemId, TriageItem] = {}
        self.comparisons: list[EvalComparison] = []
        self.approvals: list[GoldenSetApproval] = []


class MemoryUnitOfWork:
    def __init__(
        self,
        store: dict[EvalRunId, EvalRun],
        events: list[DomainEvent],
        ops_state: MemoryOpsState,
    ) -> None:
        self._committed = store
        self._working: dict[EvalRunId, EvalRun] = {}
        self._ops_state = ops_state
        self._triage_working: dict[TriageItemId, TriageItem] = {}
        self._comparisons_working: list[EvalComparison] = []
        self._approvals_working: list[GoldenSetApproval] = []
        self.runs = MemoryEvalRunRepository(self._working)
        self.ops = MemoryEvalOperationsRepository(
            ops_state.deliveries,
            ops_state.alarms,
            ops_state.costs,
            self._triage_working,
            self._comparisons_working,
            self._approvals_working,
        )
        self.events = MemoryEventSink(events)

    def __enter__(self) -> "MemoryUnitOfWork":
        self._working.clear()
        self._working.update(self._committed)
        self._triage_working.clear()
        self._triage_working.update(self._ops_state.triage)
        self._comparisons_working[:] = self._ops_state.comparisons
        self._approvals_working[:] = self._ops_state.approvals
        return self

    def __exit__(self, exc_type: object, *exc_info: object) -> None:
        if exc_type is None:
            self._committed.clear()
            self._committed.update(self._working)
            self._ops_state.triage.clear()
            self._ops_state.triage.update(self._triage_working)
            self._ops_state.comparisons[:] = self._comparisons_working
            self._ops_state.approvals[:] = self._approvals_working
            self.events.commit()


class MemoryStore:
    """Holds the runs, operations records and published events; makes units of work."""

    def __init__(self) -> None:
        self.runs: dict[EvalRunId, EvalRun] = {}
        self.ops_state = MemoryOpsState()
        self.events: list[DomainEvent] = []
        self._lock = threading.Lock()

    def ping(self) -> bool:
        return True

    def __call__(self) -> AbstractContextManager[UnitOfWork]:
        return self._unit()

    @contextmanager
    def _unit(self) -> Iterator[UnitOfWork]:
        with self._lock, MemoryUnitOfWork(self.runs, self.events, self.ops_state) as uow:
            yield uow
