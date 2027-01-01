import { describe, expect, it } from "vitest";
import { accessLevel, canOpen } from "./access-level";
import { deferredStart, reminderDue, subscriptionUpdate } from "./billing-sync";
import { verifyStripeSignature } from "./stripe-signature";

const HOUR = 3_600_000;
const now = Date.parse("2027-01-01T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const state = (over = {}) => ({ neverExpires: false, expiresAt: iso(now - HOUR), graceUntil: null, subscriptionStatus: null, cancelAtPeriodEnd: false, ...over });

describe("failed card renewal", () => {
  it("gives live channels only for 48 hours, then nothing", () => {
    const update = subscriptionUpdate({ expires_at: iso(now - HOUR), grace_until: null, stripe_subscription_id: "sub_1" }, { id: "sub_1", status: "past_due", customer: "cus_1" }, now, 48);
    expect(update.grace_until).toBe(iso(now + 48 * HOUR));
    const failed = state({ graceUntil: update.grace_until, subscriptionStatus: "past_due" });
    expect(accessLevel(failed, now + 47 * HOUR)).toBe("live-only");
    expect(accessLevel(failed, now + 49 * HOUR)).toBe("expired");
  });
  it("does not restart the 48 hours when Stripe retries the payment", () => {
    const grace = iso(now + 10 * HOUR);
    const update = subscriptionUpdate({ expires_at: iso(now - HOUR), grace_until: grace, stripe_subscription_id: "sub_1" }, { id: "sub_1", status: "past_due", customer: "cus_1" }, now, 48);
    expect(update.grace_until).toBeUndefined();
  });
  it("opens live TV but not movies during the grace period, on TV and web", () => {
    for (const path of ["/live", "/tv/live", "/dashboard", "/tv", "/settings", "/pay"]) expect(canOpen("live-only", path)).toBe(true);
    for (const path of ["/movies", "/tv/movies", "/series", "/favorites", "/playlists"]) expect(canOpen("live-only", path)).toBe(false);
    expect(canOpen("expired", "/live")).toBe(false);
  });
});

describe("card year", () => {
  it("starts at the end of the time an existing user still has", () => {
    const expires = iso(now + 90 * 24 * HOUR);
    expect(deferredStart(expires, now)).toBe(Math.floor(Date.parse(expires) / 1000));
    expect(deferredStart(iso(now - HOUR), now)).toBeNull();
  });
  it("a paid period extends access and never shortens time already granted", () => {
    const end = Math.floor((now + 365 * 24 * HOUR) / 1000);
    const row = { expires_at: iso(now + HOUR), grace_until: iso(now + HOUR), stripe_subscription_id: null };
    const paid = subscriptionUpdate(row, { id: "sub_1", status: "active", customer: { id: "cus_1" }, current_period_end: end, latest_invoice: { status: "paid" } }, now, 48);
    expect(paid).toMatchObject({ expires_at: iso(end * 1000), grace_until: null, stripe_customer_id: "cus_1" });
    const longer = iso(now + 500 * 24 * HOUR);
    expect(subscriptionUpdate({ ...row, expires_at: longer }, { id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ current_period_end: end }] }, latest_invoice: { status: "paid" } }, now, 48).expires_at).toBe(longer);
  });
  it("grants no new year until the renewal charge is actually paid", () => {
    const end = Math.floor((now + 365 * 24 * HOUR) / 1000);
    const row = { expires_at: iso(now - HOUR), grace_until: null, stripe_subscription_id: "sub_1" };
    for (const latest_invoice of [{ status: "draft" }, { status: "open" }, "in_123", undefined]) {
      const update = subscriptionUpdate(row, { id: "sub_1", status: "active", customer: "cus_1", current_period_end: end, latest_invoice }, now, 48);
      expect(update.expires_at).toBeUndefined();
      expect(update.subscription_status).toBe("active");
    }
    const trial = subscriptionUpdate({ ...row, stripe_subscription_id: null }, { id: "sub_1", status: "trialing", customer: "cus_1", current_period_end: end }, now, 48);
    expect(trial.expires_at).toBe(iso(end * 1000));
  });
  it("keeps access open while Stripe collects an automatic renewal", () => {
    expect(accessLevel(state({ subscriptionStatus: "active" }), now)).toBe("full");
    expect(accessLevel(state({ subscriptionStatus: "active", cancelAtPeriodEnd: true }), now)).toBe("expired");
    expect(accessLevel(state(), now)).toBe("expired");
  });
  it("ignores an old cancelled subscription once a newer one is on the account", () => {
    expect(subscriptionUpdate({ expires_at: null, grace_until: null, stripe_subscription_id: "sub_new" }, { id: "sub_old", status: "canceled", customer: "cus_1" }, now, 48)).toBeNull();
    expect(subscriptionUpdate({ expires_at: null, grace_until: null, stripe_subscription_id: "sub_new" }, { id: "sub_old", status: "past_due", customer: "cus_1" }, now, 48)).toBeNull();
  });
});

describe("renewal reminder", () => {
  const row = (days, over = {}) => ({ never_expires: false, expires_at: iso(now + days * 24 * HOUR), reminder_sent_for: null, ...over });
  it("is due 7 days before expiry, once per expiry date", () => {
    expect(reminderDue(row(6.5), now, 7)).toBe(true);
    expect(reminderDue(row(8), now, 7)).toBe(false);
    expect(reminderDue(row(-1), now, 7)).toBe(false);
    expect(reminderDue(row(6.5, { reminder_sent_for: iso(now + 6.5 * 24 * HOUR) }), now, 7)).toBe(false);
    expect(reminderDue(row(6.5, { reminder_sent_for: iso(now - 360 * 24 * HOUR) }), now, 7)).toBe(true);
    expect(reminderDue(row(3, { never_expires: true }), now, 7)).toBe(false);
  });
});

describe("Stripe webhook signature", () => {
  const sign = async (body, secret, t) => {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`));
    return `t=${t},v1=${Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  };
  it("accepts only a fresh request signed with the webhook secret", async () => {
    const body = '{"id":"evt_1"}';
    const header = await sign(body, "whsec_test", 1000);
    expect(await verifyStripeSignature(body, header, "whsec_test", 1000)).toBe(true);
    expect(await verifyStripeSignature(body + " ", header, "whsec_test", 1000)).toBe(false);
    expect(await verifyStripeSignature(body, header, "whsec_other", 1000)).toBe(false);
    expect(await verifyStripeSignature(body, header, "whsec_test", 1000 + 301)).toBe(false);
    expect(await verifyStripeSignature(body, null, "whsec_test", 1000)).toBe(false);
  });
});
