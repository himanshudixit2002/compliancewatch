"""Unit test for GET /v1/businesses/summary route ordering and shape."""

from uuid import uuid4

from fastapi.testclient import TestClient

from profile_service.main import build_app
from profile_service.settings import ProfileSettings


def test_businesses_summary_route_returns_counts() -> None:
    app = build_app(
        ProfileSettings(service_name="profile", profile_store="memory", auth_mode="header")
    )
    client = TestClient(app)
    headers = {"x-tenant-id": str(uuid4())}
    res = client.get("/v1/businesses/summary", headers=headers)
    assert res.status_code == 200
    assert res.json() == {
        "total_businesses": 0,
        "total_registrations": 0,
        "truncated": False,
        "items": [],
    }

    created = client.post(
        "/v1/businesses",
        headers={**headers, "Idempotency-Key": str(uuid4())},
        json={"name": "Example Traders", "gstin": "27AABCU9603R1ZM"},
    )
    assert created.status_code in (200, 201)
    after = client.get("/v1/businesses/summary", headers=headers)
    assert after.status_code == 200
    body = after.json()
    assert body["total_businesses"] == 1
    assert body["total_registrations"] == 1
    assert len(body["items"]) == 1
    assert body["items"][0]["gstins"] == ["27AABCU9603R1ZM"]
