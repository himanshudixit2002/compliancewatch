import type { Route } from "next";
import Link from "next/link";
import { Banner } from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import type { DeletionNotice } from "../model/data-rights";

export interface DeletionBannerProps {
  notice: DeletionNotice;
  /** The data rights page, where the request is listed. */
  href: string;
}

/**
 * What the app shell shows on every page while the tenant's deletion is owed: when it was asked
 * for and when it is due, with the way to the request. The services erase the tenant meanwhile
 * and identity refuses its next sign-in.
 */
export function DeletionBanner({ notice, href }: DeletionBannerProps) {
  return (
    <Banner
      tone={notice.overdue ? "danger" : "warning"}
      title={t("dataRights.banner.title", { date: notice.requestedOn })}
      data-slot="deletion-banner"
    >
      <p>
        {notice.overdue
          ? t("dataRights.banner.overdue", { deadline: notice.deadline })
          : t("dataRights.banner.body", { deadline: notice.deadline })}{" "}
        <Link href={href as Route} className="underline underline-offset-2">
          {t("dataRights.banner.link")}
        </Link>
      </p>
    </Banner>
  );
}
