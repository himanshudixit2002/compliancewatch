import { describe, expect, it } from "vitest";
import { dataRequestDto } from "@/test/data-request-fixture";
import { dataRequestFromDto, dataRequestsFromDto, isOpen, newDataRequestToDto } from "./mappers";

describe("data request mappers", () => {
  it("maps a request field by field, with the deletion's passes", () => {
    const request = dataRequestFromDto(
      dataRequestDto({
        kind: "deletion",
        erasure_pass: 2,
        second_pass_at: "2000-01-20T00:00:00Z",
        second_pass_done: ["profile"],
      }),
    );
    expect(request.kind).toBe("deletion");
    expect(request.deadlineAt).toBe("2000-02-09T06:30:00Z");
    expect(request.servicesPending).toEqual(["notification"]);
    expect(request.erasurePass).toBe(2);
    expect(request.secondPassAt).toBe("2000-01-20T00:00:00Z");
    expect(request.secondPassDone).toEqual(["profile"]);
    const exported = dataRequestFromDto(dataRequestDto({ erasure_pass: null }));
    expect(exported.erasurePass).toBeNull();
    expect(exported.secondPassDone).toEqual([]);
  });

  it("maps a list and a new request, and knows an open one", () => {
    expect(dataRequestsFromDto({ items: [dataRequestDto()] })).toHaveLength(1);
    expect(newDataRequestToDto({ kind: "export", reason: "A copy" })).toEqual({
      kind: "export",
      reason: "A copy",
    });
    expect(isOpen({ status: "received" })).toBe(true);
    expect(isOpen({ status: "in_progress" })).toBe(true);
    expect(isOpen({ status: "completed" })).toBe(false);
  });
});
