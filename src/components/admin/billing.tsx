import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Copy } from "lucide-react";
import { toast } from "sonner";

import { saveBillingSettings, type BillingAdmin } from "@/lib/billing.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export const BILLING_GROUPS = [
  { id: "card", title: "Card payments", note: "Yearly subscription through Stripe" },
  { id: "paypal", title: "PayPal (manual)", note: "Friends and Family, checked by hand" },
  { id: "price", title: "Price wording", note: "The price text people see" },
  { id: "emails", title: "Renewal emails", note: "Reminder before an account expires" },
  { id: "grace", title: "Failed renewals", note: "Live-only grace period" },
] as const;
export type BillingGroup = (typeof BILLING_GROUPS)[number]["id"];

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-secondary/40 p-3">
      <div className="min-w-0"><p className="text-sm font-medium">{label}</p><p className="text-xs text-muted-foreground">{hint}</p></div>
      <Switch data-tv-focus checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return <li className="flex items-start gap-2 text-sm"><Icon className={`mt-0.5 size-4 shrink-0 ${ok ? "text-primary" : "text-destructive"}`} /><span>{children}</span></li>;
}

/** Right-hand editor for one group of billing settings. Each group saves the whole settings record. */
export function BillingEditor({ group, settings }: { group: BillingGroup; settings: BillingAdmin }) {
  const queryClient = useQueryClient();
  const saveFn = useServerFn(saveBillingSettings);
  const [draft, setDraft] = useState({
    stripeEnabled: settings.stripeEnabled,
    paypalEnabled: settings.paypalEnabled,
    stripePriceId: settings.stripePriceId ?? "",
    priceLabel: settings.priceLabel,
    reminderEnabled: settings.reminderEnabled,
    reminderDays: String(settings.reminderDays),
    graceHours: String(settings.graceHours),
  });
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const save = useMutation({
    mutationFn: () => saveFn({ data: {
      stripeEnabled: draft.stripeEnabled,
      paypalEnabled: draft.paypalEnabled,
      stripePriceId: draft.stripePriceId.trim() || null,
      priceLabel: draft.priceLabel,
      reminderEnabled: draft.reminderEnabled,
      reminderDays: Number(draft.reminderDays),
      graceHours: Number(draft.graceHours),
    } }),
    onSuccess: async () => {
      toast.success("Billing settings saved");
      await queryClient.invalidateQueries({ queryKey: ["admin", "billing"] });
      await queryClient.invalidateQueries({ queryKey: ["payment-options"] });
    },
    onError: (error: Error) => { toast.error(error.message.startsWith("[") ? "Check the values and try again" : error.message); },
  });
  const title = BILLING_GROUPS.find((item) => item.id === group)?.title;
  const ready = settings.secretKeySet && settings.webhookSecretSet && !!settings.stripePriceId && settings.stripeEnabled;

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <h3 className="font-display text-lg font-semibold">{title}</h3>

      {group === "card" && <>
        <ul className="space-y-1.5 rounded-md border border-border p-3">
          <Status ok={settings.secretKeySet}>Stripe secret key {settings.secretKeySet ? "connected" : "not added yet"}</Status>
          <Status ok={settings.webhookSecretSet}>Stripe webhook secret {settings.webhookSecretSet ? "connected" : "not added yet — payments would not activate accounts"}</Status>
          <Status ok={!!settings.stripePriceId}>Yearly price {settings.stripePriceId ? "set" : "not set yet"}</Status>
          <Status ok={ready}>{ready ? "Card payments are live for your users" : "Card payments are hidden from users until everything above is ready and switched on"}</Status>
        </ul>
        <p className="text-xs text-muted-foreground">The two Stripe keys are kept in the project's private secrets and are never shown or edited on this screen.</p>
        <Toggle label="Offer card payments" hint="Shows Pay by card on Home, the payment page and in renewal emails." checked={draft.stripeEnabled} onChange={(value) => set("stripeEnabled", value)} />
        <Field label="Stripe price ID" hint="From your yearly product in Stripe. It starts with price_.">
          <Input data-tv-focus value={draft.stripePriceId} placeholder="price_…" onChange={(event) => set("stripePriceId", event.target.value)} />
        </Field>
        <Field label="Webhook address" hint="In Stripe, add this as a webhook endpoint with the events checkout.session.completed, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid and invoice.payment_failed.">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input readOnly value={settings.webhookUrl} aria-label="Webhook address" />
            <Button type="button" variant="outline" data-tv-focus onClick={() => { void navigator.clipboard?.writeText(settings.webhookUrl); toast.success("Address copied"); }}><Copy className="size-4" /> Copy</Button>
          </div>
        </Field>
      </>}

      {group === "paypal" && <>
        <Toggle label="Offer PayPal Friends and Family" hint="Shows the PayPal steps and the “PayPal transfer sent” button. You still activate these accounts by hand." checked={draft.paypalEnabled} onChange={(value) => set("paypalEnabled", value)} />
        <p className="text-sm text-muted-foreground">Accounts that report a transfer appear under Accounts with the “Transfer sent” tag.</p>
      </>}

      {group === "price" && (
        <Field label="Price shown to users" hint="Wording only — the amount charged by card comes from the Stripe price.">
          <Input data-tv-focus value={draft.priceLabel} maxLength={60} onChange={(event) => set("priceLabel", event.target.value)} />
        </Field>
      )}

      {group === "emails" && <>
        <Toggle label="Send renewal reminders" hint="One email per expiry date, checked once a day." checked={draft.reminderEnabled} onChange={(value) => set("reminderEnabled", value)} />
        <Field label="Days before expiry" hint="Card subscribers are told when their card is charged; everyone else gets a link to pay.">
          <Input data-tv-focus type="number" min={1} max={30} className="w-28" value={draft.reminderDays} onChange={(event) => set("reminderDays", event.target.value)} />
        </Field>
      </>}

      {group === "grace" && (
        <Field label="Live-only hours after a failed card renewal" hint="During this time only live channels work, on Fire TV and the website. After it, nothing works until the payment goes through.">
          <Input data-tv-focus type="number" min={0} max={168} className="w-28" value={draft.graceHours} onChange={(event) => set("graceHours", event.target.value)} />
        </Field>
      )}

      <Button type="submit" data-tv-focus disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
    </form>
  );
}
