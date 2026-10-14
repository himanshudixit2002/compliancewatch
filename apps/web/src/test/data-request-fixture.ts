import type { DataRequestDto } from "@/entities/data-request/types";

/** Identity data request bodies for unit tests, synthetic and dated in 2000. */
export const DATA_REQUEST_ID = "00000000-0000-4000-8000-00000000dd01";

export function dataRequestDto(overrides: Partial<DataRequestDto> = {}): DataRequestDto {
  return {
    id: DATA_REQUEST_ID,
    kind: "export",
    source: "self_service",
    reason: "Example reason",
    requested_at: "2000-01-10T06:30:00Z",
    deadline_at: "2000-02-09T06:30:00Z",
    status: "received",
    overdue: false,
    services_done: ["identity", "profile"],
    services_pending: ["notification"],
    completed_at: null,
    erasure_pass: null,
    second_pass_at: null,
    second_pass_done: [],
    ...overrides,
  };
}
