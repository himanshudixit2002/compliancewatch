"""Request-scoped dependencies: the caller and the wiring.

The caller comes from ``py_common.auth.fastapi`` by ``CW_AUTH_MODE``. Eval runs are platform
data, so no route takes a tenant. With a token, ``Admin`` (starting a run, which spends compute
and, under the nightly profile, model budget) is a user with the admin role, and ``Operator``
(reading runs) a user with a regulatory role: analyst, reviewer or admin. Anyone else is a 403
``auth-forbidden``. Without a token (``header`` mode, or ``dual`` mode without one) every route
works as before tokens existed.
"""

from typing import Annotated

from fastapi import Depends, Request

from domain_kernel.access import (
    REGULATORY_ROLES,
    TENANT_MEMBER_ROLES,
    Principal,
    PrincipalKind,
    Role,
)
from eval_service.wiring import Wiring
from py_common.auth.errors import AuthForbiddenError, AuthTokenRequiredError
from py_common.auth.fastapi import CurrentPrincipal, authenticator_of, require_roles


def wiring(request: Request) -> Wiring:
    wired: Wiring = request.app.state.wiring
    return wired


async def admin_or_service(request: Request, principal: CurrentPrincipal) -> Principal:
    if not principal.is_authenticated:
        if authenticator_of(request).mode == "token":
            raise AuthTokenRequiredError()
        return principal
    if principal.kind is PrincipalKind.SERVICE or principal.has_role(Role.ADMIN):
        return principal
    raise AuthForbiddenError("Requires admin role or an internal service token")


Wired = Annotated[Wiring, Depends(wiring)]
Admin = Annotated[Principal, Depends(require_roles(Role.ADMIN))]
AdminOrService = Annotated[Principal, Depends(admin_or_service)]
Reviewer = Annotated[Principal, Depends(require_roles((Role.REVIEWER, Role.ADMIN)))]
Operator = Annotated[Principal, Depends(require_roles(REGULATORY_ROLES))]
AnyUser = Annotated[Principal, Depends(require_roles(TENANT_MEMBER_ROLES | REGULATORY_ROLES))]
