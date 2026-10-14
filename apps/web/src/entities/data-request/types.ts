import type { identity } from "@compliancewatch/contracts/openapi";

/**
 * A tenant's data requests under India's Digital Personal Data Protection Act, as identity
 * keeps them: a copy of the tenant's data (an export, assembled on download from identity's own
 * records and every service that holds the tenant's data) or its deletion (erased by every
 * service in two passes, after which nobody signs in to the tenant). Each is due 30 days after
 * it was made and is overdue past that while still owed.
 */
type Schemas = identity.components["schemas"];

export type DataRequestDto = Schemas["DataRequestOut"];
export type DataRequestsDto = Schemas["DataRequestsOut"];
export type DataRequestInDto = Schemas["DataRequestIn"];
export type DataRequestKind = Schemas["DataRequestKind"];
export type DataRequestStatus = Schemas["DataRequestStatus"];
export type DataRequestSource = Schemas["DataRequestSource"];

export interface DataRequest {
  id: string;
  kind: DataRequestKind;
  status: DataRequestStatus;
  /** Made by the tenant's own admin, or by the regulatory team's admin on a support request. */
  source: DataRequestSource;
  reason: string;
  /** ISO instants. */
  requestedAt: string;
  deadlineAt: string;
  completedAt: string | null;
  /** Past its deadline and still owed. */
  overdue: boolean;
  /** The services that answered: held data for an export, or erased in a deletion's pass. */
  servicesDone: readonly string[];
  /** The services still to answer the export, or the deletion's current pass. */
  servicesPending: readonly string[];
  /** A deletion's pass (1, then 2); null for an export. */
  erasurePass: number | null;
  secondPassAt: string | null;
  secondPassDone: readonly string[];
}

export interface NewDataRequest {
  kind: DataRequestKind;
  /** At most 500 characters; identity keeps it on the request and in its audit entry. */
  reason: string;
}

/** The problem identity answers to a tenant whose deletion was already requested. */
export const TENANT_DELETING = "identity-tenant-deleting";

/** The problem the export download answers for a request that is not an export. */
export const EXPORT_NOT_READY = "identity-export-not-ready";
