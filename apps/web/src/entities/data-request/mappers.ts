import type {
  DataRequest,
  DataRequestDto,
  DataRequestInDto,
  DataRequestsDto,
  NewDataRequest,
} from "./types";

export function dataRequestFromDto(dto: DataRequestDto): DataRequest {
  return {
    id: dto.id,
    kind: dto.kind,
    status: dto.status,
    source: dto.source,
    reason: dto.reason,
    requestedAt: dto.requested_at,
    deadlineAt: dto.deadline_at,
    completedAt: dto.completed_at,
    overdue: dto.overdue,
    servicesDone: [...dto.services_done],
    servicesPending: [...dto.services_pending],
    erasurePass: dto.erasure_pass ?? null,
    secondPassAt: dto.second_pass_at ?? null,
    secondPassDone: [...(dto.second_pass_done ?? [])],
  };
}

export function dataRequestsFromDto(dto: DataRequestsDto): DataRequest[] {
  return dto.items.map(dataRequestFromDto);
}

export function newDataRequestToDto(input: NewDataRequest): DataRequestInDto {
  return { kind: input.kind, reason: input.reason };
}

/** Received or in progress: still owed. */
export function isOpen(request: Pick<DataRequest, "status">): boolean {
  return request.status !== "completed";
}
