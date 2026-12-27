"""Unit tests for obligation evidence metadata and bulk-status routes."""

from uuid import uuid4

from fastapi.testclient import TestClient

from obligation.main import build_app
from obligation.settings import ObligationSettings


def test_evidence_and_bulk_status_handle_missing_obligation() -> None:
    app = build_app(
        ObligationSettings(service_name="obligation", obligation_store="memory", auth_mode="header")
    )
    client = TestClient(app)
    headers = {"x-tenant-id": str(uuid4())}
    missing_id = str(uuid4())

    assert (
        client.get(f"/v1/obligation/obligations/{missing_id}/evidence", headers=headers).status_code
        == 404
    )
    assert (
        client.post(
            f"/v1/obligation/obligations/{missing_id}/evidence",
            headers=headers,
            json={
                "filename": "receipt.pdf",
                "content_type": "application/pdf",
                "size_bytes": 1234,
                "sha256": "a" * 64,
            },
        ).status_code
        == 404
    )

    bulk = client.post(
        "/v1/obligation/obligations/bulk-status",
        headers=headers,
        json={"obligation_ids": [missing_id, missing_id], "action": "start"},
    )
    assert bulk.status_code == 200
    assert len(bulk.json()["results"]) == 1
    assert bulk.json()["failed"] == 1
    assert bulk.json()["succeeded"] == 0
