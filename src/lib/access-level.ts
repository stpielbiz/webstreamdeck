/** What an account may open: everything, live channels only (failed card renewal grace), or Home/Settings only. */
export type AccessLevel = "full" | "live-only" | "expired";

export type AccessState = {
  neverExpires: boolean;
  expiresAt: string | null;
  graceUntil: string | null;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd: boolean;
};

/** Stripe charges a renewal up to about an hour after the period ends; keep access open meanwhile. */
export const RENEWAL_BUFFER_MS = 24 * 60 * 60 * 1000;

/** A card subscription that will charge again by itself. */
export function autoRenews(state: Pick<AccessState, "subscriptionStatus" | "cancelAtPeriodEnd">): boolean {
  return (state.subscriptionStatus === "active" || state.subscriptionStatus === "trialing") && !state.cancelAtPeriodEnd;
}

export function accessLevel(state: AccessState, now: number = Date.now()): AccessLevel {
  if (state.neverExpires) return "full";
  const expires = state.expiresAt ? Date.parse(state.expiresAt) : 0;
  if (expires > now) return "full";
  if (expires > 0 && autoRenews(state) && expires + RENEWAL_BUFFER_MS > now) return "full";
  if (state.graceUntil && Date.parse(state.graceUntil) > now) return "live-only";
  return "expired";
}

const ALWAYS = ["/dashboard", "/tv", "/settings", "/pay"];
const LIVE = ["/live", "/tv/live", "/guide", "/tv/guide"];

/** Whether a screen stays open at this access level. */
export function canOpen(level: AccessLevel, pathname: string): boolean {
  if (level === "full") return true;
  if (ALWAYS.includes(pathname)) return true;
  return level === "live-only" && LIVE.includes(pathname);
}
