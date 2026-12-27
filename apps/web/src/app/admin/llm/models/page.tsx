import type { Metadata } from "next";
import { ModelsView, editNote, getModels } from "@/features/llm-registry";
import {
  LlmEditControlsForm,
  resetModelRouteAction,
  resetPromptAction,
  updateModelRouteAction,
  updatePromptAction,
} from "@/features/platform-extensions";
import { requireScreenSession } from "@/server/dal";
import { breadcrumbsFor } from "@/shared/config/nav";
import { screenById } from "@/shared/config/screens";
import { ServiceError } from "@/shared/ui/service-error";

const SCREEN = screenById("admin.llm.models");

export const metadata: Metadata = { title: SCREEN.title };

export const dynamic = "force-dynamic";

export default async function ModelRoutesPage() {
  const session = await requireScreenSession(SCREEN);
  const rows = await getModels();
  if (!rows.ok) return <ServiceError heading={SCREEN.title} error={rows.error} />;
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <ModelsView
        title={SCREEN.title}
        crumbs={breadcrumbsFor("admin.llm.models")}
        rows={rows.value}
        note={editNote()}
      />
      {session.roles.includes("admin") ? (
        <LlmEditControlsForm
          promptAction={updatePromptAction}
          modelAction={updateModelRouteAction}
          resetPromptAction={resetPromptAction}
          resetModelAction={resetModelRouteAction}
        />
      ) : null}
    </div>
  );
}
