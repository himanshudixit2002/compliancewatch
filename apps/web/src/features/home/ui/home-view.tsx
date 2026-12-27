import type { Route } from "next";
import Link from "next/link";
import { Button, PageHeader } from "@compliancewatch/ui";
import { t as defaultT, type Translator } from "@/shared/i18n";
import { ScreenStatusChip } from "@/shared/ui/screen-status-chip";
import type { HomeLinks, HomeSection } from "../model/links";

export interface HomeViewProps {
  links: HomeLinks;
  /** null for an anonymous visitor, who sees the landing; otherwise the sections to open. */
  sections: readonly HomeSection[] | null;
  /** Optional request-scoped translator; defaults to English. */
  t?: Translator;
}

const WORKFLOW_STEPS = [
  {
    step: "1",
    title: "Monitor published rule changes",
    detail:
      "Notifications and amendments are parsed into structured clauses with verified citations.",
  },
  {
    step: "2",
    title: "Match rules to each business",
    detail: "Turnover, registrations, and entity profile facts determine which changes apply.",
  },
  {
    step: "3",
    title: "Track deadlines and evidence",
    detail:
      "Teams receive reminders, assign owners, attach filing receipts, and audit every decision.",
  },
] as const;

function BuildingIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
      <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
      <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
      <path d="M10 6h4M10 10h4M10 14h4M10 18h4" />
    </svg>
  );
}

function FileCheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="m9 15 2 2 4-4" />
    </svg>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

const WORKSPACES = [
  {
    title: "Business owners",
    detail:
      "Onboard your GSTIN and PAN profile, view dated obligations, ask cited compliance questions, and manage alerts.",
    href: "/businesses",
    cta: "Open businesses",
    Icon: BuildingIcon,
  },
  {
    title: "CA firms",
    detail:
      "Oversee client businesses in one summary view, run bulk status updates, configure daily digests, and wire webhooks.",
    href: "/clients",
    cta: "Open clients",
    Icon: FileCheckIcon,
  },
  {
    title: "Regulatory team",
    detail:
      "Review extracted candidates, publish verified rule versions, inspect audit trails, and monitor evaluation gates.",
    href: "/admin",
    cta: "Open internal console",
    Icon: ShieldIcon,
  },
] as const;

function Landing({ links, t }: { links: HomeLinks; t: Translator }) {
  return (
    <div className="flex flex-col gap-12">
      <section className="grid gap-8 border-b border-line pb-10 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
            {t("common.appName")}
          </h1>
          <p className="max-w-prose text-lg font-medium text-fg">{t("common.tagline")}</p>
          <p className="max-w-prose text-base leading-relaxed text-fg-muted">{t("home.intro")}</p>
          <p className="max-w-prose text-sm text-fg-muted">{t("home.signInPrompt")}</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={links.signIn as Route}>{t("common.signIn")}</Link>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link href={links.sitemap as Route}>{t("home.sitemapLink")}</Link>
            </Button>
          </div>
        </div>
        <aside
          aria-label="How ComplianceWatch works"
          className="rounded-lg border border-line bg-surface p-6 lg:col-span-5"
        >
          <h2 className="text-sm font-semibold text-fg">How it works</h2>
          <ol className="mt-4 flex flex-col gap-4">
            {WORKFLOW_STEPS.map((item) => (
              <li key={item.step} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-raised text-xs font-semibold text-fg tabular-nums">
                  {item.step}
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm font-medium text-fg">{item.title}</p>
                  <p className="text-xs leading-relaxed text-fg-muted">{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <section aria-labelledby="home-workspaces" className="flex flex-col gap-4">
        <h2 id="home-workspaces" className="text-lg font-semibold text-fg">
          Workspaces
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {WORKSPACES.map(({ title, detail, href, cta, Icon }) => (
            <div
              key={title}
              className="flex flex-col justify-between gap-4 rounded-lg border border-line bg-surface-raised p-5"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-fg">
                  <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h3 className="text-base font-semibold">{title}</h3>
                </div>
                <p className="text-sm leading-relaxed text-fg-muted">{detail}</p>
              </div>
              <Link
                href={href as Route}
                className="w-fit text-sm font-medium text-primary hover:underline"
              >
                {cta}
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Sections({ sections, t }: { sections: readonly HomeSection[]; t: Translator }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("home.title")} description={t("home.sections")} />
      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((section) => (
          <section
            key={section.key}
            aria-labelledby={`home-${section.key}`}
            className="rounded-lg border border-line bg-surface-raised p-5"
          >
            <h2 id={`home-${section.key}`} className="mb-3 text-base font-semibold text-fg">
              {section.label}
            </h2>
            <ul className="flex flex-col gap-2">
              {section.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={item.href as Route}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {item.title}
                  </Link>
                  <ScreenStatusChip status={item.status} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The home page: a landing with workflow context, or the sections a session may open. */
export function HomeView({ links, sections, t = defaultT }: HomeViewProps) {
  return (
    <div data-slot="home" className="flex flex-col gap-10">
      {sections === null ? <Landing links={links} t={t} /> : <Sections sections={sections} t={t} />}
      <section
        aria-labelledby="home-more"
        className="flex flex-col gap-4 border-t border-line pt-8"
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h2 id="home-more" className="text-sm font-semibold text-fg">
              {t("home.more")}
            </h2>
            <ul className="flex flex-col gap-1.5 text-sm">
              {sections !== null ? (
                <li>
                  <Link href={links.sitemap as Route} className="text-primary hover:underline">
                    {t("home.sitemapLink")}
                  </Link>
                </li>
              ) : null}
              <li>
                <Link href={links.admin as Route} className="text-primary hover:underline">
                  {t("home.adminLink")}
                </Link>
              </li>
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-fg">{t("home.legalDocs")}</h3>
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
              {links.legal.map((link) => (
                <li key={link.href}>
                  <Link href={link.href as Route} className="text-primary hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
