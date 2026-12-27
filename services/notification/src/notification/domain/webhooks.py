"""Domain types and repository protocol for outbound partner/CA webhooks."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

from domain_kernel.ids import TenantId


@dataclass(frozen=True, slots=True)
class WebhookRecord:
    id: UUID
    tenant_id: TenantId
    url: str
    events: tuple[str, ...]
    secret_prefix: str
    secret_hash: str
    created_at: datetime
    secret_ciphertext: str | None = None


@dataclass(frozen=True, slots=True)
class WebhookDelivery:
    id: UUID
    webhook_id: UUID
    tenant_id: TenantId
    event_type: str
    status_code: int | None
    succeeded: bool
    attempted_at: datetime


@dataclass(frozen=True, slots=True)
class CreatedWebhook:
    record: WebhookRecord
    signing_secret: str


class WebhookStore(Protocol):
    def add(self, record: WebhookRecord) -> None: ...

    def list(self, tenant_id: TenantId) -> Sequence[WebhookRecord]: ...

    def get(self, tenant_id: TenantId, webhook_id: UUID) -> WebhookRecord | None: ...

    def delete(self, tenant_id: TenantId, webhook_id: UUID) -> bool: ...

    def add_delivery(self, delivery: WebhookDelivery) -> None: ...

    def deliveries(self, tenant_id: TenantId, webhook_id: UUID) -> Sequence[WebhookDelivery]: ...
