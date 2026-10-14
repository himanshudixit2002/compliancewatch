import type { NextRequest } from "next/server";
import { dataExportResponse } from "@/server/bff/data-export";
import { gateHandler } from "@/server/bff/gate";
import { screenById } from "@/shared/config/screens";

/**
 * The copy of the tenant's data an export request assembles, streamed from identity
 * (system.data-export): the shared gate first (server/bff/gate.ts: the session and the entry's
 * roles), then the headers and the refusals of server/bff/data-export.ts. GET only; Next answers
 * 405 to any other method.
 */
export const dynamic = "force-dynamic";

const SCREEN = screenById("system.data-export");

interface Context {
  params: Promise<{ requestId: string }>;
}

export async function GET(request: NextRequest, { params }: Context): Promise<Response> {
  const gate = await gateHandler(SCREEN, request);
  if (!gate.ok) return gate.response;
  const { requestId } = await params;
  return dataExportResponse(request, requestId, gate.session);
}
