/** Marks Stripe objects that belong to Jolzplay — the Stripe account is shared with other apps. */
export const BILLING_APP = "jolzplay";

export type StripeSubscription = {
  id: string;
  status: string;
  customer: string | { id: string };
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
  metadata?: Record<string, string>;
  /** Expanded by syncSubscription; a bare ID or missing value counts as not paid. */
  latest_invoice?: string | { status?: string | null } | null;
};

export type BillingRow = {
  expires_at: string | null;
  grace_until: string | null;
  stripe_subscription_id: string | null;
};

export type BillingUpdate = {
  stripe_customer_id: string;
  stripe_subscription_id: string;
  subscription_status: string;
  cancel_at_period_end: boolean;
  expires_at?: string;
  grace_until?: string | null;
  transfer_claimed_at?: null;
};

export function periodEnd(sub: StripeSubscription): number | null {
  const seconds = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return typeof seconds === "number" ? seconds * 1000 : null;
}

/**
 * What a subscription's current state changes on the account.
 * - Paid (trialing, or active with its latest invoice paid): access runs to the end of the period, never shortened.
 * - Active but the renewal invoice is not paid yet: status only — Stripe rolls the period over about an hour
 *   before it charges, and a year must never be granted for a charge that may still fail.
 * - Failed renewal (past_due/unpaid): live-only grace starts once, for `graceHours`.
 * - Ended: only the status is recorded; time already paid for stays.
 * Returns null when the event is about an older subscription or an unpaid checkout.
 */
export function subscriptionUpdate(row: BillingRow, sub: StripeSubscription, now: number, graceHours: number): BillingUpdate | null {
  const ended = sub.status === "canceled" || sub.status === "incomplete_expired";
  const unpaidCheckout = sub.status === "incomplete";
  if (unpaidCheckout) return null;
  const paying = sub.status === "active" || sub.status === "trialing";
  // Only a paying subscription may replace the one on the account; late events of a replaced one are ignored.
  if (row.stripe_subscription_id && row.stripe_subscription_id !== sub.id && !paying) return null;
  if (!row.stripe_subscription_id && ended) return null;

  const update: BillingUpdate = {
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    subscription_status: sub.status,
    cancel_at_period_end: sub.cancel_at_period_end === true || typeof sub.cancel_at === "number",
  };
  const current = row.expires_at ? Date.parse(row.expires_at) : 0;
  const invoicePaid = typeof sub.latest_invoice === "object" && sub.latest_invoice?.status === "paid";
  if (sub.status === "trialing" || (sub.status === "active" && invoicePaid)) {
    const end = periodEnd(sub);
    if (end) update.expires_at = new Date(Math.max(current, end)).toISOString();
    update.grace_until = null;
    update.transfer_claimed_at = null;
  } else if (sub.status === "past_due" || sub.status === "unpaid") {
    if (!row.grace_until) update.grace_until = new Date(Math.max(current, now) + graceHours * 3_600_000).toISOString();
  }
  return update;
}

/** Stripe needs a deferred first charge to be at least 48 hours away. */
const MIN_DEFER_MS = 49 * 3_600_000;

/** Card years start when the time already paid for runs out: returns that moment in seconds, or null to start now. */
export function deferredStart(expiresAt: string | null, now: number): number | null {
  if (!expiresAt) return null;
  const expires = Date.parse(expiresAt);
  return expires - now >= MIN_DEFER_MS ? Math.floor(expires / 1000) : null;
}

/** An account is due a reminder when it expires within `days` and none was sent for that expiry date. */
export function reminderDue(row: { never_expires: boolean; expires_at: string | null; reminder_sent_for: string | null }, now: number, days: number): boolean {
  if (row.never_expires || !row.expires_at) return false;
  const expires = Date.parse(row.expires_at);
  if (expires <= now || expires > now + days * 86_400_000) return false;
  return !row.reminder_sent_for || Date.parse(row.reminder_sent_for) !== expires;
}
