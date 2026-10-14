import { Button, DateField, Field, Input } from "@compliancewatch/ui";
import { t } from "@/shared/i18n";
import { AUDIT_FIELDS, SUBJECT_TYPE_SUGGESTIONS, type AuditRead } from "../model/audit";

export interface AuditFiltersProps {
  /** The trail itself, without a query. */
  action: string;
  read: AuditRead;
  /** The address without any filter; the link is left out when none is set. */
  clearHref: string | null;
}

/**
 * The route's own filters as a GET form, so a filtered page of the trail has an address: a
 * subject by type (with the audited types suggested) and id, an action, and a range of IST
 * dates. A value the route would refuse is named on its field.
 */
export function AuditFilters({ action, read, clearHref }: AuditFiltersProps) {
  const { filter, errors } = read;
  const listId = "audit-subject-types";
  return (
    <form
      method="get"
      action={action}
      aria-label={t("adminAudit.filter.label")}
      noValidate
      data-slot="audit-filters"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]"
    >
      <Field
        id="audit-subject-type"
        label={t("adminAudit.filter.subjectType")}
        description={t("adminAudit.filter.subjectTypeHelp")}
        error={errors.subjectType}
      >
        <Input
          name={AUDIT_FIELDS.subjectType}
          defaultValue={filter.subjectType}
          list={listId}
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
        />
      </Field>
      <datalist id={listId}>
        {SUBJECT_TYPE_SUGGESTIONS.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
      <Field
        id="audit-subject-id"
        label={t("adminAudit.filter.subjectId")}
        error={errors.subjectId}
      >
        <Input
          name={AUDIT_FIELDS.subjectId}
          defaultValue={filter.subjectId}
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
        />
      </Field>
      <Field
        id="audit-action"
        label={t("adminAudit.filter.action")}
        description={t("adminAudit.filter.actionHelp")}
        error={errors.action}
      >
        <Input
          name={AUDIT_FIELDS.action}
          defaultValue={filter.action}
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
        />
      </Field>
      <DateField
        id="audit-from"
        name={AUDIT_FIELDS.from}
        label={t("adminAudit.filter.from")}
        defaultValue={filter.from}
        error={errors.from}
      />
      <DateField
        id="audit-to"
        name={AUDIT_FIELDS.to}
        label={t("adminAudit.filter.to")}
        defaultValue={filter.to}
        error={errors.to}
      />
      <div className="flex items-end gap-2 lg:col-span-5">
        <Button type="submit" variant="secondary">
          {t("adminAudit.filter.apply")}
        </Button>
        {clearHref === null ? null : (
          <Button asChild variant="ghost">
            <a href={clearHref}>{t("adminAudit.clearFilters")}</a>
          </Button>
        )}
      </div>
    </form>
  );
}
