import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useContext, type ReactNode } from "react";

import { getAccountAccess } from "@/lib/account-access.functions";
import type { AccessLevel } from "@/lib/access-level";

export type AccountAccess = {
  expiresAt: string | null;
  neverExpires: boolean;
  transferClaimedAt: string | null;
  expired: boolean;
  /** full, live-only (48h after a failed card renewal) or expired. */
  level: AccessLevel;
  graceUntil: string | null;
  /** A card subscription that renews by itself. */
  autoRenew: boolean;
  /** Has a Stripe billing page (card, receipts, cancel). */
  hasBilling: boolean;
};

const AccountAccessContext = createContext<ReturnType<typeof useAccountAccessQuery> | null>(null);

function useAccountAccessQuery() {
  const getAccess = useServerFn(getAccountAccess);
  return useQuery({
    queryKey: ["account-access"],
    queryFn: () => getAccess(),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

export function AccountAccessProvider({ children }: { children: ReactNode }) {
  const access = useAccountAccessQuery();
  return <AccountAccessContext.Provider value={access}>{children}</AccountAccessContext.Provider>;
}

export function useAccountAccess() {
  const access = useContext(AccountAccessContext);
  if (!access) throw new Error("useAccountAccess must be used inside AccountAccessProvider");
  return access;
}

/** The account's access level; "full" until the check answers, so nothing is locked while loading. */
export function useAccessLevel(): AccessLevel {
  const data = useAccountAccess().data;
  return data?.level ?? (data?.expired ? "expired" : "full");
}
