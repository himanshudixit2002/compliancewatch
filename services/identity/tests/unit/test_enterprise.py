"""Unit tests for enterprise identity extensions (API keys, impersonations, SSO)."""

from uuid import uuid4

from fastapi.testclient import TestClient

from identity.main import build_app
from identity.settings import IdentitySettings


def test_api_keys_lifecycle_impersonation_and_sso_disabled() -> None:
    app = build_app(
        IdentitySettings(service_name="identity", identity_store="memory", auth_mode="header")
    )
    client = TestClient(app)
    tenant = str(uuid4())
    headers = {"x-tenant-id": tenant}

    created = client.post(
        "/v1/identity/api-keys",
        headers=headers,
        json={"label": "ERP sync", "scopes": ["obligations:read"]},
    )
    assert created.status_code == 201
    body = created.json()
    assert body["secret_key"].startswith("cw_live_")
    key_id = body["id"]

    listed = client.get("/v1/identity/api-keys", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert "secret_key" not in listed.json()[0]
    assert "key_hash" not in listed.json()[0]

    deleted = client.delete(f"/v1/identity/api-keys/{key_id}", headers=headers)
    assert deleted.status_code == 204
    missing = client.delete(f"/v1/identity/api-keys/{key_id}", headers=headers)
    assert missing.status_code == 404

    missing_tenant = client.post(
        "/v1/identity/admin/impersonations",
        json={
            "tenant_id": tenant,
            "reason": "Investigating customer support ticket",
            "duration_minutes": 15,
        },
    )
    assert missing_tenant.status_code == 404

    from datetime import UTC, datetime
    from uuid import UUID

    from domain_kernel.ids import TenantId
    from identity.domain.tenancy import Tenant, TenantKind

    tid = TenantId(UUID(tenant))
    with app.state.wiring.unit_of_work(tid) as uow:
        uow.tenants.add(
            Tenant(
                id=tid,
                kind=TenantKind.BUSINESS,
                name="Example Biz",
                created_at=datetime.now(UTC),
            )
        )

    imp = client.post(
        "/v1/identity/admin/impersonations",
        json={
            "tenant_id": tenant,
            "reason": "Investigating customer support ticket",
            "duration_minutes": 15,
        },
    )
    assert imp.status_code == 201
    imp_id = imp.json()["id"]
    assert imp.json()["tenant_id"] == tenant

    listed_imps = client.get("/v1/identity/admin/impersonations", params={"tenant_id": tenant})
    assert listed_imps.status_code == 200
    assert len(listed_imps.json()) == 1

    revoked_imp = client.delete(
        f"/v1/identity/admin/impersonations/{imp_id}", params={"tenant_id": tenant}
    )
    assert revoked_imp.status_code == 204

    sso = client.post(
        "/v1/identity/sso/exchange",
        json={"provider": "acme-oidc", "id_token": "example-token-value"},
    )
    assert sso.status_code == 503


def test_api_key_verify_route() -> None:
    app = build_app(
        IdentitySettings(service_name="identity", identity_store="memory", auth_mode="header")
    )
    client = TestClient(app)
    tenant = str(uuid4())
    other_tenant = str(uuid4())
    headers = {"x-tenant-id": tenant}

    created = client.post(
        "/v1/identity/api-keys",
        headers=headers,
        json={"label": "CI sync", "scopes": ["obligations:read"]},
    )
    assert created.status_code == 201
    secret_key = created.json()["secret_key"]
    key_id = created.json()["id"]

    ok = client.post(
        "/v1/identity/api-keys/verify",
        json={"tenant_id": tenant, "api_key": secret_key},
    )
    assert ok.status_code == 200
    assert ok.json() == {"valid": True, "key_id": key_id, "scopes": ["obligations:read"]}

    wrong_tenant = client.post(
        "/v1/identity/api-keys/verify",
        json={"tenant_id": other_tenant, "api_key": secret_key},
    )
    assert wrong_tenant.status_code == 200
    assert wrong_tenant.json() == {"valid": False, "key_id": None, "scopes": []}

    bad_prefix = client.post(
        "/v1/identity/api-keys/verify",
        json={"tenant_id": tenant, "api_key": "not_a_live_key"},
    )
    assert bad_prefix.status_code == 200
    assert bad_prefix.json()["valid"] is False

    client.delete(f"/v1/identity/api-keys/{key_id}", headers=headers)
    revoked = client.post(
        "/v1/identity/api-keys/verify",
        json={"tenant_id": tenant, "api_key": secret_key},
    )
    assert revoked.status_code == 200
    assert revoked.json()["valid"] is False


def test_sso_exchange_verifies_rs256_jwt_and_mints_access_token() -> None:
    from datetime import UTC, datetime, timedelta
    from types import SimpleNamespace
    from uuid import UUID

    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa

    from domain_kernel.access import Role
    from domain_kernel.ids import TenantId, UserId
    from identity.domain.tenancy import Contact, SubjectEntry, Tenant, TenantKind, User
    from identity.infrastructure.sso import OidcSsoVerifier

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    issuer = "https://sso.example.com"
    audience = "cw-web"

    app = build_app(
        IdentitySettings(
            service_name="identity",
            identity_store="memory",
            auth_mode="token",
            sso_provider_name="okta-example",
            sso_issuer=issuer,
            sso_audience=audience,
            sso_jwks_url="https://sso.example.com/.well-known/jwks.json",
        )
    )
    verifier = OidcSsoVerifier(
        provider="okta-example",
        issuer=issuer,
        audience=audience,
        jwks_url="https://sso.example.com/.well-known/jwks.json",
    )
    verifier._jwks_client = SimpleNamespace(  # type: ignore[assignment]
        get_signing_key_from_jwt=lambda _token: SimpleNamespace(key=public_key)
    )
    app.state.sso_verifier = verifier

    tenant_id = TenantId(uuid4())
    user_id = UserId(uuid4())
    now = datetime.now(UTC)
    with app.state.wiring.unit_of_work(tenant_id) as uow:
        uow.tenants.add(
            Tenant(id=tenant_id, kind=TenantKind.BUSINESS, name="SSO Biz", created_at=now)
        )
        uow.users.add(
            User(
                id=user_id,
                tenant_id=tenant_id,
                contact=Contact(email="member@example.com", phone=""),
                display_name="SSO Member",
                roles=frozenset({Role.STAFF}),
                provider="okta-example",
                provider_subject="oidc-sub-123",
                created_at=now,
                updated_at=now,
            )
        )
    with app.state.wiring.unit_of_work(None) as uow:
        uow.subjects.add(
            SubjectEntry(
                provider="okta-example",
                provider_subject="oidc-sub-123",
                tenant_id=tenant_id,
                user_id=user_id,
            )
        )

    id_token = jwt.encode(
        {
            "iss": issuer,
            "aud": audience,
            "sub": "oidc-sub-123",
            "email": "member@example.com",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="RS256",
    )
    client = TestClient(app)

    bad_aud = jwt.encode(
        {
            "iss": issuer,
            "aud": "wrong-aud",
            "sub": "oidc-sub-123",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="RS256",
    )
    assert (
        client.post(
            "/v1/identity/sso/exchange",
            json={"provider": "okta-example", "id_token": bad_aud},
        ).status_code
        == 401
    )

    exchanged = client.post(
        "/v1/identity/sso/exchange",
        json={"provider": "okta-example", "id_token": id_token},
    )
    assert exchanged.status_code == 200
    token = exchanged.json()["access_token"]
    me = client.get("/v1/identity/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert UUID(me.json()["tenant"]["id"]) == tenant_id.value
