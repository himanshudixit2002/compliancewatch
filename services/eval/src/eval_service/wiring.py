"""What the API layer gets from the composition root, typed by protocols and use cases only, so
the api package never imports infrastructure (import-linter keeps api and infrastructure apart)."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from eval_service.application.operations import (
    ApproveGoldenSet,
    CompareRuns,
    DecideTriage,
    GetQaCoverage,
    GetQualitySummary,
    ListBudgetAlarms,
    ListComparisons,
    ListCosts,
    ListDeliveries,
    ListGoldenApprovals,
    ListTriage,
    RecordBudgetAlarm,
    RecordCost,
    RecordDelivery,
    SubmitTriage,
)
from eval_service.application.queries import GetEvalRun, ListEvalRuns
from eval_service.application.run_eval import RunEvalSuite
from eval_service.settings import EvalSettings


@dataclass(frozen=True, slots=True)
class Wiring:
    settings: EvalSettings
    store_ready: Callable[[], Awaitable[bool]]
    run_suite: RunEvalSuite
    list_runs: ListEvalRuns
    get_run: GetEvalRun
    list_deliveries: ListDeliveries
    record_delivery: RecordDelivery
    list_budget_alarms: ListBudgetAlarms
    record_budget_alarm: RecordBudgetAlarm
    list_costs: ListCosts
    record_cost: RecordCost
    submit_triage: SubmitTriage
    list_triage: ListTriage
    decide_triage: DecideTriage
    qa_coverage: GetQaCoverage
    quality_summary: GetQualitySummary
    compare_runs: CompareRuns
    list_comparisons: ListComparisons
    approve_golden_set: ApproveGoldenSet
    list_golden_approvals: ListGoldenApprovals
