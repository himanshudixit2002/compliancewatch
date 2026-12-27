"""OIDC/SSO ID token verifier backed by a remote JWKS endpoint (PyJWT + RS256/ES256)."""

from typing import Final

import jwt

from identity.domain.sso import SsoTokenInvalidError, VerifiedSsoIdentity

ALLOWED_SSO_ALGORITHMS: Final = ("RS256", "ES256")
JWKS_TIMEOUT_SECONDS: Final = 5.0


class OidcSsoVerifier:
    """Verifies signed OIDC ID tokens against a configured issuer, audience, and JWKS URL."""

    def __init__(
        self,
        *,
        provider: str,
        issuer: str,
        audience: str,
        jwks_url: str,
    ) -> None:
        self._provider = provider
        self._issuer = issuer
        self._audience = audience
        self._jwks_client = jwt.PyJWKClient(
            jwks_url,
            cache_keys=True,
            timeout=JWKS_TIMEOUT_SECONDS,
        )

    @property
    def provider(self) -> str:
        return self._provider

    def verify(self, id_token: str) -> VerifiedSsoIdentity:
        try:
            signing_key = self._jwks_client.get_signing_key_from_jwt(id_token)
            claims = jwt.decode(
                id_token,
                signing_key.key,
                algorithms=list(ALLOWED_SSO_ALGORITHMS),
                issuer=self._issuer,
                audience=self._audience,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            )
        except jwt.PyJWTError as exc:
            raise SsoTokenInvalidError(f"Invalid SSO ID token: {exc}") from exc
        sub = claims.get("sub")
        if not isinstance(sub, str) or not sub.strip():
            raise SsoTokenInvalidError("SSO ID token is missing a valid sub claim")
        email = claims.get("email")
        amr = claims.get("amr")
        mfa = isinstance(amr, list) and any(
            item in ("mfa", "otp", "hwk", "swk", "fido") for item in amr
        )
        return VerifiedSsoIdentity(
            provider=self._provider,
            subject=sub.strip(),
            email=email if isinstance(email, str) else None,
            mfa=mfa,
        )
