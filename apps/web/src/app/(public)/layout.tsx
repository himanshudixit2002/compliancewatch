import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@compliancewatch/ui";
import { setLocaleAction } from "@/features/locale";
import { getLocale, getTranslator } from "@/server/locale";
import { publicNav } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher";
import { TenantShell } from "@/shared/ui/tenant-shell";

/** Public pages: the shell with the visitor links and a sign-in control. */
export default async function PublicLayout({ children }: Readonly<{ children: ReactNode }>) {
  const [locale, t] = await Promise.all([getLocale(), getTranslator()]);
  const signIn = hrefFor(screenById("system.sign-in"));
  return (
    <TenantShell
      items={publicNav()}
      userMenu={
        <div className="flex items-center gap-2">
          <LocaleSwitcher locale={locale} action={setLocaleAction} />
          <Button asChild variant="secondary" size="sm">
            <Link href={signIn as Route}>{t("common.signIn")}</Link>
          </Button>
        </div>
      }
    >
      {children}
    </TenantShell>
  );
}
