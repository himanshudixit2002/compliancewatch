import "server-only";

import { call } from "@/server/api/client";
import { evalClient, type ClientPrincipal } from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { mapBody } from "@/server/result";

export async function getEvalsDashboard(session: ClientPrincipal) {
  const client = evalClient({ session });
  const [runs, deliveries, alarms, coverage] = await Promise.all([
    call(client.GET("/v1/eval/runs", { params: { query: { limit: 30 } }, ...uncachedRead() })).then(
      (r) => mapBody(r, (v) => v),
    ),
    call(
      client.GET("/v1/eval/deliveries", { params: { query: { limit: 20 } }, ...uncachedRead() }),
    ).then((r) => mapBody(r, (v) => v)),
    call(
      client.GET("/v1/eval/budget-alarms", { params: { query: { limit: 20 } }, ...uncachedRead() }),
    ).then((r) => mapBody(r, (v) => v)),
    call(client.GET("/v1/eval/qa-coverage", { ...uncachedRead() })).then((r) =>
      mapBody(r, (v) => v),
    ),
  ]);
  return { runs, deliveries, alarms, coverage };
}

export async function getEvalRun(session: ClientPrincipal, runId: string) {
  const res = await call(
    evalClient({ session }).GET("/v1/eval/runs/{run_id}", {
      params: { path: { run_id: runId } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function getCostsPage(session: ClientPrincipal, month?: string) {
  const client = evalClient({ session });
  const [costs, alarms] = await Promise.all([
    call(
      client.GET("/v1/eval/costs", {
        params: { query: { limit: 100, ...(month ? { month } : {}) } },
        ...uncachedRead(),
      }),
    ).then((r) => mapBody(r, (v) => v)),
    call(
      client.GET("/v1/eval/budget-alarms", {
        params: { query: { limit: 50, ...(month ? { month } : {}) } },
        ...uncachedRead(),
      }),
    ).then((r) => mapBody(r, (v) => v)),
  ]);
  return { costs, alarms };
}

export async function getQualityPage(session: ClientPrincipal) {
  const res = await call(evalClient({ session }).GET("/v1/eval/quality", { ...uncachedRead() }));
  return mapBody(res, (v) => v);
}

export async function getTriagePage(session: ClientPrincipal) {
  const client = evalClient({ session });
  const [items, coverage] = await Promise.all([
    call(
      client.GET("/v1/eval/triage", { params: { query: { limit: 50 } }, ...uncachedRead() }),
    ).then((r) => mapBody(r, (v) => v)),
    call(client.GET("/v1/eval/qa-coverage", { ...uncachedRead() })).then((r) =>
      mapBody(r, (v) => v),
    ),
  ]);
  return { items, coverage };
}

export async function compareEvalRuns(
  session: ClientPrincipal,
  baselineRunId: string,
  candidateRunId: string,
) {
  const res = await call(
    evalClient({ session }).POST("/v1/eval/comparisons", {
      body: { baseline_run_id: baselineRunId, candidate_run_id: candidateRunId },
    }),
  );
  return mapBody(res, (v) => v);
}

export async function listEvalRuns(session: ClientPrincipal) {
  const res = await call(
    evalClient({ session }).GET("/v1/eval/runs", {
      params: { query: { limit: 50 } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function listComparisons(session: ClientPrincipal) {
  const res = await call(
    evalClient({ session }).GET("/v1/eval/comparisons", {
      params: { query: { limit: 20 } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}

export async function listGoldenApprovals(session: ClientPrincipal) {
  const res = await call(
    evalClient({ session }).GET("/v1/eval/golden-sets/approvals", {
      params: { query: { limit: 30 } },
      ...uncachedRead(),
    }),
  );
  return mapBody(res, (v) => v);
}
