import "server-only";

import { errorReviewPageFromDto } from "@/entities/error-report/mappers";
import type { ErrorReviewPage, ErrorReviewStatus } from "@/entities/error-report/types";
import { relationFromDto } from "@/entities/rulebook/mappers";
import type { RuleRelation } from "@/entities/rulebook/types";
import { call } from "@/server/api/client";
import { rulebookClient, type ClientContext, type RulebookClient } from "@/server/api/services";
import { uncachedRead } from "@/server/cache";
import { mapBody, type Result } from "@/server/result";

export interface ReviewQuery {
  status: ErrorReviewStatus;
  ruleVersionId?: string;
  cursor?: string;
  limit: number;
}

/** What the review reads: one page of the rulebook's queue, and the relations that correct a version. */
export interface ErrorReviewPort {
  page(query: ReviewQuery): Promise<Result<ErrorReviewPage>>;
  /** Every `corrects` relation pointing at the version, published or not. */
  correctingRelations(ruleVersionId: string): Promise<Result<RuleRelation[]>>;
}

/**
 * The queue over the typed rulebook client: regulatory records of no tenant, read fresh on every
 * visit (people send reports and analysts decide them outside this server). The decision goes
 * through server/api/rulebook-write.ts with the review token.
 */
export class ErrorReviewGateway implements ErrorReviewPort {
  private readonly rulebook: RulebookClient;

  constructor(ctx: Pick<ClientContext, "fetchImpl">) {
    this.rulebook = rulebookClient(ctx);
  }

  async page(query: ReviewQuery): Promise<Result<ErrorReviewPage>> {
    const result = await call(
      this.rulebook.GET("/v1/rulebook/error-reports", {
        params: {
          query: {
            status: query.status,
            limit: query.limit,
            ...(query.ruleVersionId === undefined ? {} : { rule_version_id: query.ruleVersionId }),
            ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          },
        },
        ...uncachedRead(),
      }),
    );
    return mapBody(result, errorReviewPageFromDto);
  }

  async correctingRelations(ruleVersionId: string): Promise<Result<RuleRelation[]>> {
    const result = await call(
      this.rulebook.GET("/v1/rulebook/relations", {
        params: {
          query: {
            to_rule_version_id: ruleVersionId,
            relation: "corrects",
            published_only: false,
            limit: 100,
          },
        },
        ...uncachedRead(),
      }),
    );
    return mapBody(result, (relations) => relations.map(relationFromDto));
  }
}

export function errorReviewGateway(ctx: Pick<ClientContext, "fetchImpl"> = {}): ErrorReviewGateway {
  return new ErrorReviewGateway(ctx);
}
