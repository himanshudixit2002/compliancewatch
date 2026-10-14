import type { Tone } from "@compliancewatch/ui";
import { isOpen } from "@/entities/data-request/mappers";
import type {
  DataRequest,
  DataRequestKind,
  DataRequestStatus,
} from "@/entities/data-request/types";
import { t, type MessageKey } from "@/shared/i18n";
import type { FieldErrors } from "@/shared/lib/action-state";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { humanise } from "@/shared/lib/humanise";
import type { DeletionNotice } from "../ui/deletion-shared";

/**
 * The data rights screen's model: the requests made under India's Digital Personal Data
 * Protection Act for a copy of the tenant's data or for its deletion, as `GET
 * /v1/identity/data-requests` lists them, and the two forms that make one. A request is due 30
 * days after it is made; a copy is assembled when it is downloaded.
 */
export const DATA_REQUEST_FIELDS = {
  kind: "kind",
  reason: "reason",
  /** The deletion dialog's typed confirmation: the tenant's name as the page shows it. */
  confirmName: "confirm_name",
} as const;

export const REASON_MAX_LENGTH = 500;

/** The fewest characters a deletion's reason has, as every reason dialog asks. */
export const DELETION_REASON_MIN_LENGTH = 10;

export const KIND_LABEL: Readonly<Record<DataRequestKind, MessageKey>> = {
  export: "dataRights.kind.export",
  deletion: "dataRights.kind.deletion",
};

export const STATUS_LABEL: Readonly<Record<DataRequestStatus, MessageKey>> = {
  received: "dataRights.status.received",
  in_progress: "dataRights.status.inProgress",
  completed: "dataRights.status.completed",
};

export const STATUS_TONE: Readonly<Record<DataRequestStatus, Tone>> = {
  received: "info",
  in_progress: "warning",
  completed: "success",
};

export { isOpen };

/** The open request of a kind, if any; a second one of the same kind is not asked for. */
export function openRequestOf(
  requests: readonly DataRequest[],
  kind: DataRequestKind,
): DataRequest | undefined {
  return requests.find((request) => request.kind === kind && isOpen(request));
}

/** The most recent request first. */
export function newestFirst(requests: readonly DataRequest[]): DataRequest[] {
  return [...requests].sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
}

/** A service's name in words: "applicability-engine" is "Applicability engine". */
export function serviceLabel(service: string): string {
  return humanise(service);
}

export interface DataRequestRow {
  id: string;
  kind: DataRequestKind;
  kindLabel: string;
  status: DataRequestStatus;
  statusLabel: string;
  statusTone: Tone;
  requested: string;
  deadline: string;
  overdue: boolean;
  /** The services still to answer, in words; empty when every one has. */
  pending: string[];
  completed: string | null;
  /** A deletion's pass, in words; null for an export or before the first pass. */
  pass: string | null;
  /** The reason as the person gave it; empty when none was. */
  reason: string;
  /** Where a copy is downloaded; null for a deletion. */
  downloadHref: string | null;
}

export function dataRequestRow(
  request: DataRequest,
  exportHref: (requestId: string) => string,
): DataRequestRow {
  return {
    id: request.id,
    kind: request.kind,
    kindLabel: t(KIND_LABEL[request.kind]),
    status: request.status,
    statusLabel: t(STATUS_LABEL[request.status]),
    statusTone: STATUS_TONE[request.status],
    requested: formatDateTime(request.requestedAt),
    deadline: formatDate(request.deadlineAt),
    overdue: request.overdue,
    pending: request.servicesPending.map(serviceLabel),
    completed: request.completedAt === null ? null : formatDateTime(request.completedAt),
    pass:
      request.kind === "deletion" && request.erasurePass !== null
        ? t("dataRights.pass", { pass: request.erasurePass })
        : null,
    reason: request.reason,
    downloadHref: request.kind === "export" ? exportHref(request.id) : null,
  };
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export type ParsedExportForm =
  { ok: true; reason: string } | { ok: false; fieldErrors: FieldErrors };

/** The export form: an optional reason of at most 500 characters. */
export function parseExportForm(formData: FormData): ParsedExportForm {
  const reason = text(formData, DATA_REQUEST_FIELDS.reason);
  if (reason.length > REASON_MAX_LENGTH) {
    return {
      ok: false,
      fieldErrors: {
        [DATA_REQUEST_FIELDS.reason]: [
          t("dataRights.error.reasonTooLong", { max: REASON_MAX_LENGTH }),
        ],
      },
    };
  }
  return { ok: true, reason };
}

export type ParsedDeletionForm =
  { ok: true; reason: string } | { ok: false; fieldErrors: FieldErrors };

/** Two names match when they read the same once trimmed, whatever their case. */
export function sameName(typed: string, expected: string): boolean {
  return typed.trim().toLocaleLowerCase() === expected.trim().toLocaleLowerCase();
}

/**
 * The deletion form: the tenant's name typed back as the page showed it, and a reason of 10 to
 * 500 characters. Checked again in the action; identity keeps the reason.
 */
export function parseDeletionForm(formData: FormData, tenantName: string): ParsedDeletionForm {
  const errors: Record<string, string[]> = {};
  if (!sameName(text(formData, DATA_REQUEST_FIELDS.confirmName), tenantName)) {
    errors[DATA_REQUEST_FIELDS.confirmName] = [t("dataRights.error.nameMismatch")];
  }
  const reason = text(formData, DATA_REQUEST_FIELDS.reason);
  if (reason.length < DELETION_REASON_MIN_LENGTH) {
    errors[DATA_REQUEST_FIELDS.reason] = [
      t("dataRights.error.reasonTooShort", { min: DELETION_REASON_MIN_LENGTH }),
    ];
  } else if (reason.length > REASON_MAX_LENGTH) {
    errors[DATA_REQUEST_FIELDS.reason] = [
      t("dataRights.error.reasonTooLong", { max: REASON_MAX_LENGTH }),
    ];
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return { ok: true, reason };
}

export type { DeletionNotice };

/** What the app shell says while a deletion is open: when it was asked and when it is due. */
export function deletionNotice(request: DataRequest): DeletionNotice {
  return {
    requestedOn: formatDate(request.requestedAt),
    deadline: formatDate(request.deadlineAt),
    overdue: request.overdue,
  };
}
