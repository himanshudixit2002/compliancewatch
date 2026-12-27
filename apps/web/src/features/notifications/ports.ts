import type {
  DeliveryState,
  MessageTemplate,
  NotificationPage,
  NotificationRecord,
} from "@/entities/notification/types";
import type { Replayable } from "@/server/api/idempotency";
import type { Result } from "@/server/result";
import type { BusinessRef } from "./model/history";

/**
 * What the notification history needs: a business's notifications, newest first, a page at a
 * time, and one notification, both for the tenant the gateway acts for.
 */
export interface NotificationHistoryPort {
  page(
    businessId: string,
    query: { state?: DeliveryState; cursor?: string; limit: number },
  ): Promise<Result<NotificationPage>>;
  get(notificationId: string): Promise<Result<NotificationRecord>>;
}

/** And the business the history is about, to name it and to check the tenant holds it. */
export interface BusinessNamePort {
  business(businessId: string): Promise<Result<BusinessRef>>;
}

/** And the message templates, the same for every tenant. */
export interface TemplatesPort {
  templates(): Promise<Result<readonly MessageTemplate[]>>;
}

/** The headers a resend carries: the form's Idempotency-Key. */
export type WriteHeaders = Readonly<Record<string, string>>;

export interface ResendInput {
  reason: string;
  /** The address the admin means; it must be the notification's own. */
  recipient?: string;
}

/** And the resend of a notification that failed for good, with the key and the answer's replay. */
export interface ResendPort {
  resend(
    notificationId: string,
    input: ResendInput,
    headers: WriteHeaders,
  ): Promise<Result<Replayable<NotificationRecord>>>;
}
