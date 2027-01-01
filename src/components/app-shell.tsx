import { BrandMark, BrandName } from "@/components/brand";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Clapperboard,
  LayoutGrid,
  Layers,
  ListVideo,
  LogOut,
  LogIn,
  MonitorPlay,
  Settings,
  ShieldCheck,
  Star,
  Tv,
  CircleDot,
  MessageSquare,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { usePlaylists } from "@/components/playlist-context";
import { useIsAdmin } from "@/lib/use-admin";
import { Button } from "@/components/ui/button";
import { useSpatialNav } from "@/lib/use-spatial-nav";
import { useSavedFranchises } from "@/lib/saved-franchises";
import { useTvScreenSize } from "@/lib/playlist-sync";
import { useAccountAccess } from "@/lib/account-access";
import { canOpen } from "@/lib/access-level";
import { AccountExpiryBadge } from "@/components/account-expiry-badge";
import { signedOutPath } from "@/lib/fire-tv-device";
import { clearAuthBackup } from "@/lib/session-keeper";
import { trace } from "@/lib/debug-log";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NAV = [
  { to: "/dashboard", label: "Home", icon: LayoutGrid },
  { to: "/live", label: "Live TV", icon: Tv },
  { to: "/movies", label: "Movies", icon: Clapperboard },
  { to: "/series", label: "Series", icon: MonitorPlay },
  { to: "/favorites", label: "Favourites", icon: Star },
  { to: "/recordings", label: "Recordings", icon: CircleDot },
  { to: "/playlists", label: "Playlists", icon: ListVideo },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/device-login", label: "Log in another device", icon: LogIn },
  { to: "/download", label: "Get the TV app", icon: MonitorPlay },
  { to: "/contact", label: "Contact us", icon: MessageSquare },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { playlists, activeId, setActiveId } = usePlaylists();
  const { isAdmin } = useIsAdmin();
  const savedFranchises = useSavedFranchises();
  const franchiseItem = savedFranchises.data?.length ? [{ to: "/franchises" as const, label: "Franchise", icon: Layers }] : [];
  const navItems = isAdmin
    ? [...NAV.slice(0, 5), ...franchiseItem, ...NAV.slice(5), { to: "/admin" as const, label: "Admin", icon: ShieldCheck }]
    : [...NAV.slice(0, 5), ...franchiseItem, ...NAV.slice(5)];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tvContext = useRouterState({ select: (state) => state.location.search['mode'] === "tv" });
  const tvRoute = pathname === "/tv" || pathname.startsWith("/tv/");
  const tvMode = tvRoute || tvContext;
  const tvScreenSize = useTvScreenSize();
  const accountAccess = useAccountAccess();
  const level = accountAccess.data?.level ?? (accountAccess.data?.expired ? "expired" : "full");
  const expired = level !== "full";
  const allowedWhileExpired = canOpen(level, pathname);
  useEffect(() => {
    if (expired && !allowedWhileExpired) {
      // Say why the page closed — a silent bounce looked like the form crashing.
      toast.error(level === "live-only" ? "Only live channels are available" : "Your Jolzplay account has expired", {
        id: "account-expired",
        description: level === "live-only" ? "Your renewal payment didn't go through. Update your card from Home to use this page again." : "Renew from Home to use this page again.",
      });
      void navigate({ to: tvMode ? "/tv" : "/dashboard", replace: true });
    }
  }, [allowedWhileExpired, expired, level, navigate, tvMode]);
  useEffect(() => {
    if (tvMode) document.documentElement.dataset['tvScreenSize'] = tvScreenSize;
    else delete document.documentElement.dataset['tvScreenSize'];
    return () => { delete document.documentElement.dataset['tvScreenSize']; };
  }, [tvMode, tvScreenSize]);
  useSpatialNav({
    enabled: !tvRoute,
    onBack: () => {
      const dialogBack = document.querySelector<HTMLElement>("[data-dialog-back]");
      if (dialogBack) {
        dialogBack.click();
        return;
      }
      const layerBack = document.querySelector<HTMLElement>("[data-layer-back]");
      if (layerBack) layerBack.click();
    },
  });

  // TV mode owns the whole screen — no sidebar, no mobile nav strip.
  if (tvMode) return <>{children}</>;

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    trace("Signed out: pressed Sign out");
    clearAuthBackup();
    await supabase.auth.signOut();
    navigate({ to: signedOutPath(), replace: true });
  };

  const layeredPath = ["/dashboard", "/live", "/movies", "/series", "/favorites", "/franchises", "/recordings"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  if (layeredPath) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border px-3 sm:px-6">
          <Link to="/dashboard" className="flex min-w-0 items-center gap-2">
            <BrandMark className="size-8 shrink-0" />
            <span className="truncate font-display text-lg font-bold"><BrandName /></span><AccountExpiryBadge />
          </Link>
          <span className="hidden text-sm text-muted-foreground sm:block">{playlists.find((item) => item.id === activeId)?.name ?? "No playlist"}</span>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm"><Link to="/playlists"><ListVideo className="size-4" /><span className="hidden sm:inline">Playlists</span></Link></Button>
            {isAdmin && <Button asChild variant="ghost" size="sm"><Link to="/admin"><ShieldCheck className="size-4" /><span className="hidden sm:inline">Admin</span></Link></Button>}
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-5 md:flex">
        <Link to="/dashboard" className="mb-6 flex items-center gap-2 px-2">
          <BrandMark className="size-8" />
          <span className="font-display text-lg font-bold tracking-tight"><BrandName /></span><AccountExpiryBadge />
        </Link>

        <nav className="flex flex-col gap-1">
          {navItems.map(({ to, label, icon: Icon }) => {
            const disabled = !canOpen(level, to);
            return disabled ? (
              <span key={to} aria-disabled="true" className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground/45">
                <Icon className="size-4" />{label}
              </span>
            ) : (
              <Link key={to} to={to} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/75 transition hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground border-l-2 border-primary" }} activeOptions={{ exact: to === "/dashboard" }}>
                <Icon className="size-4" />{label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 px-1">
          {playlists.length > 0 && (
            <div>
              <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Source
              </p>
              <Select {...(activeId ? { value: activeId } : {})} onValueChange={setActiveId}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="Pick a playlist" />
                </SelectTrigger>
                <SelectContent>
                  {playlists.map((playlist) => (
                    <SelectItem key={playlist.id} value={playlist.id}>
                      {playlist.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 overflow-x-auto border-b border-border bg-sidebar px-3 py-2 md:hidden">
          {navItems.map(({ to, label, icon: Icon }) => {
            const disabled = !canOpen(level, to);
            return disabled ? <span key={to} aria-disabled="true" className="flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground/45"><Icon className="size-3.5" />{label}</span> : <Link key={to} to={to} className="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-sidebar-foreground/75" activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}><Icon className="size-3.5" />{label}</Link>;
          })}
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
