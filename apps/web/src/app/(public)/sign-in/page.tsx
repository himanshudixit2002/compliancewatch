import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  DevSignInForm,
  MethodLinks,
  OTP_LENGTH,
  RESEND_AFTER_SECONDS,
  SIGN_IN_FIELDS,
  SignInForm,
  SignInUnavailable,
  readSignInMethod,
  seedState,
  sendEmailLink,
  signIn,
  signInFormOptions,
  signInNoticeKey,
  startPhoneSignIn,
  verifyPhoneCode,
} from "@/features/auth";
import type { MethodLink, SignInMethodName } from "@/features/auth";
import { providerFor } from "@/server/auth/provider";
import { verifySession } from "@/server/dal";
import { getEnv } from "@/server/env";
import { homeFor } from "@/shared/config/nav";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import { safeNext, withQuery } from "@/shared/lib/url";

const SCREEN = screenById("system.sign-in");

export const metadata: Metadata = { title: SCREEN.title };

// The session cookie and the provider configuration are read per request.
export const dynamic = "force-dynamic";

interface SearchParams {
  next?: string | string[];
  method?: string | string[];
  reason?: string | string[];
  error?: string | string[];
}

const METHOD_LABELS: Record<SignInMethodName, string> = {
  dev: "signIn.method.dev",
  phone: "signIn.method.phone",
  email: "signIn.method.email",
};

/**
 * A signed-in visitor is sent on; everyone else gets the configured provider's forms: by
 * phone (a code) or by email (a link), and in local and test with the fake adapter the
 * development sign-in (a persona) as well, which is the first on offer there.
 */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const nextPath = safeNext(typeof query.next === "string" ? query.next : undefined, "");
  const session = await verifySession();
  if (session !== null) redirect(nextPath === "" ? homeFor(session) : nextPath);
  const provider = providerFor(getEnv());
  if (!provider.ok) {
    return (
      <SignInUnavailable
        title={provider.error.message}
        detail={provider.error.problem?.detail ?? undefined}
      />
    );
  }
  const available = provider.value.methods;
  const method = readSignInMethod(query.method, available);
  const noticeKey = signInNoticeKey(query);
  const notice = noticeKey === undefined ? undefined : t(noticeKey);
  const links: MethodLink[] = available
    .filter((name) => name !== method)
    .map((name) => ({
      method: name,
      href: withQuery(hrefFor(SCREEN), { method: name, next: nextPath }),
      label: t(METHOD_LABELS[name] as "signIn.method.dev"),
    }));
  if (method === "dev") {
    const seed = await seedState();
    return (
      <div className="mx-auto grid max-w-4xl gap-8 py-4 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-5 rounded-lg border border-line bg-surface-raised p-6 lg:col-span-7">
          <DevSignInForm
            action={signIn}
            options={signInFormOptions()}
            next={nextPath === "" ? undefined : nextPath}
            seededTenantId={seed?.tenantId ?? null}
            notice={notice}
          />
          <div className="border-t border-line pt-4">
            <MethodLinks links={links} />
            <p className="mt-2 text-sm text-fg-muted">
              <Link
                href={"/sign-in/sso" as Route}
                className="font-medium text-primary hover:underline"
              >
                Sign in with enterprise SSO
              </Link>
            </p>
          </div>
        </div>
        <aside className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-6 lg:col-span-5">
          <h2 className="text-sm font-semibold text-fg">One workspace per role</h2>
          <p className="text-sm leading-relaxed text-fg-muted">
            Sign in with a business account to track dated obligations, a CA firm account to oversee
            client registrations, or an internal regulatory role to review rule changes and evals.
          </p>
          <dl className="flex flex-col gap-2 border-t border-line pt-3 text-xs text-fg-muted">
            <div className="flex justify-between gap-2">
              <dt className="font-medium text-fg">Audit trails</dt>
              <dd>Reason-checked &amp; tenant-scoped</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="font-medium text-fg">MFA</dt>
              <dd>Enforced for admin, keys &amp; webhooks</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="font-medium text-fg">Data rights</dt>
              <dd>Self-service export &amp; erasure</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-xs">
            <Link href={"/legal/privacy-notice" as Route} className="text-primary hover:underline">
              Privacy notice
            </Link>
            <Link
              href={"/legal/terms-of-service" as Route}
              className="text-primary hover:underline"
            >
              Terms of service
            </Link>
            <Link
              href={"/legal/whatsapp-consent" as Route}
              className="text-primary hover:underline"
            >
              WhatsApp consent
            </Link>
          </div>
        </aside>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-4xl gap-8 py-4 lg:grid-cols-12 lg:items-start">
      <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface-raised p-6 lg:col-span-7">
        <SignInForm
          method={method}
          startPhone={startPhoneSignIn}
          verifyCode={verifyPhoneCode}
          sendEmail={sendEmailLink}
          fields={SIGN_IN_FIELDS}
          next={nextPath === "" ? undefined : nextPath}
          notice={notice}
          otherMethods={links}
          devNotice={provider.value.name === "fake"}
          resendAfterSeconds={RESEND_AFTER_SECONDS}
          codeLength={OTP_LENGTH}
        />
        <p className="border-t border-line pt-3 text-sm text-fg-muted">
          <Link href={"/sign-in/sso" as Route} className="font-medium text-primary hover:underline">
            Sign in with enterprise SSO
          </Link>
        </p>
      </div>
      <aside className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-6 text-sm text-fg-muted lg:col-span-5">
        <h2 className="font-semibold text-fg">Passwordless by default</h2>
        <p className="leading-relaxed">
          We send a one-time verification code to your phone or a single-use sign-in link to your
          email address.
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-xs">
          <Link href={"/legal/privacy-notice" as Route} className="text-primary hover:underline">
            Privacy notice
          </Link>
          <Link href={"/legal/terms-of-service" as Route} className="text-primary hover:underline">
            Terms of service
          </Link>
        </div>
      </aside>
    </div>
  );
}
