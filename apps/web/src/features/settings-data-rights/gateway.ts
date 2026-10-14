import "server-only";

import {
  dataRequestFromDto,
  dataRequestsFromDto,
  newDataRequestToDto,
} from "@/entities/data-request/mappers";
import type { DataRequest, NewDataRequest } from "@/entities/data-request/types";
import { call } from "@/server/api/client";
import { identityClient, type ClientContext, type IdentityClient } from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { mapBody, type Result } from "@/server/result";

/** What the data rights page needs from identity, for the session's tenant. */
export interface DataRightsPort {
  list(): Promise<Result<DataRequest[]>>;
  create(input: NewDataRequest): Promise<Result<DataRequest>>;
  /** The tenant's name, which the deletion dialog asks the person to type back. */
  tenantName(): Promise<Result<string>>;
}

/**
 * The tenant's data requests over the typed identity client with the session's bearer: the
 * routes answer a tenant admin's token (and the tenant header in header mode). Never cached: the
 * page must show the request just made, and the shell reads the open deletion on every render.
 */
export class DataRightsGateway implements DataRightsPort {
  private readonly identity: IdentityClient;

  constructor(ctx: ClientContext) {
    this.identity = identityClient(ctx);
  }

  async list(): Promise<Result<DataRequest[]>> {
    const result = await call(
      this.identity.GET("/v1/identity/data-requests", { ...uncachedRead() }),
    );
    return mapBody(result, dataRequestsFromDto);
  }

  async create(input: NewDataRequest): Promise<Result<DataRequest>> {
    const result = await call(
      this.identity.POST("/v1/identity/data-requests", { body: newDataRequestToDto(input) }),
    );
    return mapBody(result, dataRequestFromDto);
  }

  async tenantName(): Promise<Result<string>> {
    const result = await call(this.identity.GET("/v1/identity/me", { ...uncachedRead() }));
    return mapBody(result, (me) => me.tenant.name);
  }
}

export function dataRightsGateway(ctx: ClientContext): DataRightsGateway {
  return new DataRightsGateway(ctx);
}
