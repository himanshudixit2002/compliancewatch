import type {
  ErrorDecision,
  ErrorDecisionInDto,
  ErrorReport,
  ErrorReportDto,
  ErrorReportInDto,
  ErrorReportPage,
  ErrorReportPageDto,
  ErrorReview,
  ErrorReviewDto,
  ErrorReviewGroup,
  ErrorReviewGroupDto,
  ErrorReviewPage,
  ErrorReviewPageDto,
  NewErrorReport,
} from "./types";

export function errorReportFromDto(dto: ErrorReportDto): ErrorReport {
  return {
    id: dto.report_id,
    obligationId: dto.obligation_id,
    businessId: dto.business_id,
    ruleVersionId: dto.rule_version_id,
    category: dto.category,
    description: dto.description,
    status: dto.status,
    submittedBy: dto.submitted_by,
    submittedAt: dto.submitted_at,
    decidedAt: dto.decided_at,
    notes: dto.notes,
    correctingRuleVersionId: dto.correcting_rule_version_id,
  };
}

export function errorReportPageFromDto(dto: ErrorReportPageDto): ErrorReportPage {
  return { items: dto.items.map(errorReportFromDto), nextCursor: dto.next_cursor };
}

export function newErrorReportToDto(input: NewErrorReport): ErrorReportInDto {
  return { category: input.category, description: input.description };
}

export function errorReviewFromDto(dto: ErrorReviewDto): ErrorReview {
  return {
    id: dto.report_id,
    tenantId: dto.tenant_id,
    obligationId: dto.obligation_id,
    ruleVersionId: dto.rule_version_id,
    category: dto.category,
    description: dto.description,
    receivedAt: dto.received_at,
    status: dto.status,
    decidedBy: dto.decided_by,
    decidedAt: dto.decided_at,
    notes: dto.notes,
    correctingRuleVersionId: dto.correcting_rule_version_id,
  };
}

export function errorReviewGroupFromDto(dto: ErrorReviewGroupDto): ErrorReviewGroup {
  return {
    ruleVersionId: dto.rule_version_id,
    ruleKey: dto.rule_key,
    version: dto.version,
    title: dto.title,
    open: dto.open,
    oldestReceivedAt: dto.oldest_received_at,
  };
}

export function errorReviewPageFromDto(dto: ErrorReviewPageDto): ErrorReviewPage {
  return {
    items: dto.items.map(errorReviewFromDto),
    nextCursor: dto.next_cursor,
    groups: dto.groups.map(errorReviewGroupFromDto),
  };
}

/** The decision body, with the analyst the session names (the rulebook's token overrides it). */
export function errorDecisionToDto(decision: ErrorDecision, actorId: string): ErrorDecisionInDto {
  return {
    actor_id: actorId,
    decision: decision.outcome,
    notes: decision.notes,
    correcting_rule_version_id: decision.correctingRuleVersionId,
  };
}
