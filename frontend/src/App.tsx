import React, { lazy, Suspense, useEffect, useState, useRef } from "react";
import { Sidebar, PageId } from "./components/Sidebar";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { ProvidersPage } from "./pages/ProvidersPage";
import { CredentialsPage } from "./pages/CredentialsPage";
import { ModelsPage } from "./pages/ModelsPage";
import { RoutingPage } from "./pages/RoutingPage";
import { PromptsPage } from "./pages/PromptsPage";
import { JudgeRoutingPage } from "./pages/JudgeRoutingPage";
import { FusionPage } from "./pages/FusionPage";
import { ApiKeysPage } from "./pages/ApiKeysPage";
import { ProxiesPage } from "./pages/ProxiesPage";
import { PlaygroundPage } from "./pages/PlaygroundPage";
import { LogsPage } from "./pages/LogsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ModulesPage } from "./pages/ModulesPage";
import { CompressionPage } from "./pages/CompressionPage";
import { apiRequest } from "./api/client";
import { TerminalSquare, Menu, X } from "lucide-react";
import { useI18n } from "./i18n/context";
import { LanguageSelector } from "./components/LanguageSelector";
import { containDialogFocus } from "./components/Modal";

const DocsPage = lazy(() => import("./pages/DocsPage").then(({ DocsPage }) => ({ default: DocsPage })));

const PAGE_IDS: PageId[] = ["dashboard", "analytics", "providers", "modules", "credentials", "models", "routing", "prompts", "judge", "fusion", "compression", "keys", "proxies", "playground", "logs", "settings", "docs"];
export function pageFromHash(hash: string): PageId {
  const page = hash.slice(1) as PageId;
  return PAGE_IDS.includes(page) ? page : "dashboard";
}

export const App: React.FC = () => {
  const { t, tr } = useI18n();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [username, setUsername] = useState<string>("admin");
  const [activePage, setActivePage] = useState<PageId>(() => pageFromHash(window.location.hash));
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDialogElement>(null);

  const navigate = (page: PageId) => {
    if (window.location.hash !== `#${page}`) window.location.hash = page;
    setActivePage(page);
    setMenuOpen(false);
  };

  useEffect(() => {
    const syncPage = () => {
      const page = pageFromHash(window.location.hash);
      if (window.location.hash !== `#${page}`) window.history.replaceState(null, "", `#${page}`);
      setActivePage(page);
      setMenuOpen(false);
    };
    syncPage();
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  useEffect(() => {
    const expire = () => {
      setIsAuthenticated(false);
      setMenuOpen(false);
    };
    window.addEventListener("myairouter:session-expired", expire);
    return () => window.removeEventListener("myairouter:session-expired", expire);
  }, []);

  useEffect(() => {
    const dialog = menuRef.current;
    if (menuOpen) { if (dialog && !dialog.open) dialog.showModal(); }
    else if (dialog?.open) dialog.close();
  }, [menuOpen]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    const checkAuth = async () => {
      // OIDC returns an HttpOnly cookie, not a localStorage token.
      try {
        const data = await apiRequest<{ username: string }>("/api/admin/auth/me");
        setUsername(data.username);
        setIsAuthenticated(true);
      } catch {
        localStorage.removeItem("myairouter_token");
        setIsAuthenticated(false);
      } finally {
        setCheckingAuth(false);
      }
    };
    checkAuth();
  }, []);

  const handleLogout = async () => {
    try {
      await apiRequest("/api/admin/auth/logout", { method: "POST" });
    } catch {}
    localStorage.removeItem("myairouter_token");
    setIsAuthenticated(false);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-xs text-slate-400">
        {t.header.connecting}
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginPage
        onLoginSuccess={(user) => {
          setUsername(user);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  // Get active page label from translation
  const activePageLabel = activePage === "prompts" ? tr("Prompts") : (t.nav as Record<string, any>)[activePage] || activePage.replace("-", " ");

  return (
    <div className="flex h-full w-full bg-[#080c14] text-slate-100 overflow-hidden relative">
      {/* Ambient background glow orbs */}
      <div className="fixed top-0 right-1/4 w-[500px] h-[350px] bg-indigo-600/[0.04] rounded-full blur-3xl pointer-events-none" />
      <div className="fixed bottom-0 right-1/3 w-[450px] h-[350px] bg-purple-600/[0.04] rounded-full blur-3xl pointer-events-none" />

      {/* Navigation Sidebar */}
      <div className="hidden md:block h-full shrink-0">
        <Sidebar activePage={activePage} onNavigate={navigate} onLogout={handleLogout} username={username} />
      </div>
      <dialog
        ref={menuRef}
        id="mobile-navigation"
        aria-label={t.header.gateway}
        onCancel={event => { event.preventDefault(); setMenuOpen(false); }}
        onClose={() => setMenuOpen(false)}
        onKeyDown={containDialogFocus}
        className="mobile-navigation m-0 p-0 bg-slate-950 text-slate-100 backdrop:bg-black/60"
      >
        <button aria-label={t.common.close} onClick={() => setMenuOpen(false)} className="absolute right-2 top-2 z-30 bg-slate-950 p-2 rounded-lg">
          <X size={20} />
        </button>
        <Sidebar activePage={activePage} onNavigate={navigate} onLogout={handleLogout} username={username} />
      </dialog>

      {/* Main Content Pane */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-10">
        {/* Top Header Bar */}
        <header className="relative z-50 h-14 px-2 sm:px-6 gap-2 border-b border-white/[0.06] bg-slate-950/80 backdrop-blur-xl flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-2 text-xs min-w-0">
            <button aria-label={t.header.gateway} aria-controls="mobile-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="md:hidden p-2 shrink-0 rounded-lg hover:bg-white/10">
              <Menu size={20} />
            </button>
            <span className="hidden sm:inline text-slate-400 font-medium">{t.header.gateway}</span>
            <span className="hidden sm:inline text-slate-700">/</span>
            <span className="truncate font-semibold text-slate-200 capitalize tracking-tight px-2 py-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
              {activePageLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">

            {activePage !== "playground" && (
              <button
                aria-label={t.nav.playground}
                onClick={() => navigate("playground")}
                className="btn-press flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/20 border border-indigo-400/20 transition-all"
              >
                <TerminalSquare size={14} />
                <span className="hidden sm:inline">{t.nav.playground}</span>
              </button>
            )}
            <LanguageSelector variant="compact" />
          </div>
        </header>

        {/* Scrollable Page Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 relative content-pane">
          {activePage === "dashboard" && <DashboardPage />}
          {activePage === "analytics" && <AnalyticsPage />}
          {activePage === "providers" && <ProvidersPage />}
          {activePage === "modules" && <ModulesPage />}
          {activePage === "credentials" && <CredentialsPage />}
          {activePage === "models" && <ModelsPage />}
          {activePage === "routing" && <RoutingPage />}
          {activePage === "prompts" && <PromptsPage />}
          {activePage === "judge" && <JudgeRoutingPage />}
          {activePage === "fusion" && <FusionPage />}
          {activePage === "compression" && <CompressionPage />}
          {activePage === "keys" && <ApiKeysPage />}
          {activePage === "proxies" && <ProxiesPage />}
          {activePage === "playground" && <PlaygroundPage />}
          {activePage === "logs" && <LogsPage onReplay={() => navigate("playground")} />}
          {activePage === "settings" && <SettingsPage />}
          {activePage === "docs" && <Suspense fallback={<p role="status">{t.common.loading}</p>}><DocsPage /></Suspense>}
        </main>
      </div>
    </div>
  );
};

export default App;
