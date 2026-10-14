"use client";

import { useState } from "react";
import { Button, ErrorState } from "@compliancewatch/ui";
import { PROBLEM_TYPE_PREFIX } from "@/entities/problem/mappers";
import { t } from "@/shared/i18n";

export interface ExportDownloadProps {
  href: string;
  /** Names the request in the link's accessible name. */
  requestedOn: string;
  /** The fetch to use (tests); the browser's by default. */
  fetchImpl?: typeof fetch;
}

interface Refusal {
  title: string;
  detail?: string;
  correlationId?: string;
}

async function refusalOf(response: Response): Promise<Refusal> {
  try {
    const body = (await response.json()) as Record<string, unknown>;
    return {
      title: typeof body.title === "string" ? body.title : t("dataRights.downloadFailed"),
      ...(typeof body.detail === "string" ? { detail: body.detail } : {}),
      ...(typeof body.correlation_id === "string" ? { correlationId: body.correlation_id } : {}),
    };
  } catch {
    return { title: t("dataRights.downloadFailed"), detail: `${PROBLEM_TYPE_PREFIX}web-download` };
  }
}

function fileNameOf(response: Response, fallback: string): string {
  const header = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] ?? fallback;
}

/**
 * The copy of the tenant's data: a link to the export handler, which streams identity's bundle
 * as a file. With script, the link fetches it first so a refusal (a request that is not an
 * export, a tenant mid-erasure) is shown here, under the row, instead of as a page of JSON; a
 * bundle that arrives is saved as the handler names it. Without script the link saves the
 * handler's answer as it comes.
 */
export function ExportDownload({ href, requestedOn, fetchImpl }: ExportDownloadProps) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const download = async () => {
    setBusy(true);
    setRefusal(null);
    try {
      const response = await (fetchImpl ?? fetch)(href, { credentials: "same-origin" });
      if (!response.ok) {
        setRefusal(await refusalOf(response));
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileNameOf(response, "compliancewatch-export.json");
      anchor.rel = "noopener";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setRefusal({ title: t("dataRights.downloadFailed") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2" data-slot="export-download">
      <Button asChild variant="link" size="sm">
        <a
          href={href}
          download
          aria-busy={busy || undefined}
          onClick={(event) => {
            event.preventDefault();
            void download();
          }}
        >
          {t("dataRights.download")}
          <span className="sr-only"> {t("dataRights.downloadOf", { date: requestedOn })}</span>
        </a>
      </Button>
      {refusal === null ? null : (
        <ErrorState
          title={refusal.title}
          detail={refusal.detail}
          correlationId={refusal.correlationId}
          data-slot="export-refusal"
        />
      )}
    </div>
  );
}
