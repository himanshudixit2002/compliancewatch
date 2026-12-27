import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Badge,
  Banner,
  CopyButton,
  EmptyState,
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import {
  DeleteEvidenceButton,
  EvidenceForm,
  attachEvidenceAction,
  deleteEvidenceAction,
  listEvidence,
} from "@/features/platform-extensions";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { isUuid } from "@/shared/lib/identifiers";
import { Breadcrumbs } from "@/shared/ui/breadcrumbs";
import { CsvExportButton } from "@/shared/ui/csv-export-button";
import { StatCard } from "@/shared/ui/stat-card";

const SCREEN = screenById("owner.evidence");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ businessId: string; obligationId: string }>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default async function ObligationEvidencePage({ params }: Props) {
  const { businessId, obligationId } = await params;
  const session = await requireScreenSession(SCREEN, { businessId, obligationId });
  if (!isUuid(businessId) || !isUuid(obligationId)) notFound();
  const evidence = await listEvidence(session, obligationId);
  if (!evidence.ok && evidence.error.kind === "not_found") notFound();
  const totalBytes = evidence.ok
    ? evidence.value.reduce((sum, item) => sum + item.size_bytes, 0)
    : 0;
  return (
    <div data-slot="obligation-evidence" className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        title={SCREEN.title}
        description="Attach filing receipts and digest metadata to this obligation."
        breadcrumbs={
          <Breadcrumbs crumbs={breadcrumbsFor("owner.evidence", { businessId, obligationId })} />
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {evidence.ok && evidence.value.length > 0 ? (
              <CsvExportButton
                filename={`evidence-${obligationId.slice(0, 8)}.csv`}
                headers={[
                  "Filename",
                  "Content type",
                  "Bytes",
                  "SHA-256",
                  "Note",
                  "Uploaded at",
                  "Uploaded by",
                ]}
                rows={evidence.value.map((item) => [
                  item.filename,
                  item.content_type,
                  item.size_bytes,
                  item.sha256,
                  item.note ?? "",
                  item.uploaded_at,
                  item.uploaded_by ?? "",
                ])}
              />
            ) : null}
            <Link
              href={`/b/${businessId}/obligations/${obligationId}` as Route}
              className="inline-flex h-9 items-center rounded-md border border-line bg-surface-raised px-3 text-sm font-medium text-fg hover:bg-surface"
            >
              Back to obligation
            </Link>
          </div>
        }
      />
      {evidence.ok ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard label="Evidence records" value={evidence.value.length} tone="info" />
          <StatCard label="Total size recorded" value={formatBytes(totalBytes)} />
        </div>
      ) : null}
      <EvidenceForm
        action={attachEvidenceAction}
        businessId={businessId}
        obligationId={obligationId}
      />
      {!evidence.ok ? (
        <Banner tone="warning" title="Evidence list unavailable">
          {evidence.error.message}
        </Banner>
      ) : evidence.value.length === 0 ? (
        <EmptyState
          title="No evidence attached"
          body="Select a receipt or file above to attach its metadata."
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-raised">
          <Table scrollLabel="Evidence records">
            <TableCaption className="sr-only">
              {`${evidence.value.length} evidence records`}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Size</TableHead>
                <TableHead>SHA-256</TableHead>
                <TableHead>Note</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {evidence.value.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium text-fg">{item.filename}</TableCell>
                  <TableCell>
                    <Badge tone="neutral">{item.content_type}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-fg-muted">
                    {formatBytes(item.size_bytes)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <code className="font-mono text-xs text-fg-muted">
                        {`${item.sha256.slice(0, 12)}…`}
                      </code>
                      <CopyButton value={item.sha256} label="Copy SHA-256" variant="ghost" />
                    </div>
                  </TableCell>
                  <TableCell className="max-w-xs text-xs text-fg-muted">
                    {item.note || "—"}
                  </TableCell>
                  <TableCell className="tabular-nums text-xs text-fg-muted">
                    {item.uploaded_at.slice(0, 10)}
                    {item.uploaded_by ? ` (${item.uploaded_by.slice(0, 8)})` : ""}
                  </TableCell>
                  <TableCell>
                    <DeleteEvidenceButton
                      businessId={businessId}
                      obligationId={obligationId}
                      evidenceId={item.id}
                      action={deleteEvidenceAction}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
