import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import type { AccountAccess } from "@/lib/account-access";
import { accessLevel, autoRenews } from "@/lib/access-level";

export const getAccountAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AccountAccess> => {
    const { data, error } = await context.supabase
      .from("account_access")
      .select("expires_at, never_expires, transfer_claimed_at, grace_until, subscription_status, cancel_at_period_end, stripe_customer_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Could not check account access");

    const state = {
      expiresAt: data?.expires_at ?? null,
      neverExpires: data?.never_expires ?? false,
      graceUntil: data?.grace_until ?? null,
      subscriptionStatus: data?.subscription_status ?? null,
      cancelAtPeriodEnd: data?.cancel_at_period_end ?? false,
    };
    const level = accessLevel(state);
    return {
      expiresAt: state.expiresAt,
      neverExpires: state.neverExpires,
      transferClaimedAt: data?.transfer_claimed_at ?? null,
      expired: level === "expired",
      level,
      graceUntil: state.graceUntil,
      autoRenew: autoRenews(state),
      hasBilling: !!data?.stripe_customer_id,
    };
  });

/** User reports a PayPal transfer: one-time 48h extension, checked server-side. */
export const claimTransferSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_transfer_sent");
    if (error) throw new Error("This account has already reported a transfer.");
    return { expiresAt: data as string };
  });
