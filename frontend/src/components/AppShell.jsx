import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Home, Ticket, Radar, Sparkles, Shield, Bell, Globe } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useAuth } from "../context/AuthContext";
import { AskAI } from "./AskAI";

export function AppShell({ children }) {
  const { t, lang, setLang } = useI18n();
  const { user, logout, hasRole } = useAuth();
  const [aiOpen, setAiOpen] = useState(false);
  const nav = useNavigate();

  const portal = hasRole("admin") ? "/admin" : hasRole("operator") ? "/operator" : hasRole("safety_officer") ? "/safety-console" : null;

  const tabs = [
    { to: "/", icon: Home, key: "home", end: true },
    { to: "/trips", icon: Ticket, key: "trips" },
    { to: "/track", icon: Radar, key: "track" },
    { to: "/ai-tab", icon: Sparkles, key: "ai", action: () => setAiOpen(true) },
    { to: "/safety", icon: Shield, key: "safety" },
  ];

  return (
    <div className="min-h-screen bg-secondary/40 flex justify-center">
      <div className="w-full max-w-md min-h-screen bg-background relative shadow-2xl border-x border-border/50 pb-24">
        {/* Header */}
        <header className="sticky top-0 z-30 glass border-b border-border px-4 py-3 flex items-center justify-between">
          <button onClick={() => nav("/")} className="flex items-center gap-2" data-testid="brand-home">
            <div className="h-9 w-9 rounded-xl app-gradient flex items-center justify-center">
              <span className="text-gold font-heading font-black text-sm">1</span>
            </div>
            <div className="text-left leading-none">
              <p className="font-heading font-extrabold text-sm">{t("appName")}</p>
              <p className="text-[10px] text-muted-foreground">Tamil Nadu · Unified</p>
            </div>
          </button>
          <div className="flex items-center gap-1">
            {portal && (
              <button onClick={() => nav(portal)} className="text-[10px] font-bold px-2 py-1.5 rounded-lg bg-tnbluelight text-tnblue" data-testid="header-portal-btn">Portal</button>
            )}
            <button onClick={() => setLang(lang === "en" ? "ta" : "en")} className="flex items-center gap-1 text-xs font-semibold px-2 py-1.5 rounded-lg hover:bg-secondary" data-testid="lang-toggle">
              <Globe className="h-4 w-4" /><span className={lang === "ta" ? "font-tamil" : ""}>{lang === "en" ? "தமிழ்" : "EN"}</span>
            </button>
            <button onClick={() => nav("/notifications")} className="p-2 rounded-lg hover:bg-secondary" aria-label="Notifications" data-testid="notif-btn">
              <Bell className="h-4 w-4" />
            </button>
            <button onClick={() => nav("/profile")} className="h-8 w-8 rounded-full app-gradient flex items-center justify-center text-white" aria-label="Profile" data-testid="profile-btn">
              <span className="text-xs font-bold">{(user?.name || "U").slice(0, 1).toUpperCase()}</span>
            </button>
          </div>
        </header>

        <main className="page-enter">{children}</main>

        {/* Floating AI */}
        <button
          onClick={() => setAiOpen(true)}
          className="fixed bottom-24 right-[max(1rem,calc(50%-14rem))] z-40 h-14 w-14 rounded-2xl app-gradient shadow-xl flex items-center justify-center"
          aria-label="Ask OneBus AI" data-testid="floating-ai-btn"
        >
          <Sparkles className="h-6 w-6 text-gold" />
        </button>

        {/* Bottom Nav */}
        <nav className="fixed bottom-0 z-40 w-full max-w-md glass border-t border-border grid grid-cols-5" role="navigation">
          {tabs.map((tab) => (
            tab.action ? (
              <button key={tab.key} onClick={tab.action} className="flex flex-col items-center justify-center gap-1 py-2.5 text-muted-foreground hover:text-primary" data-testid={`nav-${tab.key}`}>
                <tab.icon className="h-5 w-5" /><span className="text-[10px] font-medium">{t(tab.key)}</span>
              </button>
            ) : (
              <NavLink key={tab.key} to={tab.to} end={tab.end}
                className={({ isActive }) => `flex flex-col items-center justify-center gap-1 py-2.5 min-h-[44px] ${isActive ? "text-tnblue" : "text-muted-foreground hover:text-primary"}`}
                data-testid={`nav-${tab.key}`}>
                <tab.icon className="h-5 w-5" /><span className="text-[10px] font-medium">{t(tab.key)}</span>
              </NavLink>
            )
          ))}
        </nav>

        <AskAI open={aiOpen} onClose={() => setAiOpen(false)} />
      </div>
    </div>
  );
}

export function useAskAI() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}
