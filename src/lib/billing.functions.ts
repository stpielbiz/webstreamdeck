import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

import { autoRenews } from "./access-level";
import { BILLING_APP, deferredStart } from "./billing-sync";
import { cancelStripeSubscription, cardReady, loadBillingSettings, sendRenewalEmail, type BillingSettings } from "./billing.server";
import { stripe, stripeConfigured, StripeError } from "./stripe.server";

/** Where Stripe may send people back to: this app's own addresses only. */
const origin = z.string().url().refine((value) => {
  const host = new URL(value).hostname;
  return host === "jolzplay.com" || host === "www.jolzplay.com" || host.endsWith(".lovable.app") || host === "localhost";
}, "Unknown address");

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || data !== true) throw new Error("Not authorised");
}

const friendly = (error: unknown, fallback: string) =>
  new Error(error instanceof StripeError && error.status === 503 ? "Card payments are not available yet." : fallback);

/** Which ways to pay are offered right now. */
export const getPaymentOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const settings = await loadBillingSettings();
    return { cardEnabled: cardReady(settings), paypalEnabled: settings.paypalEnabled, priceLabel: settings.priceLabel };
  });

/** Starts the yearly card subscription for the signed-in account and returns the Stripe payment page. */
export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ origin }).parse(input))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const settings = await loadBillingSettings();
    if (!cardReady(settings) || !settings.stripePriceId) throw new Error("Card payments are not available yet.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("account_access")
      .select("never_expires, expires_at, stripe_customer_id, stripe_subscription_id, subscription_status, cancel_at_period_end")
      .eq("user_id", context.userId).maybeSingle();
    if (error || !row) throw new Error("Could not check your account.");
    if (row.never_expires) throw new Error("Your account never expires — there is nothing to pay.");
    if (autoRenews({ subscriptionStatus: row.subscription_status, cancelAtPeriodEnd: row.cancel_at_period_end })) {
      throw new Error("Your card subscription is already active.");
    }
    try {
      // A subscription whose renewal failed is still being retried by Stripe: end it first,
      // so paying again can never lead to two charges a year.
      if (row.stripe_subscription_id && (row.subscription_status === "past_due" || row.subscription_status === "unpaid")) {
        await cancelStripeSubscription(row.stripe_subscription_id);
        await supabaseAdmin.from("account_access").update({ subscription_status: "canceled" })
          .eq("user_id", context.userId).eq("stripe_subscription_id", row.stripe_subscription_id);
      }
      let customer = row.stripe_customer_id;
      if (!customer) {
        const { data: user } = await supabaseAdmin.auth.admin.getUserById(context.userId);
        const created = await stripe<{ id: string }>("POST", "/customers", {
          email: user.user?.email,
          metadata: { user_id: context.userId, app: BILLING_APP },
        });
        customer = created.id;
        await supabaseAdmin.from("account_access").update({ stripe_customer_id: customer }).eq("user_id", context.userId);
      }
      // Time already paid for (trial, PayPal year) is kept: the first card charge happens when it runs out.
      const startsAt = deferredStart(row.expires_at, Date.now());
      const session = await stripe<{ url: string | null }>("POST", "/checkout/sessions", {
        mode: "subscription",
        customer,
        client_reference_id: context.userId,
        line_items: { 0: { price: settings.stripePriceId, quantity: 1 } },
        subscription_data: {
          metadata: { user_id: context.userId, app: BILLING_APP },
          ...(startsAt ? { trial_end: startsAt } : {}),
        },
        success_url: `${data.origin}/pay?done=1`,
        cancel_url: `${data.origin}/pay`,
      });
      if (!session.url) throw new Error("No payment page");
      return { url: session.url };
    } catch (error) {
      throw friendly(error, "We couldn't open the payment page. Please try again.");
    }
  });

/** Opens Stripe's billing page (update card, receipts, cancel) for the signed-in account. */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ origin }).parse(input))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("account_access").select("stripe_customer_id").eq("user_id", context.userId).maybeSingle();
    if (!row?.stripe_customer_id) throw new Error("There is no card subscription on this account.");
    try {
      const session = await stripe<{ url: string }>("POST", "/billing_portal/sessions", {
        customer: row.stripe_customer_id,
        return_url: `${data.origin}/pay`,
      });
      return { url: session.url };
    } catch (error) {
      throw friendly(error, "We couldn't open billing. Please try again.");
    }
  });

export type BillingAdmin = BillingSettings & { secretKeySet: boolean; webhookSecretSet: boolean; webhookUrl: string };

/** Billing settings plus connection status. Admin only. Secret values are never returned. */
export const getBillingAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BillingAdmin> => {
    await assertAdmin(context);
    return {
      ...(await loadBillingSettings()),
      secretKeySet: stripeConfigured(),
      webhookSecretSet: !!process.env["STRIPE_WEBHOOK_SECRET"],
      webhookUrl: "https://jolzplay.com/api/public/stripe-webhook",
    };
  });

/** Saves billing settings. Admin only. */
export const saveBillingSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    stripeEnabled: z.boolean(),
    paypalEnabled: z.boolean(),
    stripePriceId: z.string().trim().max(120).regex(/^price_[A-Za-z0-9]+$/, "A Stripe price ID starts with price_").nullable(),
    priceLabel: z.string().trim().min(1).max(60),
    reminderEnabled: z.boolean(),
    reminderDays: z.number().int().min(1).max(30),
    graceHours: z.number().int().min(0).max(168),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    if (data.stripeEnabled && !data.stripePriceId) throw new Error("Add the Stripe price ID before turning card payments on");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("billing_settings").update({
      stripe_enabled: data.stripeEnabled,
      paypal_enabled: data.paypalEnabled,
      stripe_price_id: data.stripePriceId,
      price_label: data.priceLabel,
      reminder_enabled: data.reminderEnabled,
      reminder_days: data.reminderDays,
      grace_hours: data.graceHours,
      updated_at: new Date().toISOString(),
    }).eq("id", true);
    if (error) throw new Error("Could not save billing settings");
    return { ok: true };
  });

/** Emails one account its renewal notice with the payment link now. Admin only. */
export const emailPaymentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    try {
      return { result: await sendRenewalEmail(data.userId, { requestId: data.requestId }) };
    } catch (error) {
      console.error("Payment link email failed", error);
      throw new Error("The email could not be sent. Please try again later.");
    }
  });
