import type { Route } from "next";
import Link from "next/link";
import { Button, EmptyState } from "@compliancewatch/ui";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";

export default function AppNotFound() {
  return (
    <EmptyState
      data-slot="not-found"
      heading="h1"
      title={t("notFound.title")}
      body={t("notFound.body")}
      action={
        <Button asChild>
          <Link href={hrefFor(screenById("owner.businesses")) as Route}>{t("notFound.home")}</Link>
        </Button>
      }
    />
  );
}
