import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, CreditCard, LayoutDashboard, RefreshCw, ScrollText, Users } from "lucide-react";
import { z } from "zod";

import { AccountEditor, accountTag, matchesFilter, type AccountFilter } from "@/components/admin/accounts";
import { BILLING_GROUPS, BillingEditor, type BillingGroup } from "@/components/admin/billing";
import { EmptyEditor, ListRow, Panel } from "@/components/admin/panel";
import { adminStats, listAccounts } from "@/lib/admin.functions";
import { getBillingAdmin } from "@/lib/billing.functions";
import { useIsAdmin } from "@/lib/use-admin";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { setDebugEnabled, useDebugLog } from "@/lib/debug-log";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: z.object({ mode: z.literal("tv").optional() }),
  component: AdminPage,
  head: () => ({
    meta: [
      { title: "Admin · Jolzplay" },
      { name: "description", content: "Manage Jolzplay accounts, payments and stream logs." },
      { property: "og:title", content: "Admin · Jolzplay" },
      { property: "og:description", content: "Manage Jolzplay accounts, payments and stream logs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "accounts", label: "Accounts", icon: Users },
  { id: "billing", label: "Payments & Billing", icon: CreditCard },
  { id: "logs", label: "Stream logs", icon: ScrollText },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

const FILTERS: { id: AccountFilter; label: string }[] = [
  { id: "all", label: "All" }, { id: "pending", label: "Transfer sent" }, { id: "expired", label: "Not active" }, { id: "card", label: "Card" },
];

type LogEntry = { at: string; scope: string; message: string; detail?: string };

function AdminPage() {
  const { mode } = Route.useSearch();
  const { isAdmin, loading } = useIsAdmin();
  const queryClient = useQueryClient();
  const debug = useDebugLog();
  const [section, setSection] = useState<Section>("accounts");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [userId, setUserId] = useState<string | null>(null);
  const [group, setGroup] = useState<BillingGroup>("card");
  const [logId, setLogId] = useState<string | null>(null);

  const accountsFn = useServerFn(listAccounts);
  const statsFn = useServerFn(adminStats);
  const billingFn = useServerFn(getBillingAdmin);
  const accounts = useQuery({ queryKey: ["admin", "accounts"], queryFn: () => accountsFn(), enabled: isAdmin });
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: () => statsFn(), enabled: isAdmin });
  const billing = useQuery({ queryKey: ["admin", "billing"], queryFn: () => billingFn(), enabled: isAdmin });
  const logs = useQuery({
    queryKey: ["admin", "stream-logs"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("stream_logs").select("id, code, device, entries, created_at").order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });

  if (loading) {
    return <div className="space-y-3 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-40 w-full" /></div>;
  }
  if (!isAdmin) {
    return (
      <div className="grid min-h-[60vh] place-items-center p-6 text-center">
        <div>
          <h1 className="font-display text-2xl font-bold">Not available</h1>
          <p className="mt-2 text-sm text-muted-foreground">This area is restricted to the account owner.</p>
        </div>
      </div>
    );
  }

  const all = accounts.data ?? [];
  const term = search.trim().toLowerCase();
  const rows = all.filter((user) => matchesFilter(user, filter) && (user.email ?? "").toLowerCase().includes(term));
  const selected = all.find((user) => user.id === userId) ?? null;
  const log = (logs.data ?? []).find((item) => item.id === logId) ?? null;
  const count = (test: AccountFilter) => all.filter((user) => matchesFilter(user, test)).length;
  const glance: { label: string; value: number; filter: AccountFilter }[] = [
    { label: "All accounts", value: all.length, filter: "all" },
    { label: "PayPal transfers to check", value: count("pending"), filter: "pending" },
    { label: "Expired or live-only", value: count("expired"), filter: "expired" },
    { label: "Card subscriptions", value: count("card"), filter: "card" },
  ];
  const listTitle = section === "overview" ? "Accounts at a glance" : section === "accounts" ? `Accounts (${rows.length})` : section === "billing" ? "Settings" : `Saved logs (${logs.data?.length ?? 0})`;

  return (
    <div className="flex flex-col gap-3 p-4 md:p-6 lg:h-screen">
      {mode === "tv" && <div><Button asChild variant="ghost" data-tv-focus data-layer-back><Link to="/tv"><ArrowLeft className="size-4" /> Back to TV Home</Link></Button></div>}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Admin</h1>
          <p className="text-sm text-muted-foreground">Accounts, payments and stream logs.</p>
        </div>
        <Button variant="secondary" size="sm" data-tv-focus onClick={refresh}><RefreshCw className="size-4" /> Refresh</Button>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[13rem_minmax(16rem,22rem)_minmax(0,1fr)]">
        <Panel title="Sections">
          <nav className="flex flex-col gap-1">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" data-tv-focus aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}
                className={cn("flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition", section === id ? "bg-primary text-primary-foreground" : "hover:bg-secondary/60")}>
                <Icon className="size-4 shrink-0" /> {label}
              </button>
            ))}
          </nav>
        </Panel>

        <Panel title={listTitle}>
          {section === "overview" && glance.map((item) => (
            <ListRow key={item.label} active={false} title={item.label} tag={accounts.isLoading ? "…" : String(item.value)}
              onSelect={() => { setFilter(item.filter); setSearch(""); setSection("accounts"); }} />
          ))}

          {section === "accounts" && <>
            <SearchField value={search} onValueChange={setSearch} placeholder="Search by email" data-tv-focus data-app-search="true" />
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((item) => (
                <Button key={item.id} type="button" size="sm" data-tv-focus variant={filter === item.id ? "default" : "outline"} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</Button>
              ))}
            </div>
            {accounts.isLoading ? <Skeleton className="h-40 w-full" />
              : accounts.isError ? <p className="text-sm text-destructive">{(accounts.error as Error).message}</p>
              : rows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No accounts match.</p>
              : rows.map((user) => {
                const status = accountTag(user);
                return <ListRow key={user.id} active={user.id === userId} title={user.email ?? "—"} tag={status.tag} tone={status.tone}
                  note={user.neverExpires ? "No expiry date" : user.expiresAt ? `${user.autoRenew ? "Renews" : "Expires"} ${new Date(user.expiresAt).toLocaleDateString()}` : "No expiry date set"}
                  onSelect={() => setUserId(user.id)} />;
              })}
          </>}

          {section === "billing" && BILLING_GROUPS.map((item) => (
            <ListRow key={item.id} active={group === item.id} title={item.title} note={item.note} onSelect={() => setGroup(item.id)} />
          ))}

          {section === "logs" && <>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-secondary/40 p-3">
              <p className="text-xs text-muted-foreground"><span className="block text-sm font-medium text-foreground">Record on this device</span>While on, logs save every 20 seconds (codes start with AUTO).</p>
              <Switch data-tv-focus checked={debug.enabled} onCheckedChange={setDebugEnabled} aria-label="Connection and stream logs" />
            </div>
            {(logs.data ?? []).length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No saved logs yet.</p>}
            {(logs.data ?? []).map((item) => (
              <ListRow key={item.id} active={item.id === logId} title={item.code} note={new Date(item.created_at).toLocaleString()} onSelect={() => setLogId(item.id)} />
            ))}
          </>}
        </Panel>

        <Panel title={section === "overview" ? "Library" : "Details"}>
          {section === "overview" && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              {[
                { label: "Saved titles", value: stats.data?.metadata },
                { label: "Playlists", value: stats.data?.playlists },
                { label: "Favourites", value: stats.data?.favorites },
                { label: "In progress", value: stats.data?.progress },
                { label: "TV pairings", value: stats.data?.devices },
              ].map((card) => (
                <div key={card.label} className="rounded-lg border border-border p-3">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">{card.label}</p>
                  <p className="mt-1 font-display text-2xl font-bold">{card.value === undefined ? "—" : card.value}</p>
                </div>
              ))}
            </div>
          )}

          {section === "accounts" && (selected
            ? <AccountEditor key={selected.id} user={selected} tv={mode === "tv"} onChanged={refresh} />
            : <EmptyEditor>Choose an account to edit its expiry, payment and access.</EmptyEditor>)}

          {section === "billing" && (billing.data
            ? <BillingEditor key={`${group}-${billing.dataUpdatedAt}`} group={group} settings={billing.data} />
            : billing.isError ? <p className="text-sm text-destructive">Billing settings could not be loaded.</p>
            : <Skeleton className="h-40 w-full" />)}

          {section === "logs" && (log ? (
            <div className="space-y-2">
              <h3 className="font-mono text-base font-semibold">{log.code}</h3>
              <p className="text-xs text-muted-foreground">{new Date(log.created_at).toLocaleString()} · {log.device}</p>
              <pre className="whitespace-pre-wrap break-all rounded-md bg-secondary/40 p-3 font-mono text-[11px] text-muted-foreground">
                {(log.entries as LogEntry[]).map((entry) => `${entry.at.slice(11, 23)} [${entry.scope}] ${entry.message}${entry.detail ? " " + entry.detail : ""}`).join("\n")}
              </pre>
            </div>
          ) : <EmptyEditor>Choose a saved log to read it.</EmptyEditor>)}
        </Panel>
      </div>
    </div>
  );
}
