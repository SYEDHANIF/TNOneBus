import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useAuth } from "../context/AuthContext";
import { AppShell } from "../components/AppShell";
import { Loading, EmptyState, fmtDate } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Bell, LogOut, Globe, User, LayoutDashboard, Shield, LifeBuoy, ChevronRight } from "lucide-react";

export function Notifications() {
  const { data, isLoading, refetch } = useQuery({ queryKey: ["notifications"], queryFn: () => endpoints.notifications().then((r) => r.data) });
  const markAll = async () => { await endpoints.markRead(); refetch(); };
  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6">
        <div className="flex items-center justify-between mb-3"><h2 className="font-heading font-extrabold text-xl">Notifications</h2>{data?.unread > 0 && <Button size="sm" variant="outline" onClick={markAll} data-testid="mark-read-btn">Mark all read</Button>}</div>
        {isLoading ? <Loading /> : (data?.notifications || []).length === 0 ? <EmptyState title="No notifications" icon={Bell} /> : (
          <div className="space-y-2">
            {data.notifications.map((n) => (
              <div key={n.id} className={`rounded-xl border p-3 ${n.read ? "border-border bg-card" : "border-tnblue/30 bg-tnbluelight"}`} data-testid="notif-card">
                <p className="text-sm font-medium">{n.message}</p><p className="text-[11px] text-muted-foreground mt-0.5">{fmtDate(n.created_at)} · {n.type}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function Profile() {
  const { user, logout, hasRole, refreshUser } = useAuth();
  const { t, lang, setLang } = useI18n();
  const nav = useNavigate();

  const changeLang = async (l) => { setLang(l); try { await endpoints.updateMe({ language: l }); refreshUser(); } catch (_) {} };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6 space-y-4">
        <div className="rounded-2xl app-gradient text-white p-5 flex items-center gap-3">
          <div className="h-14 w-14 rounded-2xl bg-white/15 flex items-center justify-center"><User className="h-7 w-7" /></div>
          <div><p className="font-heading font-extrabold text-lg">{user?.name}</p><p className="text-xs text-white/70">{user?.email}</p>
            <div className="flex gap-1 mt-1">{(user?.roles || []).map((r) => <span key={r} className="text-[10px] bg-white/15 px-2 py-0.5 rounded-full uppercase">{r}</span>)}</div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm font-semibold flex items-center gap-1 mb-2"><Globe className="h-4 w-4" />{t("language")}</p>
          <div className="flex gap-2">
            {[["en", "English"], ["ta", "தமிழ்"]].map(([v, l]) => (
              <button key={v} onClick={() => changeLang(v)} className={`flex-1 py-2 rounded-lg text-sm font-semibold border ${lang === v ? "bg-primary text-primary-foreground border-primary" : "border-border"} ${v === "ta" ? "font-tamil" : ""}`} data-testid={`lang-${v}`}>{l}</button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card divide-y divide-border">
          <Item icon={Bell} label="Notifications" onClick={() => nav("/notifications")} testid="profile-notifications" />
          <Item icon={Shield} label={t("safeJourney")} onClick={() => nav("/safety")} testid="profile-safety" />
          <Item icon={LifeBuoy} label={t("demoMode")} onClick={() => nav("/demo")} testid="profile-demo" />
          {hasRole("admin") && <Item icon={LayoutDashboard} label={t("commandCenter")} onClick={() => nav("/admin")} testid="profile-admin" />}
          {hasRole("operator", "admin") && <Item icon={LayoutDashboard} label={t("operatorPortal")} onClick={() => nav("/operator")} testid="profile-operator" />}
          {hasRole("safety_officer", "admin") && <Item icon={Shield} label={t("safetyConsole")} onClick={() => nav("/safety-console")} testid="profile-safety-console" />}
        </div>

        <Button variant="outline" onClick={() => { logout(); nav("/login"); }} className="w-full text-sos border-sos/30" data-testid="logout-btn"><LogOut className="h-4 w-4 mr-1" />{t("logout")}</Button>
      </div>
    </AppShell>
  );
}

const Item = ({ icon: Icon, label, onClick, testid }) => (
  <button onClick={onClick} className="w-full flex items-center justify-between p-4 hover:bg-secondary" data-testid={testid}>
    <span className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-tnblue" />{label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
  </button>
);
