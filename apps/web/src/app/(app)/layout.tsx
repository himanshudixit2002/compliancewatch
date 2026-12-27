import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@compliancewatch/ui";
import { DeletionBanner, getOpenDeletion } from "@/features/settings-data-rights";
import { sessionForRender, verifySession } from "@/server/dal";
import { navFor, publicNav } from "@/shared/config/nav";
import { can } from "@/shared/config/permissions";
import type { NavGroupKey, NavLink } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { setLocaleAction } from "@/features/locale";
import { getLocale, getTranslator } from "@/server/locale";
import { SessionMenu } from "@/shared/ui/session-menu";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher";
import { TenantShell } from "@/shared/ui/tenant-shell";

/** The tenant groups whose links fit the header; settings pages are reached from the sitemap. */
const HEADER_GROUPS: readonly NavGroupKey[] = ["business", "clients", "account"];

// Tenant screens: the shell reads the session for its links and the account menu; each page
// runs its own gate, so the layout only decides what to show, never whether to render. For a
// tenant admin it also reads the tenant's open deletion request, so every page carries its
// notice from the moment the request is made until identity ends the session.
export default async function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await sessionForRender();
  const items: NavLink[] = [...publicNav()];
  if (session !== null) {
    const groups = navFor({ roles: session.roles, tenantKind: session.tenantKind });
    for (const group of groups) {
      if (HEADER_GROUPS.includes(group.key as NavGroupKey)) items.push(...group.items);
    }
  }
  const claims =
    session !== null && can(session, "data_rights.manage") ? await verifySession() : null;
  const deletion = claims === null ? null : await getOpenDeletion(claims);
  const [locale, t] = await Promise.all([getLocale(), getTranslator()]);
  const signIn = hrefFor(screenById("system.sign-in"));
  return (
    <TenantShell
      items={items}
      userMenu={
        <div className="flex items-center gap-2">
          <LocaleSwitcher locale={locale} action={setLocaleAction} />
          {session === null ? (
            <Button asChild variant="secondary" size="sm">
              <Link href={signIn as Route}>{t("common.signIn")}</Link>
            </Button>
          ) : (
            <SessionMenu session={session} />
          )}
        </div>
      }
    >
      {deletion === null ? null : (
        <div className="mb-6">
          <DeletionBanner
            notice={deletion}
            href={hrefFor(screenById("owner.settings.data-rights"))}
          />
        </div>
      )}
      {children}
    </TenantShell>
  );
}
