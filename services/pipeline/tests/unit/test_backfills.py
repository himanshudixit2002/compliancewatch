"""Unit tests for pipeline backfill routes."""

from uuid import uuid4

from fastapi.testclient import TestClient

from pipeline.main import build_app
from pipeline.settings import PipelineSettings


def test_create_and_list_backfills() -> None:
    app = build_app(
        PipelineSettings(
            service_name="pipeline",
            pipeline_store="memory",
            auth_mode="header",
            rulebook_write_token="test-write-token",
        )
    )
    client = TestClient(app)
    headers = {"x-cw-write-token": "test-write-token"}
    actor = str(uuid4())

    bad = client.post(
        "/v1/pipeline/backfills",
        headers=headers,
        json={
            "actor_id": actor,
            "reason": "Testing invalid date order",
            "source_key": "cbic_notifications",
            "date_from": "2026-02-01",
            "date_to": "2026-01-01",
        },
    )
    assert bad.status_code == 422

    unknown = client.post(
        "/v1/pipeline/backfills",
        headers=headers,
        json={
            "actor_id": actor,
            "reason": "Backfilling unknown source",
            "source_key": "missing_source",
            "date_from": "2026-01-01",
            "date_to": "2026-01-31",
        },
    )
    assert unknown.status_code == 404

    created = client.post(
        "/v1/pipeline/backfills",
        headers=headers,
        json={
            "actor_id": actor,
            "reason": "Backfilling January notifications",
            "source_key": "cbic_notifications",
            "date_from": "2026-01-01",
            "date_to": "2026-01-31",
        },
    )
    assert created.status_code == 202
    assert created.json()["status"] == "queued"
    bf_id = created.json()["id"]

    fetched = client.get(f"/v1/pipeline/backfills/{bf_id}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == bf_id

    listed = client.get("/v1/pipeline/backfills")
    assert listed.status_code == 200
    assert len(listed.json()) == 1


def test_backfill_dispatches_and_audits_when_crawl_enabled() -> None:
    from pipeline.domain.ports import CrawlStart

    started: list[CrawlStart] = []

    class _RecordingStarter:
        def start(self, crawl: CrawlStart) -> None:
            started.append(crawl)

    app = build_app(
        PipelineSettings(
            service_name="pipeline",
            pipeline_store="memory",
            auth_mode="header",
            rulebook_write_token="test-write-token",
            pipeline_crawl_enabled=True,
        ),
        starter=_RecordingStarter(),
    )
    client = TestClient(app)
    resp = client.post(
        "/v1/pipeline/backfills",
        headers={"x-cw-write-token": "test-write-token"},
        json={
            "actor_id": str(uuid4()),
            "reason": "Backfilling February notifications",
            "source_key": "cbic_notifications",
            "date_from": "2026-02-01",
            "date_to": "2026-02-28",
        },
    )
    assert resp.status_code == 202
    assert resp.json()["status"] == "dispatched"
    assert len(started) == 1
    assert started[0].source_key == "cbic_notifications"
