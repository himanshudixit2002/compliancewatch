"use server";

import { isProblemOf } from "@/entities/problem/mappers";
import { pipelineWrites } from "@/server/api/pipeline-write";
import { afterMutation, renderAgain } from "@/server/cache";
import { requireScreenSession } from "@/server/dal";
import { toActionState } from "@/server/result";
import { can } from "@/shared/config/permissions";
import { hrefFor, screenById } from "@/shared/config/screens";
import { t } from "@/shared/i18n";
import {
  actionFailure,
  actionSuccess,
  fieldFailure,
  type ActionState,
} from "@/shared/lib/action-state";
import { sourcesGateway } from "./gateway";
import {
  changedMeanwhile,
  changedMeanwhileText,
  changedText,
  parseNewSource,
  parseSettings,
  reasonOf,
} from "./model/source";
import { plainRefusal } from "./refusals";
import {
  ADD_SOURCE_FIELDS,
  FETCH_FIELDS,
  SETTINGS_FIELDS,
  type AddSourceResult,
  type FetchResult,
  type SettingsResult,
} from "./ui/source-shared";

/**
 * A source's writes: its settings (PATCH, only what the admin changed) and a crawl started by
 * hand. Each runs the page's gate again (the proxy is not on an action's path), refuses anyone but
 * an admin (`admin.sources.write`) before any request, checks the form's shape, and goes through
 * `server/api/pipeline-write.ts`, which sends the shared write token and names the session's user
 * as the actor; the pipeline keeps the reason in its audit entry. Its refusals are said plainly,
 * a fetch refused while crawling is off above all. On success the list and the source's page
 * render again.
 */
const LIST = screenById("admin.sources");
const PAGE = screenById("admin.source");

const SOURCE_KEY = /^[a-z][a-z0-9_]{0,62}$/;

function refresh(key: string): void {
  afterMutation({ paths: [hrefFor(LIST), hrefFor(PAGE, { key })] });
}

function adminOnly<T>(): ActionState<T> {
  return actionFailure(t("adminSources.access.adminOnly"));
}

function unknownSource<T>(): ActionState<T> {
  return actionFailure(t("adminSources.refusal.notFound"));
}

/**
 * Saves the settings the admin changed from the values the form was rendered with (its hidden
 * fields), and nothing else: a setting someone else changed since, which the admin left alone,
 * stays as they left it. When a setting the admin changed was changed meanwhile too, nothing is
 * sent: the answer names it with its value now, and the page renders again so the form shows the
 * source as it is.
 */
export async function editSource(
  key: string,
  _state: ActionState<SettingsResult>,
  formData: FormData,
): Promise<ActionState<SettingsResult>> {
  const session = await requireScreenSession(PAGE, { key });
  if (!can(session, "admin.sources.write")) return adminOnly();
  if (!SOURCE_KEY.test(key)) return unknownSource();
  const parsed = parseSettings(formData);
  if (!parsed.ok) {
    return parsed.formError === undefined
      ? fieldFailure(parsed.fieldErrors)
      : actionFailure(parsed.formError, parsed.fieldErrors);
  }
  const sources = await sourcesGateway().sources();
  if (!sources.ok) return toActionState<SettingsResult>({ ok: false, error: sources.error });
  const live = sources.value.find((source) => source.key === key);
  if (live === undefined) return unknownSource();
  const meanwhile = changedMeanwhile(parsed.changed, parsed.rendered, live);
  if (meanwhile.length > 0) {
    renderAgain();
    return actionFailure([
      ...meanwhile.map((setting) => changedMeanwhileText(setting, live)),
      t("adminSources.settings.meanwhile.nothingSaved"),
    ]);
  }
  const result = await pipelineWrites({ session }, "admin.sources.write").editSource(
    key,
    parsed.edit,
    parsed.reason,
  );
  if (!result.ok) {
    const state = plainRefusal<SettingsResult>(result.error);
    // The adapter type refused the parameters: say so under the field too.
    if (isProblemOf(result.error.problem, "pipeline-source-invalid") && state.status === "error") {
      return {
        ...state,
        fieldErrors: {
          ...state.fieldErrors,
          [SETTINGS_FIELDS.parameters]: [t("adminSources.refusal.invalidField")],
        },
      };
    }
    return state;
  }
  refresh(key);
  const message = t("adminSources.settings.saved", { changed: changedText(parsed.changed) });
  return actionSuccess({ message, changed: parsed.changed }, message);
}

/** Starts a crawl of the source now, with the reason the pipeline keeps. */
export async function fetchSource(
  key: string,
  _state: ActionState<FetchResult>,
  formData: FormData,
): Promise<ActionState<FetchResult>> {
  const session = await requireScreenSession(PAGE, { key });
  if (!can(session, "admin.sources.write")) return adminOnly();
  if (!SOURCE_KEY.test(key)) return unknownSource();
  const reason = reasonOf(formData, FETCH_FIELDS.reason);
  if (!reason.ok) return fieldFailure(reason.fieldErrors);
  const result = await pipelineWrites({ session }, "admin.sources.write").fetchSource(
    key,
    reason.reason,
  );
  if (!result.ok) return plainRefusal<FetchResult>(result.error);
  refresh(key);
  const message = t("adminSources.fetch.started", {
    run: result.value.runId,
    workflow: result.value.workflowId,
  });
  return actionSuccess({ message }, message);
}

/** Adds a new source to the pipeline registry, with the admin's reason kept in the audit log. */
export async function addSource(
  _state: ActionState<AddSourceResult>,
  formData: FormData,
): Promise<ActionState<AddSourceResult>> {
  const session = await requireScreenSession(LIST);
  if (!can(session, "admin.sources.write")) return adminOnly();
  const parsed = parseNewSource(formData);
  if (!parsed.ok) return fieldFailure(parsed.fieldErrors);
  const result = await pipelineWrites({ session }, "admin.sources.write").addSource(
    parsed.source,
    parsed.reason,
  );
  if (!result.ok) {
    const state = plainRefusal<AddSourceResult>(result.error);
    if (isProblemOf(result.error.problem, "pipeline-source-exists") && state.status === "error") {
      return {
        ...state,
        fieldErrors: {
          ...state.fieldErrors,
          [ADD_SOURCE_FIELDS.key]: [t("adminSources.add.errorExists")],
        },
      };
    }
    if (isProblemOf(result.error.problem, "pipeline-source-invalid") && state.status === "error") {
      return {
        ...state,
        fieldErrors: {
          ...state.fieldErrors,
          [ADD_SOURCE_FIELDS.parameters]: [t("adminSources.refusal.invalidField")],
        },
      };
    }
    return state;
  }
  refresh(result.value.key);
  const message = t("adminSources.add.saved", { key: result.value.key });
  return actionSuccess({ message, key: result.value.key }, message);
}
