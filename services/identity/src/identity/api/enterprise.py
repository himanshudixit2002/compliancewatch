"""API routes for API keys, audited impersonation records, and SSO exchange."""

from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from domain_kernel.access import Principal, PrincipalKind
from domain_kernel.ids import TenantId
from identity.api.admin import InternalAdmin
from identity.api.deps import Tenant, Wired
from identity.api.tenancy import tenant_admin
from identity.application.admin import internal_admin as check_internal_admin
from identity.application.audit import audit_entry
from identity.application.enterprise import (
    issue_api_key,
    start_impersonation,
    verify_api_key,
)
from identity.application.sessions import check_session, user_principal
from identity.domain.enterprise import ApiKeyRecord, EnterpriseStore, ImpersonationRecord
from identity.domain.errors import (
    MfaRequiredError,
    TenantDeletingError,
    TenantInactiveError,
    TenantNotFoundError,
    UserDisabledError,
)
from identity.domain.sso import SsoTokenInvalidError, SsoVerifier
from py_common.auth.errors import AuthForbiddenError, AuthTokenRequiredError
from py_common.auth.fastapi import CurrentPrincipal, authenticator_of
from py_common.problems import problem_responses

router = APIRouter(prefix="/v1/identity", tags=["identity"])
TenantAdmin = Annotated[Principal, Depends(tenant_admin)]


def enterprise_store(request: Request) -> EnterpriseStore:
    store: EnterpriseStore = request.app.state.enterprise_store
    return store


Store = Annotated[EnterpriseStore, Depends(enterprise_store)]


class ApiKeyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=120)
    scopes: list[str] = Field(default_factory=list, max_length=20)


class ApiKeyOut(BaseModel):
    id: UUID
    label: str
    prefix: str
    scopes: list[str]
    created_by: str | None
    created_at: datetime
    revoked_at: datetime | None

    @classmethod
    def from_record(cls, rec: ApiKeyRecord) -> "ApiKeyOut":
        return cls(
            id=rec.id,
            label=rec.label,
            prefix=rec.prefix,
            scopes=list(rec.scopes),
            created_by=rec.created_by,
            created_at=rec.created_at.astimezone(UTC),
            revoked_at=None if rec.revoked_at is None else rec.revoked_at.astimezone(UTC),
        )


class ApiKeyCreatedOut(ApiKeyOut):
    secret_key: str = Field(description="Returned once on creation; never stored in plaintext")


class ImpersonationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tenant_id: UUID
    reason: str = Field(min_length=10, max_length=2000)
    duration_minutes: int = Field(default=15, ge=5, le=60)


class ImpersonationOut(BaseModel):
    id: UUID
    tenant_id: UUID
    actor_id: str | None
    reason: str
    duration_minutes: int
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None

    @classmethod
    def from_record(cls, rec: ImpersonationRecord) -> "ImpersonationOut":
        return cls(
            id=rec.id,
            tenant_id=rec.tenant_id.value,
            actor_id=rec.actor_id,
            reason=rec.reason,
            duration_minutes=rec.duration_minutes,
            created_at=rec.created_at.astimezone(UTC),
            expires_at=rec.expires_at.astimezone(UTC),
            revoked_at=None if rec.revoked_at is None else rec.revoked_at.astimezone(UTC),
        )


class ApiKeyVerifyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tenant_id: UUID
    api_key: str = Field(min_length=8, max_length=256)


class ApiKeyVerifyOut(BaseModel):
    valid: bool
    key_id: UUID | None = None
    scopes: list[str] = Field(default_factory=list)


class SsoExchangeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str = Field(min_length=1, max_length=64)
    id_token: str = Field(min_length=10, max_length=8192)


class SsoExchangeOut(BaseModel):
    access_token: str
    token_type: str = "Bearer"
    expires_in: int


@router.post(
    "/api-keys",
    status_code=status.HTTP_201_CREATED,
    summary="Create a hashed tenant API key (raw secret returned once)",
    responses=problem_responses(401, 403, 422),
)
def create_api_key(
    body: ApiKeyIn, tenant: Tenant, caller: TenantAdmin, store: Store, wired: Wired
) -> ApiKeyCreatedOut:
    with wired.unit_of_work(tenant) as uow:
        if caller.is_authenticated:
            check_session(uow, caller)
        created = issue_api_key(
            store,
            tenant_id=tenant,
            label=body.label,
            scopes=body.scopes,
            created_by=caller.subject or None,
        )
        uow.audit.write(
            audit_entry(
                "api_key.created",
                tenant_id=tenant,
                subject_type="api_key",
                subject_id=str(created.record.id),
                at=created.record.created_at,
                after={
                    "label": created.record.label,
                    "prefix": created.record.prefix,
                    "scopes": list(created.record.scopes),
                },
                principal=caller,
            )
        )
    base = ApiKeyOut.from_record(created.record).model_dump()
    return ApiKeyCreatedOut(**base, secret_key=created.raw_key)


@router.get(
    "/api-keys",
    summary="List tenant API key metadata (never returns raw secrets)",
    responses=problem_responses(401, 403),
)
def list_api_keys(
    tenant: Tenant, caller: TenantAdmin, store: Store, wired: Wired
) -> Sequence[ApiKeyOut]:
    if caller.is_authenticated:
        with wired.unit_of_work(tenant) as uow:
            check_session(uow, caller)
    return [ApiKeyOut.from_record(rec) for rec in store.list_api_keys(tenant)]


@router.delete(
    "/api-keys/{key_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Revoke a tenant API key",
    responses=problem_responses(401, 403, 404),
)
def revoke_api_key(
    key_id: UUID, tenant: Tenant, caller: TenantAdmin, store: Store, wired: Wired
) -> Response:
    now = datetime.now(UTC)
    with wired.unit_of_work(tenant) as uow:
        if caller.is_authenticated:
            check_session(uow, caller)
        revoked = store.revoke_api_key(tenant, key_id, now)
        if not revoked:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
        uow.audit.write(
            audit_entry(
                "api_key.revoked",
                tenant_id=tenant,
                subject_type="api_key",
                subject_id=str(key_id),
                at=now,
                principal=caller,
            )
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/admin/impersonations",
    status_code=status.HTTP_201_CREATED,
    summary="Record a time-boxed, reason-audited admin impersonation request",
    responses=problem_responses(401, 403, 404, 422),
)
def create_impersonation(
    body: ImpersonationIn, principal: InternalAdmin, store: Store, wired: Wired
) -> ImpersonationOut:
    target = TenantId(body.tenant_id)
    with wired.unit_of_work(principal.tenant_id) as uow:
        check_internal_admin(uow, principal)
    with wired.unit_of_work(target) as uow:
        if uow.tenants.get(target) is None:
            raise TenantNotFoundError()
        record = start_impersonation(
            store,
            tenant_id=target,
            actor_id=principal.subject or None,
            reason=body.reason,
            duration_minutes=body.duration_minutes,
        )
        uow.audit.write(
            audit_entry(
                "tenant.impersonation_started",
                tenant_id=target,
                subject_type="admin_impersonation",
                subject_id=str(record.id),
                at=record.created_at,
                reason=record.reason,
                after={"duration_minutes": record.duration_minutes},
                principal=principal,
            )
        )
    return ImpersonationOut.from_record(record)


@router.get(
    "/admin/impersonations",
    summary="List impersonation records for a tenant (internal admins)",
    responses=problem_responses(401, 403),
)
def list_impersonations(
    tenant_id: Annotated[UUID, Query()],
    principal: InternalAdmin,
    store: Store,
    wired: Wired,
) -> Sequence[ImpersonationOut]:
    with wired.unit_of_work(principal.tenant_id) as uow:
        check_internal_admin(uow, principal)
    return [
        ImpersonationOut.from_record(rec) for rec in store.list_impersonations(TenantId(tenant_id))
    ]


@router.delete(
    "/admin/impersonations/{impersonation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Revoke an active impersonation record early (internal admins)",
    responses=problem_responses(401, 403, 404),
)
def revoke_impersonation(
    impersonation_id: UUID,
    tenant_id: Annotated[UUID, Query()],
    principal: InternalAdmin,
    store: Store,
    wired: Wired,
) -> Response:
    target = TenantId(tenant_id)
    with wired.unit_of_work(principal.tenant_id) as uow:
        check_internal_admin(uow, principal)
    now = datetime.now(UTC)
    if not store.revoke_impersonation(target, impersonation_id, now):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Impersonation not found")
    with wired.unit_of_work(target) as uow:
        uow.audit.write(
            audit_entry(
                "tenant.impersonation_revoked",
                tenant_id=target,
                subject_type="admin_impersonation",
                subject_id=str(impersonation_id),
                at=now,
                principal=principal,
            )
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _internal_caller(request: Request, principal: CurrentPrincipal) -> Principal:
    if not principal.is_authenticated:
        if authenticator_of(request).mode != "header":
            raise AuthTokenRequiredError(
                "API key verification requires a service token as Authorization: Bearer <token>"
            )
        return principal
    if principal.kind is not PrincipalKind.SERVICE:
        raise AuthForbiddenError("API key verification is restricted to internal services")
    return principal


ServiceCaller = Annotated[Principal, Depends(_internal_caller)]


@router.post(
    "/api-keys/verify",
    summary="Verify a tenant API key (internal service-to-service only)",
    responses=problem_responses(401, 403, 422),
)
def verify_tenant_api_key(
    body: ApiKeyVerifyIn,
    caller: ServiceCaller,
    store: Store,
) -> ApiKeyVerifyOut:
    matched = verify_api_key(store, TenantId(body.tenant_id), body.api_key)
    if matched is None:
        return ApiKeyVerifyOut(valid=False)
    return ApiKeyVerifyOut(valid=True, key_id=matched.id, scopes=list(matched.scopes))


@router.post(
    "/sso/exchange",
    summary="Exchange an enterprise OIDC/SSO ID token for a ComplianceWatch session token",
    responses=problem_responses(401, 403, 422, 503),
)
def sso_exchange(
    request: Request,
    body: SsoExchangeIn,
    wired: Wired,
) -> SsoExchangeOut:
    verifier: SsoVerifier | None = getattr(request.app.state, "sso_verifier", None)
    if verifier is None or body.provider.strip() != verifier.provider:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"Enterprise SSO provider '{body.provider}' is not configured in this environment."
            ),
        )
    try:
        verified = verifier.verify(body.id_token)
    except SsoTokenInvalidError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    with wired.unit_of_work(None) as uow:
        entry = uow.subjects.find(verified.provider, verified.subject)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No active ComplianceWatch user is linked to this SSO identity.",
        )
    with wired.unit_of_work(entry.tenant_id) as uow:
        tenant = uow.tenants.get(entry.tenant_id)
        user = uow.users.get(entry.user_id)
    if tenant is None or user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No active ComplianceWatch user is linked to this SSO identity.",
        )
    if tenant.is_deleting:
        raise TenantDeletingError()
    if not tenant.is_active:
        raise TenantInactiveError()
    if not user.is_active:
        raise UserDisabledError()
    if user.requires_mfa and not verified.mfa:
        raise MfaRequiredError()
    principal = user_principal(user, mfa=verified.mfa)
    ttl = timedelta(seconds=wired.settings.access_token_ttl_seconds)
    issued = wired.minter.mint(principal, ttl)
    with wired.unit_of_work(entry.tenant_id) as uow:
        uow.audit.write(
            audit_entry(
                "session.sso_exchanged",
                tenant_id=entry.tenant_id,
                subject_type="user",
                subject_id=str(user.id.value),
                at=datetime.now(UTC),
                after={"provider": verified.provider, "mfa": verified.mfa},
                principal=principal,
            )
        )
    return SsoExchangeOut(access_token=issued.token, expires_in=issued.expires_in)
