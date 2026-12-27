"""Unit test for POST /v1/rulebook/review/samples."""

from fastapi.testclient import TestClient

from rulebook.main import build_app
from rulebook.settings import RulebookSettings


def test_review_samples_returns_empty_batch_when_no_decided_tasks() -> None:
    app = build_app(
        RulebookSettings(
            service_name="rulebook",
            rulebook_store="memory",
            auth_mode="header",
            rulebook_review_token="test-review-token",
        )
    )
    client = TestClient(app)
    res = client.post(
        "/v1/rulebook/review/samples",
        headers={"x-cw-review-token": "test-review-token"},
        json={"sample_size": 5, "seed": 42},
    )
    assert res.status_code == 200
    assert res.json() == {"requested": 5, "total_eligible": 0, "truncated": False, "sampled": []}
