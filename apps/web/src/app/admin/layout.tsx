import type { ReactNode } from "react";
import { toSessionDto } from "@/entities/session/mappers";
import { setLocaleAction } from "@/features/locale";
import { requireAdmin, requireMfa } from "@/server/dal";
import { webEnvName } from "@/server/env";
import { getLocale } from "@/server/locale";
import { adminNavFor } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { InternalShell } from "@/shared/ui/internal-shell";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher";
import { SessionMenu } from "@/shared/ui/session-menu";

// The session and the environment label are read per request, never baked in at build time.
export const dynamic = "force-dynamic";

// The shell lists the tools the session's roles may open. requireAdmin here is the outer
// wall (a tenant role gets the 404 before any admin markup exists); every admin page and
// action calls it again, because a layout is not re-run on every navigation. The regulatory
// roles sign in with a second factor: a session without one verifies it first and comes back.
export default async function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  const home = hrefFor(screenById("admin.home"));
  await requireAdmin({ next: home });
  const session = await requireMfa({ next: home });
  const groups = adminNavFor({ roles: session.roles, tenantKind: session.tenantKind });
  const locale = await getLocale();
  return (
    <InternalShell
      groups={groups}
      environment={webEnvName()}
      userMenu={
        <div className="flex items-center gap-2">
          <LocaleSwitcher locale={locale} action={setLocaleAction} />
          <SessionMenu session={toSessionDto(session)} />
        </div>
      }
    >
      {children}
    </InternalShell>
  );
}
