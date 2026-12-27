"""Domain protocol and result types for enterprise OIDC/SSO verification."""

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True, slots=True)
class VerifiedSsoIdentity:
    provider: str
    subject: str
    email: str | None
    mfa: bool


class SsoTokenInvalidError(ValueError):
    """Raised when an enterprise OIDC ID token fails signature or claim verification."""


class SsoVerifier(Protocol):
    @property
    def provider(self) -> str: ...

    def verify(self, id_token: str) -> VerifiedSsoIdentity: ...
