import { loadingMessage, type LoadingReason } from "@/lib/app-loading";

/**
 * Full-screen "working on it" screen shown whenever there is nothing else to draw.
 * Inline styles and SVG animation only, so it paints before the stylesheet or any script arrives.
 */
export function AppLoading({ reason = "start" }: { reason?: LoadingReason }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-loading"
      style={{ position: "fixed", inset: 0, zIndex: 95, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24, background: "#121826", color: "#E6EAF0", fontFamily: "system-ui, sans-serif" }}
    >
      <svg width="112" height="112" viewBox="0 0 112 112" aria-hidden="true">
        <circle cx="56" cy="56" r="48" fill="none" stroke="#21393B" strokeWidth="6" />
        <circle cx="56" cy="56" r="48" fill="none" stroke="#79DA8D" strokeWidth="6" strokeLinecap="round" strokeDasharray="90 212">
          <animateTransform attributeName="transform" type="rotate" from="0 56 56" to="360 56 56" dur="1.1s" repeatCount="indefinite" />
        </circle>
        <rect x="26" y="26" width="60" height="60" rx="16" fill="#21393B" />
        <path d="M49 42 L72 56 L49 70 Z" fill="#79DA8D">
          <animate attributeName="opacity" values="1;0.45;1" dur="1.6s" repeatCount="indefinite" />
        </path>
      </svg>
      <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: "0.01em" }}>
        Jolz<span style={{ color: "#79DA8D" }}>play</span>
      </div>
      <div style={{ fontSize: 18, opacity: 0.85 }}>{loadingMessage(reason)}</div>
    </div>
  );
}
