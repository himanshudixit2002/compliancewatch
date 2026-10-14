"use client";

import { startTransition, useActionState, useState } from "react";
import {
  Banner,
  Button,
  ErrorState,
  ReasonDialog,
  StatusChip,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { idleAction, type ActionState } from "@/shared/lib/action-state";
import { USERS_FIELDS, USERS_REASON_MIN_LENGTH, type TenantUsersResult } from "./users-shared";

export type UsersAction = (
  state: ActionState<TenantUsersResult>,
  formData: FormData,
) => Promise<ActionState<TenantUsersResult>>;

export interface UsersPanelProps {
  action: UsersAction;
  tenantId: string;
  tenantName: string;
}

/**
 * A tenant's users, read only after the admin gives a reason in the dialog: the reason goes to
 * identity as the `x-reason` header and lands in the tenant's audit trail as
 * `tenant.users_read`, which the panel says before and after. The users are the action's
 * answer and are shown once; a refusal shows in their place.
 */
export function UsersPanel({ action, tenantId, tenantName }: UsersPanelProps) {
  const [state, dispatch, pending] = useActionState(action, idleAction<TenantUsersResult>());
  const [open, setOpen] = useState(false);
  const read = (reason: string) => {
    setOpen(false);
    const data = new FormData();
    data.set(USERS_FIELDS.tenantId, tenantId);
    data.set(USERS_FIELDS.reason, reason);
    startTransition(() => dispatch(data));
  };
  const problem = state.status === "error" ? state.problem : undefined;
  const fieldErrors = state.status === "error" ? Object.values(state.fieldErrors ?? {}).flat() : [];
  const result = state.status === "ok" ? state.value : undefined;
  return (
    <section
      aria-labelledby="tenant-users"
      data-slot="tenant-users"
      className="flex flex-col gap-3"
    >
      <h2 id="tenant-users" className="text-lg font-semibold text-fg">
        {t("adminTenants.users.heading")}
      </h2>
      <p className="max-w-prose text-sm text-fg-muted">{t("adminTenants.users.intro")}</p>
      <div>
        <ReasonDialog
          open={open}
          onOpenChange={setOpen}
          trigger={
            <Button variant="secondary" loading={pending} data-slot="users-open">
              {result === undefined ? t("adminTenants.users.open") : t("adminTenants.users.again")}
            </Button>
          }
          title={t("adminTenants.users.dialogTitle", { name: tenantName })}
          description={t("adminTenants.users.dialogBody")}
          label={t("adminTenants.users.reason")}
          hint={t("adminTenants.users.reasonHint", { min: USERS_REASON_MIN_LENGTH })}
          minLength={USERS_REASON_MIN_LENGTH}
          confirmLabel={t("adminTenants.users.confirm")}
          cancelLabel={t("common.cancel")}
          pending={pending}
          onConfirm={read}
        />
      </div>
      {problem === undefined ? null : (
        <ErrorState
          title={problem.title}
          detail={problem.detail}
          correlationId={problem.correlationId || undefined}
        />
      )}
      {fieldErrors.map((message) => (
        <p key={message} role="alert" className="text-sm text-danger">
          {message}
        </p>
      ))}
      {result === undefined ? null : (
        <div className="flex flex-col gap-3" data-slot="tenant-users-read">
          <Banner
            tone="info"
            title={t("adminTenants.users.auditedTitle")}
            data-slot="users-audit-note"
          >
            {t("adminTenants.users.auditedBody", { reason: result.reason })}
          </Banner>
          {result.users.length === 0 ? (
            <p className="text-sm text-fg-muted">{t("adminTenants.users.none")}</p>
          ) : (
            <Table scrollLabel={t("adminTenants.users.region")}>
              <TableCaption className="text-left text-sm text-fg-muted">
                {t("adminTenants.users.caption", { count: result.users.length })}
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t("adminTenants.users.column.name")}</TableHead>
                  <TableHead scope="col">{t("adminTenants.users.column.roles")}</TableHead>
                  <TableHead scope="col">{t("adminTenants.users.column.status")}</TableHead>
                  <TableHead scope="col">{t("adminTenants.users.column.contact")}</TableHead>
                  <TableHead scope="col">{t("adminTenants.users.column.created")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.users.map((user) => (
                  <TableRow key={user.id} data-user={user.id}>
                    <TableCell className="font-medium text-fg">
                      {user.name === "" ? (
                        <span className="text-fg-muted">{t("adminTenants.users.unnamed")}</span>
                      ) : (
                        user.name
                      )}
                      <code className="block font-mono text-xs text-fg-muted">{user.id}</code>
                    </TableCell>
                    <TableCell className="whitespace-normal">{user.roles}</TableCell>
                    <TableCell>
                      <StatusChip status={user.status} tone={user.statusTone} label={user.status} />
                    </TableCell>
                    <TableCell className="whitespace-normal text-fg-muted">
                      {user.contact}
                    </TableCell>
                    <TableCell className="text-fg-muted">{user.created}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
    </section>
  );
}
