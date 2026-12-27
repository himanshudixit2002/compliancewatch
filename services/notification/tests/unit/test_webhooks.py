"""Unit tests for outbound webhooks and recipient digest update."""

from uuid import uuid4

from fastapi.testclient import TestClient

from notification.main import build_app
from notification.settings import NotificationSettings


def test_webhooks_ssrf_guard_and_crud() -> None:
    app = build_app(
        NotificationSettings(
            service_name="notification", notification_store="memory", auth_mode="header"
        )
    )
    client = TestClient(app)
    headers = {"x-tenant-id": str(uuid4())}

    for bad_url in (
        "http://example.com/hook",
        "https://localhost/hook",
        "https://127.0.0.1/hook",
        "https://100.64.0.1/hook",
        "https://user:pass@hooks.example.com/hook",
        "https://hooks.example.com:8443/hook",
        "https://169.254.169.254/latest",
    ):
        bad = client.post(
            "/v1/notification/webhooks",
            headers=headers,
            json={"url": bad_url, "events": ["rule.published"]},
        )
        assert bad.status_code == 422

    bad_event = client.post(
        "/v1/notification/webhooks",
        headers=headers,
        json={"url": "https://hooks.example.com/cw", "events": ["NOT VALID"]},
    )
    assert bad_event.status_code == 422

    created = client.post(
        "/v1/notification/webhooks",
        headers=headers,
        json={"url": "https://hooks.example.com/cw", "events": ["rule.published"]},
    )
    assert created.status_code == 201
    hook = created.json()
    assert hook["signing_secret"].startswith("whsec_")

    listed = client.get("/v1/notification/webhooks", headers=headers)
    assert listed.status_code == 200
    assert "signing_secret" not in listed.json()[0]

    deliveries = client.get(f"/v1/notification/webhooks/{hook['id']}/deliveries", headers=headers)
    assert deliveries.status_code == 200
    assert deliveries.json() == []

    deleted = client.delete(f"/v1/notification/webhooks/{hook['id']}", headers=headers)
    assert deleted.status_code == 204
    after = client.get(f"/v1/notification/webhooks/{hook['id']}/deliveries", headers=headers)
    assert after.status_code == 404


def test_webhook_secret_encryption_dispatch_and_export(monkeypatch: object) -> None:
    import io
    from types import SimpleNamespace
    from typing import Any
    from uuid import UUID

    import pytest
    from cryptography.fernet import Fernet

    from domain_kernel.ids import TenantId
    from notification.application.export import ExportTenantData
    from notification.application.webhooks import (
        MemoryWebhookStore,
        decrypt_webhook_secret,
        dispatch_event,
        register_webhook,
        sign_webhook_payload,
    )
    from notification.infrastructure.memory import MemoryStore

    assert isinstance(monkeypatch, pytest.MonkeyPatch)
    key = Fernet.generate_key().decode("ascii")
    store = MemoryWebhookStore()
    tenant = TenantId(uuid4())
    created = register_webhook(
        store,
        tenant_id=tenant,
        url="https://hooks.example.com/events",
        events=["obligation.created"],
        secret_key=key,
    )
    assert created.record.secret_ciphertext is not None
    assert created.signing_secret not in created.record.secret_ciphertext
    assert decrypt_webhook_secret(created.record.secret_ciphertext, key) == created.signing_secret

    captured: list[Any] = []

    class _FakeResp(io.BytesIO):
        status = 200

        def __enter__(self) -> "_FakeResp":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    def _open(req: Any, timeout: float = 5.0) -> _FakeResp:
        captured.append(req)
        return _FakeResp(b"ok")

    monkeypatch.setattr(
        "notification.application.webhooks.socket.getaddrinfo",
        lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", 443))],
    )
    deliveries = dispatch_event(
        store,
        tenant,
        "obligation.created",
        {"obligation_id": str(uuid4())},
        secret_key=key,
        opener=SimpleNamespace(open=_open),  # type: ignore[arg-type]
    )
    assert len(deliveries) == 1
    assert deliveries[0].succeeded is True
    assert deliveries[0].status_code == 200
    assert len(captured) == 1
    req = captured[0]
    ts = int(req.headers["X-compliancewatch-timestamp"])
    expected_sig = sign_webhook_payload(created.signing_secret, ts, req.data)
    assert req.headers["X-compliancewatch-signature"] == expected_sig

    exported = ExportTenantData(MemoryStore(), webhooks=store).run(tenant)
    assert len(exported.sections["webhooks"]) == 1
    assert len(exported.sections["webhook_deliveries"]) == 1
    hook_row = exported.sections["webhooks"][0]
    assert UUID(hook_row["id"]) == created.record.id
    assert "secret_hash" not in hook_row
    assert "secret_ciphertext" not in hook_row
    delivery_row = exported.sections["webhook_deliveries"][0]
    assert delivery_row["webhook_id"] == str(created.record.id)
    assert delivery_row["succeeded"] is True


def test_webhook_dispatch_retries_transient_errors_only(monkeypatch: object) -> None:
    import io
    from types import SimpleNamespace
    from typing import Any

    import pytest

    from domain_kernel.ids import TenantId
    from notification.application.webhooks import (
        MemoryWebhookStore,
        dispatch_event,
        register_webhook,
    )

    assert isinstance(monkeypatch, pytest.MonkeyPatch)
    monkeypatch.setattr(
        "notification.application.webhooks.socket.getaddrinfo",
        lambda host, port, type=0: [(2, 1, 6, "", ("93.184.216.34", 443))],
    )
    monkeypatch.setattr("notification.application.webhooks.time.sleep", lambda _: None)
    store = MemoryWebhookStore()
    tenant = TenantId(uuid4())
    register_webhook(
        store,
        tenant_id=tenant,
        url="https://hooks.example.com/retry",
        events=["obligation.created"],
    )

    class _Resp(io.BytesIO):
        def __init__(self, status: int) -> None:
            super().__init__(b"ok")
            self.status = status

        def __enter__(self) -> "_Resp":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    attempts = 0

    def _flaky_open(req: Any, timeout: float = 5.0) -> _Resp:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise OSError("temporary reset")
        if attempts == 2:
            return _Resp(503)
        return _Resp(200)

    deliveries = dispatch_event(
        store,
        tenant,
        "obligation.created",
        {"id": "1"},
        opener=SimpleNamespace(open=_flaky_open),  # type: ignore[arg-type]
    )
    assert attempts == 3
    assert len(deliveries) == 1
    assert deliveries[0].succeeded is True
    assert deliveries[0].status_code == 200

    bad_attempts = 0

    def _client_error(req: Any, timeout: float = 5.0) -> _Resp:
        nonlocal bad_attempts
        bad_attempts += 1
        return _Resp(400)

    bad_deliveries = dispatch_event(
        store,
        tenant,
        "obligation.created",
        {"id": "2"},
        opener=SimpleNamespace(open=_client_error),  # type: ignore[arg-type]
    )
    assert bad_attempts == 1
    assert bad_deliveries[0].succeeded is False
    assert bad_deliveries[0].status_code == 400


def test_webhook_routes_record_audit_entries() -> None:
    from domain_kernel.ids import TenantId

    settings = NotificationSettings(
        service_name="notification", notification_store="memory", auth_mode="header"
    )
    app = build_app(settings)
    client = TestClient(app)
    tenant = uuid4()
    headers = {"x-tenant-id": str(tenant)}

    created = client.post(
        "/v1/notification/webhooks",
        headers=headers,
        json={"url": "https://hooks.example.com/audit", "events": ["rule.published"]},
    )
    assert created.status_code == 201
    hook_id = created.json()["id"]
    deleted = client.delete(f"/v1/notification/webhooks/{hook_id}", headers=headers)
    assert deleted.status_code == 204

    with app.state.wiring.unit_of_work(TenantId(tenant)) as unit:
        actions = [entry.action for entry in unit.audit._log]
    assert "webhook.created" in actions
    assert "webhook.deleted" in actions
