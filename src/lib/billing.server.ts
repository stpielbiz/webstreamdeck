// Server-only billing helpers shared by server functions, the Stripe webhook and the reminder workflow.
import { autoRenews } from "./access-level";
import { BILLING_APP, reminderDue, subscriptionUpdate, type StripeSubscription } from "./billing-sync";
import { stripe, stripeConfigured, StripeError } from "./stripe.server";

export const PAY_URL = "https://jolzplay.com/pay";

export type BillingSettings = {
  stripeEnabled: boolean;
  paypalEnabled: boolean;
  stripePriceId: string | null;
  priceLabel: string;
  reminderEnabled: boolean;
  reminderDays: number;
  graceHours: number;
};

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;

export async function loadBillingSettings(): Promise<BillingSettings> {
  const db = await admin();
  const { data, error } = await db.from("billing_settings").select("*").eq("id", true).maybeSingle();
  if (error) throw new Error("Could not load billing settings");
  return {
    stripeEnabled: data?.stripe_enabled ?? false,
    paypalEnabled: data?.paypal_enabled ?? true,
    stripePriceId: data?.stripe_price_id ?? null,
    priceLabel: data?.price_label ?? "$60 USD per year",
    reminderEnabled: data?.reminder_enabled ?? true,
    reminderDays: data?.reminder_days ?? 7,
    graceHours: data?.grace_hours ?? 48,
  };
}

/** Card payments are offered only when switched on, priced and connected. */
export function cardReady(settings: BillingSettings): boolean {
  return settings.stripeEnabled && !!settings.stripePriceId && stripeConfigured();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Applies a subscription's current Stripe state to its Jolzplay account. Returns what happened, for logging. */
export async function syncSubscription(subscriptionId: string): Promise<string> {
  const sub = await stripe<StripeSubscription>("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}?expand[]=latest_invoice`);
  const userId = sub.metadata?.["user_id"];
  if (sub.metadata?.["app"] !== BILLING_APP || !userId || !UUID.test(userId)) return "skipped: not a Jolzplay subscription";
  const db = await admin();
  const { data: row, error } = await db.from("account_access")
    .select("expires_at, grace_until, stripe_subscription_id")
    .eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not read account");
  if (!row) return "skipped: account no longer exists";
  const settings = await loadBillingSettings();
  const update = subscriptionUpdate(row, sub, Date.now(), settings.graceHours);
  if (!update) return "skipped: nothing to change";
  const { error: writeError } = await db.from("account_access").update(update).eq("user_id", userId);
  if (writeError) throw new Error("Could not update account");
  return `synced: ${sub.status}`;
}

/** Accounts expiring within the reminder window that have not been reminded for that date (IDs only). */
export async function findDueReminders(): Promise<{ userId: string }[]> {
  const settings = await loadBillingSettings();
  if (!settings.reminderEnabled) return [];
  const db = await admin();
  const now = Date.now();
  const { data, error } = await db.from("account_access")
    .select("user_id, never_expires, expires_at, reminder_sent_for")
    .eq("never_expires", false)
    .gt("expires_at", new Date(now).toISOString())
    .lte("expires_at", new Date(now + settings.reminderDays * 86_400_000).toISOString())
    .order("expires_at").order("user_id").limit(200);
  if (error) throw new Error("Could not read accounts");
  return (data ?? []).filter((row) => reminderDue(row, now, settings.reminderDays)).map((row) => ({ userId: row.user_id }));
}

export type ReminderResult = "sent" | "skipped" | "suppressed" | "no-email";

/**
 * Emails one account its renewal notice. The scheduled run only sends when the account is still due
 * and records the expiry date it reminded for; `manual` (admin button) always sends.
 */
export async function sendRenewalEmail(userId: string, manual?: { requestId: string }): Promise<ReminderResult> {
  const settings = await loadBillingSettings();
  const db = await admin();
  const { data: row, error } = await db.from("account_access")
    .select("never_expires, expires_at, reminder_sent_for, subscription_status, cancel_at_period_end")
    .eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not read account");
  if (!row) return "skipped";
  if (!manual && (!settings.reminderEnabled || !reminderDue(row, Date.now(), settings.reminderDays))) return "skipped";
  const { data: user } = await db.auth.admin.getUserById(userId);
  const email = user.user?.email;
  if (!email) return "no-email";

  const { sendTemplateEmail } = await import("./email-templates/send-email");
  const result = await sendTemplateEmail("renewal-reminder", email, {
    templateData: {
      expiresAt: row.expires_at,
      priceLabel: settings.priceLabel,
      autoRenew: autoRenews({ subscriptionStatus: row.subscription_status, cancelAtPeriodEnd: row.cancel_at_period_end }),
      cardEnabled: cardReady(settings),
      paypalEnabled: settings.paypalEnabled,
      payUrl: PAY_URL,
    },
    idempotencyKey: manual
      ? `renewal-reminder-manual-${manual.requestId}`
      : `renewal-reminder-${userId}-${(row.expires_at ?? "").slice(0, 10)}`,
  });
  if (!manual && row.expires_at) {
    const { error: markError } = await db.from("account_access").update({ reminder_sent_for: row.expires_at }).eq("user_id", userId);
    if (markError) throw new Error("Could not record reminder");
  }
  return result.sent ? "sent" : "suppressed";
}

/** Ends a subscription in Stripe so it can never charge again; one that is already gone counts as done. */
export async function cancelStripeSubscription(subscriptionId: string): Promise<void> {
  try {
    await stripe("DELETE", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  } catch (error) {
    if (error instanceof StripeError && error.status === 404) return; // already gone in Stripe
    throw error;
  }
}

/** Stops future charges for an account that is being removed. */
export async function cancelSubscriptionFor(userId: string): Promise<void> {
  const db = await admin();
  const { data } = await db.from("account_access").select("stripe_subscription_id, subscription_status").eq("user_id", userId).maybeSingle();
  if (!data?.stripe_subscription_id || data.subscription_status === "canceled" || !stripeConfigured()) return;
  await cancelStripeSubscription(data.stripe_subscription_id);
}
