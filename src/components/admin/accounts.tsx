import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CalendarClock, KeyRound, Mail, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteAccount, sendAccountLink, setAccountAccess, setAdminRole, type AdminUser } from "@/lib/admin.functions";
import { emailPaymentLink } from "@/lib/billing.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const day = (value: string | null) => value
  ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
  : "—";

export type AccountFilter = "all" | "pending" | "expired" | "card";

/** The one status shown beside an account in the list. */
export function accountTag(user: AdminUser): { tag: string; tone: "muted" | "good" | "warn" | "bad" } {
  if (user.neverExpires) return { tag: "Never expires", tone: "muted" };
  if (user.transferClaimedAt) return { tag: "Transfer sent", tone: "warn" };
  if (user.level === "live-only") return { tag: "Live only", tone: "warn" };
  if (user.level === "expired") return { tag: "Expired", tone: "bad" };
  if (user.autoRenew) return { tag: "Card", tone: "good" };
  return { tag: "Active", tone: "good" };
}

export function matchesFilter(user: AdminUser, filter: AccountFilter): boolean {
  if (filter === "pending") return !!user.transferClaimedAt;
  if (filter === "expired") return user.level !== "full";
  if (filter === "card") return !!user.subscriptionStatus;
  return true;
}

const SUBSCRIPTION: Record<string, string> = {
  active: "Card subscription active", trialing: "Card on file — first charge when current time ends",
  past_due: "Card renewal failed", unpaid: "Card renewal failed", canceled: "Card subscription cancelled",
};

/** Right-hand editor for one account: expiry, card status and account actions. */
export function AccountEditor({ user, tv, onChanged }: { user: AdminUser; tv: boolean; onChanged: () => void }) {
  const roleFn = useServerFn(setAdminRole);
  const removeFn = useServerFn(deleteAccount);
  const linkFn = useServerFn(sendAccountLink);
  const accessFn = useServerFn(setAccountAccess);
  const payLinkFn = useServerFn(emailPaymentLink);
  const [deleting, setDeleting] = useState(false);
  const fail = (error: Error) => { toast.error(error.message); };

  const role = useMutation({ mutationFn: () => roleFn({ data: { userId: user.id, admin: !user.isAdmin } }), onSuccess: () => { toast.success("Access updated"); onChanged(); }, onError: fail });
  const remove = useMutation({ mutationFn: () => removeFn({ data: { userId: user.id } }), onSuccess: () => { toast.success("Account removed"); onChanged(); }, onError: fail });
  const access = useMutation({
    mutationFn: (value: { neverExpires: boolean; expiresAt: string | null }) => accessFn({ data: { userId: user.id, ...value } }),
    onSuccess: () => { toast.success("Expiry updated"); onChanged(); }, onError: fail,
  });
  const link = useMutation({
    mutationFn: (email: string) => linkFn({ data: { email, origin: window.location.origin } }),
    onSuccess: (result) => {
      if (result.link) { void navigator.clipboard?.writeText(result.link); toast.success("Reset link copied to clipboard"); }
      else toast.success("Reset link created");
    },
    onError: fail,
  });
  const payLink = useMutation({
    mutationFn: () => payLinkFn({ data: { userId: user.id, requestId: crypto.randomUUID() } }),
    onSuccess: ({ result }) => {
      if (result === "sent") toast.success("Payment email sent");
      else toast.error(result === "suppressed" ? "This person unsubscribed from Jolzplay emails" : "No email was sent for this account");
    },
    onError: fail,
  });
  const status = accountTag(user);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="break-all font-display text-lg font-semibold">{user.email ?? "—"}</h3>
        <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold">{status.tag}</span>
          {user.isAdmin && <span className="rounded-full bg-accent px-2 py-0.5 font-semibold text-accent-foreground">Admin</span>}
          {!user.confirmed && <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Email not confirmed</span>}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Joined {day(user.createdAt)} · Last sign-in {day(user.lastSignInAt)} · {user.playlists} sources · {user.favorites} favourites · {user.progress} watching
        </p>
      </div>

      {(user.transferClaimedAt || user.subscriptionStatus || user.level === "live-only") && (
        <ul className="space-y-1 rounded-md bg-secondary/40 p-3 text-sm">
          {user.transferClaimedAt && <li>PayPal transfer reported {new Date(user.transferClaimedAt).toLocaleString()} — check PayPal, then set the expiry below.</li>}
          {user.subscriptionStatus && <li>{SUBSCRIPTION[user.subscriptionStatus] ?? `Card subscription: ${user.subscriptionStatus}`}{user.autoRenew ? ` · renews ${day(user.expiresAt)}` : ""}</li>}
          {user.level === "live-only" && <li>Live channels only until {user.graceUntil ? new Date(user.graceUntil).toLocaleString() : "—"}.</li>}
        </ul>
      )}

      <AccountExpiryControl key={`${user.id}-${user.expiresAt}-${user.neverExpires}`} user={user} tv={tv} pending={access.isPending} onSave={(value) => access.mutate(value)} />

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" data-tv-focus disabled={!user.email || user.neverExpires || payLink.isPending} onClick={() => payLink.mutate()}>
          <Mail className="size-4" /> {payLink.isPending ? "Sending…" : "Email payment link"}
        </Button>
        <Button variant="outline" size="sm" data-tv-focus disabled={!user.email} onClick={() => user.email && link.mutate(user.email)}>
          <KeyRound className="size-4" /> Reset link
        </Button>
        <Button variant="outline" size="sm" data-tv-focus disabled={role.isPending} onClick={() => role.mutate()}>
          {user.isAdmin ? <><ShieldOff className="size-4" /> Remove admin</> : <><ShieldCheck className="size-4" /> Make admin</>}
        </Button>
        <Button variant="outline" size="sm" data-tv-focus onClick={() => setDeleting(true)}>
          <Trash2 className="size-4 text-destructive" /> Delete
        </Button>
      </div>

      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete account?</DialogTitle>
            <DialogDescription>Permanently delete {user.email ?? "this account"} and all of its saved data.{user.subscriptionStatus ? " Its card subscription is cancelled first." : ""}</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" data-tv-focus autoFocus data-dialog-back onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="destructive" data-tv-focus onClick={() => { remove.mutate(); setDeleting(false); }}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function addTo(base: Date, unit: "day" | "month" | "year") {
  const d = new Date(base);
  if (unit === "day") d.setDate(d.getDate() + 1);
  else if (unit === "month") d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

function AccountExpiryControl({ user, tv, pending, onSave }: {
  user: AdminUser;
  tv: boolean;
  pending: boolean;
  onSave: (value: { neverExpires: boolean; expiresAt: string | null }) => void;
}) {
  const [neverExpires, setNeverExpires] = useState(user.neverExpires);
  const [date, setDate] = useState(user.expiresAt?.slice(0, 10) ?? "");
  const bump = (unit: "day" | "month" | "year") => {
    const current = date ? new Date(`${date}T12:00:00`) : null;
    const base = current && current > new Date() ? current : new Date();
    const next = addTo(base, unit);
    setNeverExpires(false);
    setDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`);
  };
  const save = () => {
    if (neverExpires) return onSave({ neverExpires: true, expiresAt: null });
    if (!date) return void toast.error("Choose an expiry date");
    onSave({ neverExpires: false, expiresAt: new Date(`${date}T23:59:59.999Z`).toISOString() });
  };
  const label = neverExpires ? "Never expires" : date ? `Expires ${new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : "No expiry date set";

  return (
    <div className="space-y-2 rounded-md bg-secondary/40 p-3">
      <p className="text-sm font-semibold">
        {label}
        {user.expired && !user.neverExpires && <span className="ml-2 text-destructive">(currently expired)</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" data-tv-focus disabled={pending} onClick={() => bump("day")}>+1 day</Button>
        <Button type="button" size="sm" variant="secondary" data-tv-focus disabled={pending} onClick={() => bump("month")}>+1 month</Button>
        <Button type="button" size="sm" variant="secondary" data-tv-focus disabled={pending} onClick={() => bump("year")}>+1 year</Button>
        <Button type="button" size="sm" variant={neverExpires ? "default" : "outline"} data-tv-focus disabled={pending} onClick={() => setNeverExpires((v) => !v)}>
          Never expires: {neverExpires ? "On" : "Off"}
        </Button>
        {!tv && <Input type="date" className="w-auto" value={date} disabled={neverExpires || pending} onChange={(event) => setDate(event.target.value)} aria-label={`Expiry date for ${user.email ?? "account"}`} />}
        <Button type="button" size="sm" data-tv-focus disabled={pending} onClick={save}><CalendarClock className="size-4" /> Save</Button>
      </div>
    </div>
  );
}
