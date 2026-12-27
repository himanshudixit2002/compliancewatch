"""Routes of the eval service. Business logic lives in application use cases.

Who may call each route with an access token is in ``api.deps``: an admin starts a run, any
regulatory role reads them. Starting a run is synchronous: the harness's ``ci`` suites take
seconds; a nightly suite against a real model holds the request until it finishes or
``CW_EVAL_HARNESS_TIMEOUT_SECONDS`` passes.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Query, status

from eval_service.api.deps import Admin, AdminOrService, AnyUser, Operator, Reviewer, Wired
from eval_service.api.operations_schemas import (
    BudgetAlarmIn,
    BudgetAlarmOut,
    ComparisonIn,
    ComparisonOut,
    CostRecordIn,
    CostRecordOut,
    CostsSummaryOut,
    DeliverySnapshotIn,
    DeliverySnapshotOut,
    GoldenSetApprovalIn,
    GoldenSetApprovalOut,
    QaCoverageOut,
    QualityOut,
    SuiteQualityOut,
    TriageDecisionIn,
    TriageIn,
    TriageItemOut,
)
from eval_service.api.schemas import RunIn, RunOut, RunSummaryOut
from eval_service.application.queries import MAX_LIMIT, RunQuery
from eval_service.domain.model import EvalRunId, Profile, Suite
from eval_service.domain.operations import TriageItemId, TriageStatus
from py_common.problems import problem_responses

router = APIRouter(prefix="/v1/eval", tags=["eval"])


@router.get("/ping")
async def ping() -> dict[str, str]:
    return {"service": "eval", "status": "pong"}


@router.post(
    "/runs",
    status_code=status.HTTP_201_CREATED,
    summary="Run one harness suite under a profile and store the run with its gates and drift",
    responses=problem_responses(401, 403, 422, 502),
)
def start_run(body: RunIn, caller: Admin, wired: Wired) -> RunOut:
    """Failing gates are a result: the run is stored and ``passed`` is false. A harness that
    stops before measuring its gates is a 502 ``eval-harness-failed`` and stores nothing."""
    return RunOut.from_run(wired.run_suite.run(body.suite, body.profile))


@router.get(
    "/runs",
    summary="Stored runs, latest first, optionally of one suite or profile",
    responses=problem_responses(401, 403, 422),
)
def list_runs(
    caller: Operator,
    wired: Wired,
    suite: Annotated[Suite | None, Query(description="Only runs of this suite")] = None,
    profile: Annotated[Profile | None, Query(description="Only runs under this profile")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT, description="At most this many runs")] = 20,
) -> list[RunSummaryOut]:
    runs = wired.list_runs.run(RunQuery(suite=suite, profile=profile, limit=limit))
    return [RunSummaryOut.from_run(run) for run in runs]


@router.get(
    "/runs/{run_id}",
    summary="One stored run with every gate and its drift against the previous run",
    responses=problem_responses(401, 403, 404, 422),
)
def get_run(
    caller: Operator,
    wired: Wired,
    run_id: Annotated[UUID, Path(description="The run's id")],
) -> RunOut:
    return RunOut.from_run(wired.get_run.run(EvalRunId(run_id)))


@router.get(
    "/deliveries",
    summary="Notification delivery quality snapshots",
    responses=problem_responses(401, 403, 422),
)
def list_deliveries(
    caller: Operator,
    wired: Wired,
    channel: Annotated[str | None, Query(max_length=32)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> list[DeliverySnapshotOut]:
    return [
        DeliverySnapshotOut.from_domain(item)
        for item in wired.list_deliveries.run(channel=channel, limit=limit)
    ]


@router.post(
    "/deliveries",
    status_code=status.HTTP_201_CREATED,
    summary="Record a notification delivery quality snapshot",
    responses=problem_responses(401, 403, 422),
)
def record_delivery(
    body: DeliverySnapshotIn, caller: AdminOrService, wired: Wired
) -> DeliverySnapshotOut:
    return DeliverySnapshotOut.from_domain(
        wired.record_delivery.run(
            period_label=body.period_label,
            channel=body.channel,
            sent=body.sent,
            delivered=body.delivered,
            failed=body.failed,
        )
    )


@router.get(
    "/budget-alarms",
    summary="Recorded LLM budget alarms",
    responses=problem_responses(401, 403, 422),
)
def list_budget_alarms(
    caller: Operator,
    wired: Wired,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> list[BudgetAlarmOut]:
    return [
        BudgetAlarmOut.from_domain(item)
        for item in wired.list_budget_alarms.run(month=month, limit=limit)
    ]


@router.post(
    "/budget-alarms",
    status_code=status.HTTP_201_CREATED,
    summary="Record an LLM budget alarm event",
    responses=problem_responses(401, 403, 422),
)
def record_budget_alarm(
    body: BudgetAlarmIn, caller: AdminOrService, wired: Wired
) -> BudgetAlarmOut:
    return BudgetAlarmOut.from_domain(
        wired.record_budget_alarm.run(
            scope=body.scope,
            scope_key=body.scope_key,
            month=body.month,
            spent_usd=body.spent_usd,
            budget_usd=body.budget_usd,
        )
    )


@router.get(
    "/costs",
    summary="Aggregated LLM cost records across features and models",
    responses=problem_responses(401, 403, 422),
)
def list_costs(
    caller: Admin,
    wired: Wired,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None,
    feature: Annotated[str | None, Query(max_length=64)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 100,
) -> CostsSummaryOut:
    items, total_usd, total_calls = wired.list_costs.run(month=month, feature=feature, limit=limit)
    return CostsSummaryOut(
        items=[CostRecordOut.from_domain(item) for item in items],
        total_usd=total_usd,
        total_calls=total_calls,
    )


@router.post(
    "/costs",
    status_code=status.HTTP_201_CREATED,
    summary="Record an aggregated LLM cost row",
    responses=problem_responses(401, 403, 422),
)
def record_cost(body: CostRecordIn, caller: AdminOrService, wired: Wired) -> CostRecordOut:
    return CostRecordOut.from_domain(
        wired.record_cost.run(
            month=body.month,
            feature=body.feature,
            model=body.model,
            calls=body.calls,
            input_tokens=body.input_tokens,
            output_tokens=body.output_tokens,
            total_usd=body.total_usd,
        )
    )


@router.post(
    "/triage",
    status_code=status.HTTP_201_CREATED,
    summary="Submit masked Q&A answer feedback to the triage queue",
    responses=problem_responses(401, 403, 422),
)
def submit_triage(body: TriageIn, caller: AnyUser, wired: Wired) -> TriageItemOut:
    actor = caller.subject if caller.subject else None
    item = wired.submit_triage.run(
        question=body.question,
        answer_excerpt=body.answer_excerpt,
        feedback=body.feedback,
        reason=body.reason,
        actor_id=actor,
    )
    return TriageItemOut.from_domain(item)


@router.get(
    "/triage",
    summary="List Q&A triage queue items",
    responses=problem_responses(401, 403, 422),
)
def list_triage(
    caller: Operator,
    wired: Wired,
    status_filter: Annotated[TriageStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> list[TriageItemOut]:
    return [
        TriageItemOut.from_domain(item)
        for item in wired.list_triage.run(status=status_filter, limit=limit)
    ]


@router.post(
    "/triage/{item_id}/decision",
    summary="Decide an open Q&A triage item",
    responses=problem_responses(401, 403, 404, 409, 422),
)
def decide_triage(
    item_id: Annotated[UUID, Path(description="Triage item id")],
    body: TriageDecisionIn,
    caller: Operator,
    wired: Wired,
) -> TriageItemOut:
    actor = caller.subject if caller.subject else None
    item = wired.decide_triage.run(
        item_id=TriageItemId(item_id),
        decision=body.decision,
        note=body.note,
        actor_id=actor,
    )
    return TriageItemOut.from_domain(item)


@router.get(
    "/qa-coverage",
    summary="Q&A evaluation coverage and triage counts",
    responses=problem_responses(401, 403),
)
def get_qa_coverage(caller: Operator, wired: Wired) -> QaCoverageOut:
    return QaCoverageOut.from_domain(wired.qa_coverage.run())


@router.get(
    "/quality",
    summary="Aggregate quality summary from the latest evaluation runs",
    responses=problem_responses(401, 403, 422),
)
def get_quality(
    caller: AnyUser,
    wired: Wired,
    profile: Annotated[Profile | None, Query()] = None,
) -> QualityOut:
    return QualityOut(
        suites=[
            SuiteQualityOut.from_domain(item) for item in wired.quality_summary.run(profile=profile)
        ]
    )


@router.post(
    "/comparisons",
    status_code=status.HTTP_201_CREATED,
    summary="Compare two stored evaluation runs of the same suite",
    responses=problem_responses(401, 403, 404, 422),
)
def compare_runs(body: ComparisonIn, caller: Operator, wired: Wired) -> ComparisonOut:
    actor = caller.subject if caller.subject else None
    comparison = wired.compare_runs.run(
        baseline_run_id=EvalRunId(body.baseline_run_id),
        candidate_run_id=EvalRunId(body.candidate_run_id),
        actor_id=actor,
    )
    return ComparisonOut.from_domain(comparison)


@router.get(
    "/comparisons",
    summary="List stored evaluation run comparisons, newest first",
    responses=problem_responses(401, 403, 422),
)
def list_comparisons(
    caller: Operator,
    wired: Wired,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> list[ComparisonOut]:
    return [ComparisonOut.from_domain(item) for item in wired.list_comparisons.run(limit=limit)]


@router.post(
    "/golden-sets/{set_id}/approve",
    status_code=status.HTTP_201_CREATED,
    summary="Record reviewer approval of a golden evaluation set version",
    responses=problem_responses(401, 403, 422),
)
def approve_golden_set(
    set_id: Annotated[str, Path(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9._-]+$")],
    body: GoldenSetApprovalIn,
    caller: Reviewer,
    wired: Wired,
) -> GoldenSetApprovalOut:
    actor = caller.subject if caller.subject else None
    approval = wired.approve_golden_set.run(
        set_id=set_id,
        version=body.version,
        note=body.note,
        actor_id=actor,
    )
    return GoldenSetApprovalOut.from_domain(approval)


@router.get(
    "/golden-sets/approvals",
    summary="List golden set approvals, newest first",
    responses=problem_responses(401, 403, 422),
)
def list_golden_approvals(
    caller: Operator,
    wired: Wired,
    set_id: Annotated[str | None, Query(max_length=128)] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
) -> list[GoldenSetApprovalOut]:
    return [
        GoldenSetApprovalOut.from_domain(item)
        for item in wired.list_golden_approvals.run(set_id=set_id, limit=limit)
    ]
