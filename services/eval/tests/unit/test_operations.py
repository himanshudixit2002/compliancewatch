"""Unit tests for eval operations routes (WP27, WP28, quality, comparison, golden approval)."""

from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient

from eval_service.domain.model import EvalRun, GateMeasurement, Profile, Suite
from eval_service.domain.operations import BudgetAlarm, CostRecord, DeliverySnapshot
from eval_service.main import build_app
from eval_service.settings import EvalSettings


def _seed_run(app: FastAPI, values: list[float], suite: Suite = Suite.QA) -> str:
    now = datetime(2026, 1, 1, tzinfo=UTC)
    store = app.state.wiring.list_runs._unit_of_work
    run = EvalRun.record(
        suite=suite,
        profile=Profile.CI,
        started_at=now,
        completed_at=now,
        measurements=[
            GateMeasurement(
                name=f"gate_{i}",
                metric="precision",
                threshold=0.8,
                value=v,
                passed=v >= 0.8,
            )
            for i, v in enumerate(values)
        ],
        previous=None,
    )
    with store() as uow:
        uow.runs.add(run)
    return str(run.id.value)


def test_triage_masks_pii_and_tracks_decision_and_coverage() -> None:
    app = build_app(EvalSettings(service_name="eval", eval_store="memory", auth_mode="header"))
    client = TestClient(app)
    _seed_run(app, [0.9, 0.7])

    created = client.post(
        "/v1/eval/triage",
        json={
            "question": "Is PAN ABCDE1234F or abcde1234f required for 27ABCDE1234F1Z5?",
            "answer_excerpt": "Contact owner@example.com for help.",
            "feedback": "thumbs_down",
            "reason": "Missing citation for 9876543210",
        },
    )
    assert created.status_code == 201
    item = created.json()
    assert "ABCDE1234F" not in item["question_masked"]
    assert "abcde1234f" not in item["question_masked"]
    assert "owner@example.com" not in item["answer_excerpt_masked"]
    assert "9876543210" not in item["reason"]
    assert item["status"] == "open"

    listed = client.get("/v1/eval/triage", params={"status": "open"})
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    decided = client.post(
        f"/v1/eval/triage/{item['id']}/decision",
        json={"decision": "accepted", "note": "Valid gap"},
    )
    assert decided.status_code == 200
    assert decided.json()["status"] == "accepted"

    again = client.post(
        f"/v1/eval/triage/{item['id']}/decision",
        json={"decision": "dismissed", "note": "Too late"},
    )
    assert again.status_code == 409

    missing = client.post(
        "/v1/eval/triage/00000000-0000-4000-8000-000000000099/decision",
        json={"decision": "dismissed", "note": "Missing"},
    )
    assert missing.status_code == 404

    coverage = client.get("/v1/eval/qa-coverage")
    assert coverage.status_code == 200
    assert coverage.json()["accepted_triage"] == 1
    assert coverage.json()["gates_passed"] == 1
    assert coverage.json()["gates_total"] == 2
    assert coverage.json()["coverage_ratio"] == 0.5


def test_deliveries_alarms_costs_quality_comparison_and_approval() -> None:
    app = build_app(EvalSettings(service_name="eval", eval_store="memory", auth_mode="header"))
    client = TestClient(app)
    store = app.state.wiring.list_deliveries._uow  # type: ignore[attr-defined]
    now = datetime(2026, 1, 2, tzinfo=UTC)
    store.ops_state.deliveries.append(
        DeliverySnapshot(
            id="d1",
            period_label="2026-01",
            channel="whatsapp",
            sent=10,
            delivered=8,
            failed=2,
            recorded_at=now,
        )
    )
    store.ops_state.alarms.append(
        BudgetAlarm(
            id="a1",
            scope="feature",
            scope_key="qa",
            month="2026-01",
            spent_usd=8.5,
            budget_usd=10.0,
            raised_at=now,
        )
    )
    store.ops_state.costs.append(
        CostRecord(
            id="c1",
            month="2026-01",
            feature="qa",
            model="example-model",
            calls=5,
            input_tokens=1000,
            output_tokens=200,
            total_usd=0.25,
            recorded_at=now,
        )
    )

    deliveries = client.get("/v1/eval/deliveries", params={"channel": "whatsapp"})
    assert deliveries.status_code == 200
    assert deliveries.json()[0]["bounce_rate"] == 0.2

    alarms = client.get("/v1/eval/budget-alarms", params={"month": "2026-01"})
    assert alarms.status_code == 200
    assert alarms.json()[0]["ratio"] == 0.85

    costs = client.get("/v1/eval/costs", params={"month": "2026-01", "feature": "qa"})
    assert costs.status_code == 200
    assert costs.json()["total_usd"] == 0.25
    assert costs.json()["total_calls"] == 5

    base_id = _seed_run(app, [0.7, 0.9], suite=Suite.QA)
    cand_id = _seed_run(app, [0.85, 0.8], suite=Suite.QA)
    comp = client.post(
        "/v1/eval/comparisons",
        json={"baseline_run_id": base_id, "candidate_run_id": cand_id},
    )
    assert comp.status_code == 201
    gates = {g["name"]: g["status"] for g in comp.json()["gates"]}
    assert gates == {"gate_0": "improved", "gate_1": "regressed"}

    approved = client.post(
        "/v1/eval/golden-sets/qa-kag/approve",
        json={"version": "v1", "note": "Reviewed by analyst"},
    )
    assert approved.status_code == 201
    assert approved.json()["set_id"] == "qa-kag"

    quality = client.get("/v1/eval/quality")
    assert quality.status_code == 200
    suites = {s["suite"]: s for s in quality.json()["suites"]}
    assert suites["qa"]["gates_total"] == 2
