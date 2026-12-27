import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { PageHeader } from "@compliancewatch/ui";
import { SsoExchangeForm, ssoExchangeAction } from "@/features/platform-extensions";
import { screenById } from "@/shared/config/screens";

const SCREEN = screenById("system.sign-in-sso");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default function SsoSignInPage() {
  return (
    <div data-slot="sign-in-sso" className="mx-auto flex max-w-xl flex-col gap-6 py-8">
      <PageHeader
        title={SCREEN.title}
        description="Exchange a signed OIDC identity token (RS256/ES256) from your organization's identity provider for a ComplianceWatch session."
      />
      <SsoExchangeForm action={ssoExchangeAction} />
      <p className="text-sm text-fg-muted">
        <Link href={"/sign-in" as Route} className="font-medium text-primary hover:underline">
          Back to standard sign in
        </Link>
      </p>
    </div>
  );
}
