import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** One column of the Admin workspace; scrolls on its own on wide screens. */
export function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex min-h-0 flex-col rounded-lg border border-border bg-card", className)}>
      <h2 className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{title}</h2>
      <div className="scrollbar-thin min-h-0 flex-1 space-y-2 p-3 lg:overflow-y-auto">{children}</div>
    </section>
  );
}

/** A selectable row in the middle list. */
export function ListRow({ active, onSelect, title, note, tag, tone = "muted" }: {
  active: boolean; onSelect: () => void; title: string; note?: string; tag?: string; tone?: "muted" | "good" | "warn" | "bad";
}) {
  const tones = { muted: "bg-muted text-muted-foreground", good: "bg-primary/15 text-primary", warn: "bg-accent text-accent-foreground", bad: "bg-destructive/15 text-destructive" };
  return (
    <button type="button" data-tv-focus aria-pressed={active} onClick={onSelect}
      className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border px-3 py-2 text-left transition", active ? "border-primary bg-primary/10" : "border-transparent hover:bg-secondary/60")}>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{title}</span>
        {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
      </span>
      {tag && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", tones[tone])}>{tag}</span>}
    </button>
  );
}

export function EmptyEditor({ children }: { children: ReactNode }) {
  return <p className="grid min-h-40 place-items-center text-center text-sm text-muted-foreground">{children}</p>;
}
