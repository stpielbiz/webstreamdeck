import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, CalendarClock, CircleAlert, CreditCard, Hourglass, TvMinimal } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";

import guide from "@/assets/paypal-guide.png.asset.json";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PAYMENT } from "@/content/payment";
import { useAccountAccess } from "@/lib/account-access";
import { claimTransferSent } from "@/lib/account-access.functions";
import { getPaymentOptions, openBillingPortal, startCheckout } from "@/lib/billing.functions";

/** Where a phone pays for an account shown on a TV. */
const PAY_ADDRESS = "https://jolzplay.com/pay";

const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString(undefined, {
  month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
}) : null;

/** Home account card: trial/expiry status plus card and PayPal payment. On a TV, card payment is a QR code for a phone. */
export function SubscriptionBanner({ tv = false }: { tv?: boolean }) {
  const access = useAccountAccess();
  const status = access.data;
  const qc = useQueryClient();
  const claim = useServerFn(claimTransferSent);
  const optionsFn = useServerFn(getPaymentOptions);
  const checkoutFn = useServerFn(startCheckout);
  const portalFn = useServerFn(openBillingPortal);
  const [howTo, setHowTo] = useState(false);
  const [sent, setSent] = useState(false);
  const options = useQuery({
    queryKey: ["payment-options"],
    queryFn: () => optionsFn(),
    staleTime: 5 * 60_000,
    enabled: !!status && !status.neverExpires,
  });
  const mutation = useMutation({
    mutationFn: () => claim(),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["account-access"] }); setSent(true); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Both leave for Stripe's own page and come back to /pay.
  const leave = { onSuccess: (result: { url: string }) => { window.location.assign(result.url); }, onError: (e: Error) => { toast.error(e.message); } };
  const checkout = useMutation({ mutationFn: () => checkoutFn({ data: { origin: window.location.origin } }), ...leave });
  const portal = useMutation({ mutationFn: () => portalFn({ data: { origin: window.location.origin } }), ...leave });

  const price = options.data?.priceLabel ?? PAYMENT.price;
  const cardEnabled = options.data?.cardEnabled === true;
  const paypalEnabled = options.data ? options.data.paypalEnabled : true;
  const date = fmt(status?.expiresAt ?? null);
  const grace = fmt(status?.graceUntil ?? null);
  const pending = !!status?.transferClaimedAt;
  const liveOnly = status?.level === "live-only";
  const renews = status?.autoRenew === true && !liveOnly && !status?.expired;
  const Icon = status?.neverExpires ? BadgeCheck : liveOnly ? TvMinimal : renews ? CreditCard : pending ? Hourglass : status?.expired ? CircleAlert : CalendarClock;
  const title = access.isLoading ? "Checking account access…"
    : status?.neverExpires ? "Your account never expires"
    : liveOnly ? "Your renewal payment didn't go through"
    : renews ? `Your account renews automatically on ${date ?? "your renewal date"}`
    : pending ? "Payment pending review"
    : status?.expired ? "Your account has expired"
    : `Your account is active until ${date ?? "soon"}`;
  const body = status?.neverExpires ? "Your access is active with no expiry date."
    : liveOnly ? `Live channels keep working until ${grace}. Movies, shows and everything else are paused until your payment goes through — after that date nothing works.`
    : renews ? `Your card is charged ${price} on that date. Nothing else to do.`
    : pending ? `Thanks! We're checking your PayPal transfer. Your access stays open until ${date}, and we'll activate your year once it arrives.`
    : status?.expired ? "Live TV, movies, shows and playlists are paused. Pay for your year below to get back in."
    : `Keep watching after that for ${price}.`;
  const showPay = !!status && !status.neverExpires && !renews && !liveOnly;

  if (!status || status.neverExpires) return null;

  return (
    <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/10 p-4">
      <div>
        <p className="flex items-center gap-2 font-display text-base font-semibold"><Icon className="size-5 shrink-0 text-primary" />{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      </div>
      {(renews || liveOnly) && status.hasBilling && (tv ? (
        <PhoneCode label={liveOnly ? "Scan with your phone to update your card" : "Scan with your phone to change your card or cancel"} />
      ) : (
        <Button variant={liveOnly ? "default" : "outline"} disabled={portal.isPending} onClick={() => portal.mutate()}>
          <CreditCard className="size-4" /> {portal.isPending ? "Opening…" : liveOnly ? "Update card" : "Manage billing"}
        </Button>
      ))}
      {showPay && !pending && cardEnabled && (tv ? (
        <PhoneCode label={`Scan with your phone to pay ${price} by card`} />
      ) : (
        <div className="space-y-2">
          <p className="text-sm"><strong>{price}</strong> <span className="text-muted-foreground">by card. Renews each year; any time you still have is kept.</span></p>
          <Button disabled={checkout.isPending} onClick={() => checkout.mutate()}>
            <CreditCard className="size-4" /> {checkout.isPending ? "Opening…" : "Pay by card"}
          </Button>
        </div>
      ))}
      {showPay && !pending && paypalEnabled && (
        <div className="space-y-3">
          <p className="text-sm"><strong>{price}</strong> <span className="text-muted-foreground">by PayPal Friends and Family to</span> <strong>{PAYMENT.email}</strong></p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" data-tv-focus onClick={() => setHowTo(true)}>How to pay</Button>
            <Button variant={cardEnabled ? "outline" : "default"} data-tv-focus disabled={mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending ? "Saving…" : "PayPal transfer sent"}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={howTo} onOpenChange={setHowTo}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>How to pay with PayPal</DialogTitle>
            <DialogDescription>Send {PAYMENT.price} to {PAYMENT.email} using Friends and Family.</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1 pl-5 text-sm">{PAYMENT.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <img src={guide.url} alt="PayPal Friends and Family steps" className="w-full rounded-md" loading="lazy" />
          <Button data-tv-focus autoFocus onClick={() => setHowTo(false)}>Got it</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={sent} onOpenChange={setSent}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Thanks — we got your notice</DialogTitle>
            <DialogDescription>You have 48 more hours of access while we check your payment.</DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Make sure you sent {PAYMENT.price} to <strong>{PAYMENT.email}</strong>.</li>
            <li>It must be <strong>Friends and Family</strong>, not Goods and Services.</li>
            <li>Your Jolzplay login email must be in the PayPal note so we can match it.</li>
            <li>Once the funds arrive we'll activate your account for a year. Your access stays open until {date}.</li>
          </ul>
          <Button data-tv-focus autoFocus onClick={() => setSent(false)}>OK</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** QR code a phone scans to reach the payment page; a remote cannot fill in a card form. */
function PhoneCode({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="shrink-0 rounded-md bg-white p-2"><QRCodeSVG value={PAY_ADDRESS} size={112} /></div>
      <p className="text-sm">{label}<br /><span className="text-muted-foreground">or open <strong className="text-foreground">jolzplay.com/pay</strong> and sign in with your Jolzplay email.</span></p>
    </div>
  );
}
