/** Shared watch-progress bar: thick, outlined, inset from the edge so the focus ring never hides it. */
export function WatchProgress({ value, variant = "overlay", className = "" }: { value: number | null | undefined; variant?: "overlay" | "inline"; className?: string }) {
  if (typeof value !== "number" || value <= 0) return null;
  const pct = Math.max(4, Math.min(100, Math.round(value * 100)));
  const bar = (
    <span className="relative block h-1.5 flex-1 overflow-hidden rounded-full bg-progress-track ring-1 ring-progress-outline transition-[height] group-focus:h-2 group-focus-visible:h-2">
      <span className="block h-full rounded-full bg-progress-fill" style={{ width: `${pct}%` }} />
    </span>
  );
  if (variant === "inline") {
    return <span className={`pointer-events-none mt-1.5 flex max-w-64 items-center gap-2 ${className}`}>{bar}<span className="text-[11px] font-semibold tabular-nums text-progress-fill">{pct}%</span></span>;
  }
  return (
    <span className={`pointer-events-none absolute inset-x-2 bottom-2 flex items-center gap-1.5 ${className}`}>
      {bar}
      <span className="rounded bg-progress-track px-1 text-[10px] font-bold leading-4 tabular-nums text-progress-fill">{pct}%</span>
    </span>
  );
}
