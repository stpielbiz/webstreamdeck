import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { BadgeCheck } from "lucide-react";

import { SubscriptionBanner } from "@/components/subscription-banner";
import { Button } from "@/components/ui/button";
import { useAccountAccess } from "@/lib/account-access";

export const Route = createFileRoute("/_authenticated/pay")({
  validateSearch: (search: Record<string, unknown>): { done?: 1 } => (search["done"] === 1 || search["done"] === "1" ? { done: 1 } : {}),
  component: PayPage,
  head: () => ({
    meta: [
      { title: "Renew your account · Jolzplay" },
      { name: "description", content: "Pay for or manage your yearly Jolzplay account." },
      { property: "og:title", content: "Renew your account · Jolzplay" },
      { property: "og:description", content: "Pay for or manage your yearly Jolzplay account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function PayPage() {
  const { done } = Route.useSearch();
  const access = useAccountAccess();
  const queryClient = useQueryClient();
  // Stripe confirms a payment a few seconds after sending people back: re-check a few times.
  useEffect(() => {
    if (!done) return;
    const timers = [2_000, 6_000, 15_000].map((ms) => window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["account-access"] });
    }, ms));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [done, queryClient]);

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6">
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight">Your Jolzplay account</h1>
        <p className="text-sm text-muted-foreground">Pay for your year, or manage your card and receipts.</p>
      </header>
      {done && (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-primary/40 bg-primary/10 p-4 text-sm">
          <BadgeCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <span><strong>Thank you — your card is set up.</strong> Your account updates here within a minute, and on your TV the next time Home opens.</span>
        </p>
      )}
      <SubscriptionBanner />
      {access.data?.neverExpires && <p className="text-sm text-muted-foreground">Your account never expires, so there is nothing to pay.</p>}
      <Button asChild variant="outline"><Link to="/dashboard">Back to Home</Link></Button>
    </div>
  );
}
