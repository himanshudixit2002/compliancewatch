"""Outbound webhook endpoints under ``/v1/notification/webhooks`` (tenant admins only outside header
mode)."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field

from domain_kernel.access import TENANT_ADMIN_ROLES, Principal
from domain_kernel.audit import AuditEntry
from notification.api.deps import Tenant, Wired
from notification.application.webhooks import (
    deliver_test_ping,
    register_webhook,
)
from notification.domain.webhooks import WebhookDelivery, WebhookRecord, WebhookStore
from py_common.audit import audit_actor, current_correlation_id
from py_common.auth.errors import AuthTokenRequiredError
from py_common.auth.fastapi import authenticator_of, require_roles
from py_common.problems import problem_responses

router = APIRouter(prefix="/v1/notification/webhooks", tags=["notifications"])

_webhook_admin_roles = require_roles(TENANT_ADMIN_ROLES)


async def webhook_admin(
    request: Request, principal: Annotated[Principal, Depends(_webhook_admin_roles)]
) -> Principal:
    if not principal.is_authenticated and authenticator_of(request).mode != "header":
        raise AuthTokenRequiredError(
            "Managing webhooks needs a tenant admin access token as Authorization: Bearer <token>"
        )
    return principal


WebhookAdmin = Annotated[Principal, Depends(webhook_admin)]


def webhook_store(request: Request) -> WebhookStore:
    store: WebhookStore = request.app.state.webhook_store
    return store


def webhook_secret_key(request: Request) -> str | None:
    key: str | None = getattr(request.app.state, "webhook_secret_key", None)
    return key


Store = Annotated[WebhookStore, Depends(webhook_store)]
SecretKey = Annotated[str | None, Depends(webhook_secret_key)]


class WebhookIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=8, max_length=2000)
    events: list[str] = Field(min_length=1, max_length=20)


class WebhookOut(BaseModel):
    id: UUID
    url: str
    events: list[str]
    secret_prefix: str
    created_at: datetime

    @classmethod
    def from_record(cls, rec: WebhookRecord) -> "WebhookOut":
        return cls(
            id=rec.id,
            url=rec.url,
            events=list(rec.events),
            secret_prefix=rec.secret_prefix,
            created_at=rec.created_at.astimezone(UTC),
        )


class WebhookCreatedOut(WebhookOut):
    signing_secret: str = Field(description="Returned once on creation for HMAC verification")


class WebhookDeliveryOut(BaseModel):
    id: UUID
    webhook_id: UUID
    event_type: str
    status_code: int | None
    succeeded: bool
    attempted_at: datetime

    @classmethod
    def from_record(cls, item: WebhookDelivery) -> "WebhookDeliveryOut":
        return cls(
            id=item.id,
            webhook_id=item.webhook_id,
            event_type=item.event_type,
            status_code=item.status_code,
            succeeded=item.succeeded,
            attempted_at=item.attempted_at.astimezone(UTC),
        )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Register an HTTPS outbound webhook endpoint",
    responses=problem_responses(401, 403, 422),
)
def create_webhook(
    body: WebhookIn,
    tenant: Tenant,
    caller: WebhookAdmin,
    store: Store,
    secret_key: SecretKey,
    wired: Wired,
) -> WebhookCreatedOut:
    try:
        created = register_webhook(
            store,
            tenant_id=tenant,
            url=body.url,
            events=body.events,
            secret_key=secret_key,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    with wired.unit_of_work(tenant) as unit:
        unit.audit.write(
            AuditEntry(
                action="webhook.created",
                tenant_id=tenant,
                subject_type="webhook",
                subject_id=str(created.record.id),
                actor=audit_actor("notification", caller),
                after={"url": created.record.url, "events": list(created.record.events)},
                occurred_at=created.record.created_at,
                correlation_id=current_correlation_id(),
            )
        )
    base = WebhookOut.from_record(created.record).model_dump()
    return WebhookCreatedOut(**base, signing_secret=created.signing_secret)


@router.get(
    "",
    summary="List registered webhooks for the tenant",
    responses=problem_responses(401, 403),
)
def list_webhooks(tenant: Tenant, caller: WebhookAdmin, store: Store) -> Sequence[WebhookOut]:
    return [WebhookOut.from_record(rec) for rec in store.list(tenant)]


@router.delete(
    "/{webhook_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Delete a registered webhook",
    responses=problem_responses(401, 403, 404),
)
def delete_webhook(
    webhook_id: UUID, tenant: Tenant, caller: WebhookAdmin, store: Store, wired: Wired
) -> Response:
    if not store.delete(tenant, webhook_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
    with wired.unit_of_work(tenant) as unit:
        unit.audit.write(
            AuditEntry(
                action="webhook.deleted",
                tenant_id=tenant,
                subject_type="webhook",
                subject_id=str(webhook_id),
                actor=audit_actor("notification", caller),
                occurred_at=datetime.now(UTC),
                correlation_id=current_correlation_id(),
            )
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{webhook_id}/deliveries",
    summary="List delivery attempts for a tenant's webhook",
    responses=problem_responses(401, 403, 404),
)
def list_webhook_deliveries(
    webhook_id: UUID, tenant: Tenant, caller: WebhookAdmin, store: Store
) -> Sequence[WebhookDeliveryOut]:
    if store.get(tenant, webhook_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
    return [WebhookDeliveryOut.from_record(item) for item in store.deliveries(tenant, webhook_id)]


@router.post(
    "/{webhook_id}/test",
    summary="Send an SSRF-checked test ping to a registered webhook and record the delivery",
    responses=problem_responses(401, 403, 404, 422),
)
def test_webhook(
    webhook_id: UUID,
    tenant: Tenant,
    caller: WebhookAdmin,
    store: Store,
    secret_key: SecretKey,
    wired: Wired,
) -> WebhookDeliveryOut:
    hook = store.get(tenant, webhook_id)
    if hook is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
    try:
        delivery = deliver_test_ping(store, hook, secret_key=secret_key)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    with wired.unit_of_work(tenant) as unit:
        unit.audit.write(
            AuditEntry(
                action="webhook.tested",
                tenant_id=tenant,
                subject_type="webhook",
                subject_id=str(webhook_id),
                actor=audit_actor("notification", caller),
                after={"succeeded": delivery.succeeded, "status_code": delivery.status_code},
                occurred_at=delivery.attempted_at,
                correlation_id=current_correlation_id(),
            )
        )
    return WebhookDeliveryOut.from_record(delivery)
