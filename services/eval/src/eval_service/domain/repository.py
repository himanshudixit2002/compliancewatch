"""What the application layer needs from persistence and from the harness, as protocols the
infrastructure implements."""

from collections.abc import Sequence
from contextlib import AbstractContextManager
from typing import Protocol

from domain_kernel.events import DomainEvent
from eval_service.domain.model import EvalRun, EvalRunId, GateMeasurement, Profile, Suite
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


class EvalRunRepository(Protocol):
    def add(self, run: EvalRun) -> None: ...

    def get(self, run_id: EvalRunId) -> EvalRun | None: ...

    def latest(self, suite: Suite, profile: Profile) -> EvalRun | None:
        """The most recently started run of the suite under the profile."""
        ...

    def recent(
        self, *, suite: Suite | None, profile: Profile | None, limit: int
    ) -> Sequence[EvalRun]:
        """Runs, most recently started first, optionally of one suite or profile."""
        ...


class EvalOperationsRepository(Protocol):
    def add_delivery(self, snapshot: DeliverySnapshot) -> None: ...

    def list_deliveries(self, *, channel: str | None, limit: int) -> Sequence[DeliverySnapshot]: ...

    def add_budget_alarm(self, alarm: BudgetAlarm) -> None: ...

    def list_budget_alarms(self, *, month: str | None, limit: int) -> Sequence[BudgetAlarm]: ...

    def add_cost(self, record: CostRecord) -> None: ...

    def list_costs(
        self, *, month: str | None, feature: str | None, limit: int
    ) -> Sequence[CostRecord]: ...

    def cost_totals(self, *, month: str | None, feature: str | None) -> tuple[float, int]: ...

    def add_triage(self, item: TriageItem) -> None: ...

    def get_triage(self, item_id: TriageItemId) -> TriageItem | None: ...

    def save_triage(self, item: TriageItem) -> None: ...

    def list_triage(self, *, status: TriageStatus | None, limit: int) -> Sequence[TriageItem]: ...

    def triage_counts(self) -> dict[TriageStatus, int]: ...

    def add_comparison(self, comparison: EvalComparison) -> None: ...

    def list_comparisons(self, *, limit: int) -> Sequence[EvalComparison]: ...

    def add_golden_approval(self, approval: GoldenSetApproval) -> None: ...

    def list_golden_approvals(
        self, *, set_id: str | None, limit: int
    ) -> Sequence[GoldenSetApproval]: ...


class EventSink(Protocol):
    def publish(self, event: DomainEvent) -> None: ...


class UnitOfWork(Protocol):
    @property
    def runs(self) -> EvalRunRepository: ...

    @property
    def ops(self) -> EvalOperationsRepository: ...

    @property
    def events(self) -> EventSink: ...


class UnitOfWorkFactory(Protocol):
    """``factory()`` opens one transaction; eval runs belong to no tenant."""

    def __call__(self) -> AbstractContextManager[UnitOfWork]: ...


class SuiteRunner(Protocol):
    def run(self, suite: Suite, profile: Profile) -> Sequence[GateMeasurement]:
        """Run the suite and measure its gates; raises ``EvalHarnessError`` when it cannot."""
        ...
