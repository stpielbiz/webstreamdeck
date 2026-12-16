import { OfflineBanner } from "@/components/offline-banner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useCallback, useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { DebugPanel } from "@/components/debug-panel";
import { supabase } from "@/integrations/supabase/client";
import { useWebUpdateWatcher, useUpdateReady } from "@/lib/web-update";
import { useWakeRefresh, wakeTarget } from "@/lib/wake-refresh";
import { installTrace } from "@/lib/trace-installer";
import { debugLog, trace } from "@/lib/debug-log";
import { AppLoading } from "@/components/app-loading";
import { isMissingScreenFile, noteReload, setUpdatingVersion, takeReloadReason, useUpdatingVersion } from "@/lib/app-loading";
import { clearAccountEntries } from "@/lib/device-cache";
import { refreshOnce, saveAuthBackup } from "@/lib/session-keeper";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Jolzplay — Watch your IPTV playlists anywhere" },
      {
        name: "description",
        content:
          "Sign in, add your Xtream Codes or M3U playlist, and watch live TV, movies and series with favourites and resume where you left off.",
      },
      { property: "og:title", content: "Jolzplay — Watch your IPTV playlists anywhere" },
      {
        property: "og:description",
        content: "Your own IPTV subscriptions, in one fast player with favourites and resume.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#121826" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useWebUpdateWatcher();
  const updateReady = useUpdateReady();
  const goHome = useCallback((to: "/tv" | "/dashboard") => { void router.navigate({ to, search: to === "/tv" ? {} : undefined } as never); }, [router]);
  const refreshing = useWakeRefresh(queryClient, goHome);

  const updatingVersion = useUpdatingVersion();

  useEffect(() => installTrace(queryClient, router), [queryClient, router]);

  useEffect(() => {
    // The page is on screen: the Fire TV app can drop its own loading screen.
    try { window.StreamDeckNative?.pageReady?.(); } catch { /* old app */ }
    debugLog("page", `Page started ${Math.round(performance.now())} ms after loading began; last restart: ${takeReloadReason()}`);
    // A newly published version removes the old screen files: say so and cover the restart.
    const missingFile = (message: string) => {
      if (!isMissingScreenFile(message)) return;
      noteReload("new version published: an old screen file is gone");
      debugLog("page", "Restarting the page: new version published", message.slice(0, 160));
      setUpdatingVersion(true);
    };
    const onPreloadError = (event: Event) => missingFile(String((event as Event & { payload?: { message?: string } }).payload?.message ?? "Failed to fetch dynamically imported module"));
    const onRejection = (event: PromiseRejectionEvent) => missingFile(String((event.reason as { message?: string } | null)?.message ?? ""));
    const onLeave = () => debugLog("page", `Page leaving ${window.location.pathname}`);
    window.addEventListener("vite:preloadError", onPreloadError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("pagehide", onLeave);
    // Keep Home's screen files ready, so returning to it later never needs a download.
    const warm = window.setTimeout(() => {
      const home = wakeTarget(Number.POSITIVE_INFINITY, window.location.pathname);
      if (home && home !== window.location.pathname) void router.preloadRoute({ to: home }).catch(() => undefined);
    }, 20_000);
    return () => {
      window.removeEventListener("vite:preloadError", onPreloadError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("pagehide", onLeave);
      window.clearTimeout(warm);
    };
  }, [router]);

  useEffect(() => {
    // The auth client re-announces SIGNED_IN every time the page becomes visible
    // again (e.g. returning from the Fire TV player). Reloading everything then
    // re-downloaded the whole channel list and guide and froze the Fire Stick,
    // so only react when the signed-in account actually changes.
    let currentUser: string | null | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user?.id ?? null;
      if (session && (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        saveAuthBackup(session);
      }
      if (event === "INITIAL_SESSION") {
        currentUser = nextUser;
        return;
      }
      if (event === "SIGNED_OUT") { trace("Sign-in event SIGNED_OUT on this device"); void clearAccountEntries(); }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      const changed = nextUser !== currentUser;
      currentUser = nextUser;
      trace(`Sign-in event ${event}`, changed ? "account changed: reloading data" : "same account: ignored");
      if (!changed) return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  useEffect(() => {
    // Renew the sign-in when the app comes back on screen (e.g. Fire Stick wakes).
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshOnce();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      {refreshing && <div role="status" aria-live="polite" className="pointer-events-none fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full border border-border bg-card px-4 py-1.5 text-sm shadow-lg">Updating your content…</div>}
      {updatingVersion && <AppLoading reason="update" />}
      {!refreshing && updateReady && <div role="status" className="pointer-events-none fixed bottom-3 right-3 z-[90] rounded-full border border-border bg-card px-4 py-1.5 text-xs text-muted-foreground shadow">New version ready — use Check for updates</div>}
      <OfflineBanner />
      <Toaster position="top-center" />
      <DebugPanel />
    </QueryClientProvider>
  );
}
