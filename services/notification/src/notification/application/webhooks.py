"""Outbound partner/CA webhooks with SSRF-safe HTTPS URL checks, HMAC signing, and deliveries."""

import hashlib
import hmac
import http.client
import ipaddress
import json
import logging
import re
import secrets
import socket
import ssl
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from cryptography.fernet import Fernet, InvalidToken

from domain_kernel.ids import TenantId
from notification.domain.webhooks import (
    CreatedWebhook,
    WebhookDelivery,
    WebhookRecord,
    WebhookStore,
)

log = logging.getLogger(__name__)
BLOCKED_HOSTS = frozenset({"localhost", "localhost.localdomain", "metadata.google.internal"})
EVENT_TYPE_PATTERN = re.compile(r"^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$")
MAX_TEST_TIMEOUT_SECONDS = 5.0


def _assert_global_ip(raw_ip: str) -> str:
    ip = ipaddress.ip_address(raw_ip)
    if not ip.is_global:
        raise ValueError("Webhook IP address must be globally routable.")
    return str(ip)


def validate_webhook_url(url: str, *, resolve_dns: bool = False) -> str:
    url_str, _ = _resolve_webhook_target(url, resolve_dns=resolve_dns)
    return url_str


def _resolve_webhook_target(url: str, *, resolve_dns: bool = False) -> tuple[str, str | None]:
    parsed = urlparse(url.strip())
    if parsed.scheme != "https" or not parsed.hostname:
        raise ValueError("Webhook URL must use https:// with a valid hostname.")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Webhook URL must not include userinfo credentials.")
    if parsed.port not in (None, 443):
        raise ValueError("Webhook URL must use default HTTPS port 443.")
    host = parsed.hostname.lower().rstrip(".")
    if host in BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        raise ValueError("Webhook host must be a public endpoint.")
    try:
        return parsed.geturl(), _assert_global_ip(host)
    except ValueError as exc:
        if "globally routable" in str(exc):
            raise
    if resolve_dns:
        try:
            infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        except OSError as exc:
            raise ValueError("Webhook host could not be resolved.") from exc
        if not infos:
            raise ValueError("Webhook host resolved to no addresses.")
        validated = [_assert_global_ip(str(info[4][0])) for info in infos]
        return parsed.geturl(), validated[0]
    return parsed.geturl(), None


def validate_events(events: Sequence[str]) -> tuple[str, ...]:
    cleaned = sorted({ev.strip() for ev in events if ev.strip()})
    if not cleaned:
        raise ValueError("At least one webhook event type is required.")
    for ev in cleaned:
        if not EVENT_TYPE_PATTERN.match(ev):
            raise ValueError(f"Invalid webhook event type: {ev!r}")
    return tuple(cleaned)


def sign_webhook_payload(secret: str, timestamp: int, payload_bytes: bytes) -> str:
    signed = f"{timestamp}.".encode() + payload_bytes
    return hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()


def encrypt_webhook_secret(secret: str, key: str | None) -> str | None:
    if not key:
        log.warning(
            "CW_NOTIFICATION_WEBHOOK_SECRET_KEY is not set; "
            "webhook signing secret will not be stored for HMAC delivery signing"
        )
        return None
    return Fernet(key.encode("ascii")).encrypt(secret.encode("utf-8")).decode("ascii")


def decrypt_webhook_secret(ciphertext: str | None, key: str | None) -> str | None:
    if not ciphertext or not key:
        return None
    try:
        return Fernet(key.encode("ascii")).decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return None


class MemoryWebhookStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._hooks: dict[UUID, WebhookRecord] = {}
        self._deliveries: list[WebhookDelivery] = []

    def add(self, record: WebhookRecord) -> None:
        with self._lock:
            self._hooks[record.id] = record

    def list(self, tenant_id: TenantId) -> Sequence[WebhookRecord]:
        with self._lock:
            items = [h for h in self._hooks.values() if h.tenant_id == tenant_id]
        items.sort(key=lambda h: (h.created_at, h.id), reverse=True)
        return items

    def get(self, tenant_id: TenantId, webhook_id: UUID) -> WebhookRecord | None:
        with self._lock:
            found = self._hooks.get(webhook_id)
        return None if found is None or found.tenant_id != tenant_id else found

    def delete(self, tenant_id: TenantId, webhook_id: UUID) -> bool:
        with self._lock:
            found = self._hooks.get(webhook_id)
            if found is None or found.tenant_id != tenant_id:
                return False
            del self._hooks[webhook_id]
            self._deliveries = [
                d
                for d in self._deliveries
                if not (d.tenant_id == tenant_id and d.webhook_id == webhook_id)
            ]
            return True

    def add_delivery(self, delivery: WebhookDelivery) -> None:
        with self._lock:
            self._deliveries.append(delivery)

    def deliveries(self, tenant_id: TenantId, webhook_id: UUID) -> Sequence[WebhookDelivery]:
        with self._lock:
            items = [
                d
                for d in self._deliveries
                if d.tenant_id == tenant_id and d.webhook_id == webhook_id
            ]
        items.sort(key=lambda d: (d.attempted_at, d.id), reverse=True)
        return items


def register_webhook(
    store: WebhookStore,
    *,
    tenant_id: TenantId,
    url: str,
    events: Sequence[str],
    secret_key: str | None = None,
) -> CreatedWebhook:
    safe_url = validate_webhook_url(url)
    safe_events = validate_events(events)
    secret = f"whsec_{secrets.token_urlsafe(24)}"
    record = WebhookRecord(
        id=uuid4(),
        tenant_id=tenant_id,
        url=safe_url,
        events=safe_events,
        secret_prefix=secret[:12],
        secret_hash=hashlib.sha256(secret.encode("utf-8")).hexdigest(),
        created_at=datetime.now(UTC),
        secret_ciphertext=encrypt_webhook_secret(secret, secret_key),
    )
    store.add(record)
    return CreatedWebhook(record=record, signing_secret=secret)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        return None


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """Connects to an already-validated global IP while verifying TLS cert & SNI for ``host``."""

    def __init__(self, host: str, ip: str, timeout: float) -> None:
        self._ssl_context = ssl.create_default_context()
        super().__init__(host=host, port=443, timeout=timeout, context=self._ssl_context)
        self._pinned_ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._pinned_ip, self.port), self.timeout)
        self.sock = self._ssl_context.wrap_socket(sock, server_hostname=self.host)


def _deliver_payload(
    store: WebhookStore,
    hook: WebhookRecord,
    event_type: str,
    payload: dict[str, Any],
    *,
    signing_secret: str | None = None,
    opener: urllib.request.OpenerDirector | None = None,
) -> WebhookDelivery:
    """Send an SSRF-checked no-redirect JSON webhook event and record the delivery row."""
    safe_url, pinned_ip = _resolve_webhook_target(hook.url, resolve_dns=True)
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    ts = int(time.time())
    headers = {
        "Content-Type": "application/json",
        "X-ComplianceWatch-Event": event_type,
        "X-ComplianceWatch-Timestamp": str(ts),
    }
    if signing_secret:
        headers["X-ComplianceWatch-Signature"] = sign_webhook_payload(signing_secret, ts, body)
    status_code: int | None = None
    succeeded = False
    try:
        if opener is not None:
            req = urllib.request.Request(safe_url, data=body, headers=headers, method="POST")
            with opener.open(req, timeout=MAX_TEST_TIMEOUT_SECONDS) as resp:
                status_code = int(resp.status)
                succeeded = 200 <= status_code < 300
        else:
            parsed = urlparse(safe_url)
            target_path = parsed.path or "/"
            if parsed.query:
                target_path = f"{target_path}?{parsed.query}"
            host = parsed.hostname or ""
            assert pinned_ip is not None
            conn = _PinnedHTTPSConnection(host, pinned_ip, MAX_TEST_TIMEOUT_SECONDS)
            try:
                conn.request("POST", target_path, body=body, headers=headers)
                resp = conn.getresponse()
                resp.read(4096)
                status_code = int(resp.status)
                succeeded = 200 <= status_code < 300
            finally:
                conn.close()
    except urllib.error.HTTPError as exc:
        status_code = int(exc.code)
        succeeded = False
    except OSError:
        status_code = None
        succeeded = False
    delivery = WebhookDelivery(
        id=uuid4(),
        webhook_id=hook.id,
        tenant_id=hook.tenant_id,
        event_type=event_type,
        status_code=status_code,
        succeeded=succeeded,
        attempted_at=datetime.now(UTC),
    )
    store.add_delivery(delivery)
    return delivery


def deliver_test_ping(
    store: WebhookStore,
    hook: WebhookRecord,
    *,
    signing_secret: str | None = None,
    secret_key: str | None = None,
    opener: urllib.request.OpenerDirector | None = None,
) -> WebhookDelivery:
    """Send an SSRF-checked no-redirect test event and record the attempt."""
    secret = signing_secret or decrypt_webhook_secret(hook.secret_ciphertext, secret_key)
    return _deliver_payload(
        store,
        hook,
        "webhook.test",
        {
            "event": "webhook.test",
            "webhook_id": str(hook.id),
            "sent_at": datetime.now(UTC).isoformat(),
        },
        signing_secret=secret,
        opener=opener,
    )


MAX_DISPATCH_ATTEMPTS = 3
RETRY_BACKOFF_SECONDS = 0.25


def dispatch_event(
    store: WebhookStore,
    tenant_id: TenantId,
    event_type: str,
    payload: dict[str, Any],
    *,
    secret_key: str | None = None,
    opener: urllib.request.OpenerDirector | None = None,
    max_attempts: int = MAX_DISPATCH_ATTEMPTS,
    backoff_seconds: float = RETRY_BACKOFF_SECONDS,
) -> list[WebhookDelivery]:
    """Deliver an event to every webhook of ``tenant_id`` subscribed to ``event_type``.

    Retries transient network errors and 5xx responses with bounded exponential backoff.
    """
    deliveries: list[WebhookDelivery] = []
    for hook in store.list(tenant_id):
        if event_type not in hook.events:
            continue
        secret = decrypt_webhook_secret(hook.secret_ciphertext, secret_key)
        last: WebhookDelivery | None = None
        for attempt in range(max(1, max_attempts)):
            try:
                last = _deliver_payload(
                    store,
                    hook,
                    event_type,
                    {"event": event_type, **payload},
                    signing_secret=secret,
                    opener=opener,
                )
            except ValueError:
                last = WebhookDelivery(
                    id=uuid4(),
                    webhook_id=hook.id,
                    tenant_id=hook.tenant_id,
                    event_type=event_type,
                    status_code=None,
                    succeeded=False,
                    attempted_at=datetime.now(UTC),
                )
                store.add_delivery(last)
                break
            transient = last.status_code is None or last.status_code >= 500
            if last.succeeded or not transient or attempt + 1 >= max_attempts:
                break
            if backoff_seconds > 0:
                time.sleep(backoff_seconds * (2**attempt))
        if last is not None:
            deliveries.append(last)
    return deliveries
