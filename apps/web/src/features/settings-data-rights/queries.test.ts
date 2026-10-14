import { describe, expect, it } from "vitest";
import { dataRequestFromDto } from "@/entities/data-request/mappers";
import { err, ok, webError } from "@/server/result";
import { dataRequestDto } from "@/test/data-request-fixture";
import type { DataRightsPort } from "./gateway";
import { getDataRights, getOpenDeletion } from "./queries";

const SESSION = {
  userId: "00000000-0000-4000-8000-0000000000ab",
  tenantId: "00000000-0000-4000-8000-0000000000aa",
  tenantKind: "business" as const,
  roles: ["owner" as const],
};

const exportHref = (id: string) => `/api-bff/data-requests/${id}/export`;

function port(overrides: Partial<DataRightsPort> = {}): DataRightsPort {
  return {
    list: async () => ok([dataRequestFromDto(dataRequestDto())]),
    create: async () => ok(dataRequestFromDto(dataRequestDto())),
    tenantName: async () => ok("Example business"),
    ...overrides,
  };
}

describe("getDataRights", () => {
  it("lists the requests, finds the open ones and names what the deletion dialog asks for", async () => {
    const view = await getDataRights({ ...SESSION }, exportHref, { port: port() });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.rows).toHaveLength(1);
    expect(view.value.openExport?.id).toBe(dataRequestDto().id);
    expect(view.value.openDeletion).toBeNull();
    expect(view.value.confirmation).toEqual({ kind: "name", value: "Example business" });
  });

  it("falls back to the tenant id when identity cannot say the name, and shows an open deletion", async () => {
    const deletion = dataRequestFromDto(
      dataRequestDto({ kind: "deletion", status: "in_progress" }),
    );
    const view = await getDataRights({ ...SESSION }, exportHref, {
      port: port({
        list: async () => ok([deletion]),
        tenantName: async () => err(webError("unauthenticated", "test", "no /me")),
      }),
    });
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.confirmation).toEqual({ kind: "id", value: SESSION.tenantId });
    expect(view.value.openDeletion?.deadline).toBe("9 Feb 2000");
    expect(view.value.openExport).toBeNull();
  });

  it("passes a failed list on, and the shell's notice swallows it", async () => {
    const failing = port({ list: async () => err(webError("unavailable", "test", "down")) });
    expect((await getDataRights({ ...SESSION }, exportHref, { port: failing })).ok).toBe(false);
    expect(await getOpenDeletion({ ...SESSION }, { port: failing })).toBeNull();
    const open = port({
      list: async () => ok([dataRequestFromDto(dataRequestDto({ kind: "deletion" }))]),
    });
    expect(await getOpenDeletion({ ...SESSION }, { port: open })).toEqual({
      requestedOn: "10 Jan 2000",
      deadline: "9 Feb 2000",
      overdue: false,
    });
  });
});
