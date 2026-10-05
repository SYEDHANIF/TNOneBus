import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useAuth } from "../context/AuthContext";
import { AppShell } from "../components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeftRight, MapPin, Sparkles, Mic, Shield, LayoutDashboard, Loader2, ChevronRight } from "lucide-react";

const CITIES = ["Chennai", "Madurai", "Coimbatore", "Tiruchirappalli", "Salem", "Tirunelveli", "Puducherry", "Bengaluru", "Erode", "Vellore", "Thanjavur", "Dindigul"];

export default function Home() {
  const { t } = useI18n();
  const { user, hasRole } = useAuth();
  const nav = useNavigate();
  const [origin, setOrigin] = useState("Chennai");
  const [dest, setDest] = useState("Madurai");
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const { data: corridors } = useQuery({ queryKey: ["corridors"], queryFn: () => endpoints.routes(true).then((r) => r.data.routes) });

  const doSearch = () => {
    if (origin === dest) return toast.error("Origin and destination must differ");
    nav(`/search?origin=${origin}&destination=${dest}`);
  };

  const aiSearch = async () => {
    if (!aiText.trim()) return;
    setAiBusy(true);
    try {
      const r = await endpoints.aiSearch(aiText);
      if (!r.data.ok) return toast.error(r.data.message || "Could not understand");
      const p = r.data.params;
      toast.success(`AI understood: ${p.origin || "?"} → ${p.destination || "?"}`);
      nav(`/search?origin=${p.origin || ""}&destination=${p.destination || ""}&ai=1`);
    } catch (e) { toast.error(apiError(e).message); }
    finally { setAiBusy(false); }
  };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6">
        {/* Hero search */}
        <div className="rounded-2xl app-gradient p-5 text-white shadow-lg">
          <p className="text-xs text-white/70 font-medium uppercase tracking-wide">{t("namma")} · {user?.name?.split(" ")[0]}</p>
          <h2 className="font-heading font-extrabold text-2xl mt-1">{t("whereToToday")}</h2>

          <div className="mt-4 bg-white rounded-2xl p-3 text-foreground relative">
            <CityField icon={MapPin} label={t("from")} value={origin} onChange={setOrigin} testid="from-input" />
            <div className="h-px bg-border my-2 ml-9" />
            <CityField icon={MapPin} label={t("to")} value={dest} onChange={setDest} testid="to-input" />
            <button onClick={() => { setOrigin(dest); setDest(origin); }} aria-label={t("swap")} data-testid="swap-btn"
              className="absolute right-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full border border-border bg-background flex items-center justify-center shadow">
              <ArrowLeftRight className="h-4 w-4 text-tnblue" />
            </button>
          </div>

          <Button onClick={doSearch} className="w-full mt-3 h-12 bg-gold hover:bg-saffron text-white font-bold" data-testid="search-buses-btn">
            {t("searchBuses")}
          </Button>
        </div>

        {/* AI search */}
        <div className="mt-5 rounded-2xl border border-tnblue/20 bg-tnbluelight p-4">
          <div className="flex items-center gap-2 mb-2"><Sparkles className="h-4 w-4 text-tnblue" /><p className="font-heading font-bold text-sm">AI Journey Search</p></div>
          <p className="text-xs text-muted-foreground mb-2">Try: "நாளைக்கு சென்னையிலிருந்து மதுரைக்கு AC sleeper" or "lower berth to Coimbatore tomorrow"</p>
          <div className="flex gap-2">
            <Input value={aiText} onChange={(e) => setAiText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && aiSearch()} placeholder="Ask in Tamil / English…" className="bg-white" data-testid="ai-search-input" />
            <Button onClick={aiSearch} disabled={aiBusy} size="icon" className="h-10 w-10 shrink-0" data-testid="ai-search-btn">
              {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {/* Quick corridors */}
        <div className="mt-5">
          <p className="font-heading font-bold text-sm mb-2">{t("popularRoutes")}</p>
          <div className="space-y-2">
            {(corridors || []).slice(0, 6).map((r) => (
              <button key={r.id} onClick={() => nav(`/search?origin=${r.origin}&destination=${r.destination}`)}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-card p-3 hover:border-tnblue hover:bg-tnbluelight transition-colors" data-testid="corridor-card">
                <div className="flex items-center gap-2 text-sm font-semibold"><MapPin className="h-4 w-4 text-gold" />{r.origin} → {r.destination}</div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">{r.distance_km} km <ChevronRight className="h-4 w-4" /></div>
              </button>
            ))}
          </div>
        </div>

        {/* Shortcuts */}
        <div className="grid grid-cols-2 gap-3 mt-5">
          <Shortcut icon={Shield} label={t("safeJourney")} onClick={() => nav("/safety")} color="text-emerald2" bg="bg-emeraldbg" testid="shortcut-safety" />
          <Shortcut icon={LayoutDashboard} label={t("demoMode")} onClick={() => nav("/demo")} color="text-gold" bg="bg-amber-50" testid="shortcut-demo" />
          {hasRole("admin") && <Shortcut icon={LayoutDashboard} label={t("commandCenter")} onClick={() => nav("/admin")} color="text-tnblue" bg="bg-tnbluelight" testid="shortcut-admin" />}
          {hasRole("operator", "admin") && <Shortcut icon={LayoutDashboard} label={t("operatorPortal")} onClick={() => nav("/operator")} color="text-primary" bg="bg-secondary" testid="shortcut-operator" />}
          {hasRole("safety_officer", "admin") && <Shortcut icon={Shield} label={t("safetyConsole")} onClick={() => nav("/safety-console")} color="text-sos" bg="bg-sosbg" testid="shortcut-safety-console" />}
        </div>
      </div>
    </AppShell>
  );
}

function CityField({ icon: Icon, label, value, onChange, testid }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-5 w-5 text-tnblue shrink-0" />
      <div className="flex-1">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">{label}</label>
        <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent font-heading font-bold text-base focus:outline-none" data-testid={testid}>
          {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
    </div>
  );
}

function Shortcut({ icon: Icon, label, onClick, color, bg, testid }) {
  return (
    <button onClick={onClick} className={`rounded-xl ${bg} p-4 flex flex-col items-start gap-2 hover:scale-[1.02] transition-transform`} data-testid={testid}>
      <Icon className={`h-6 w-6 ${color}`} />
      <span className="font-heading font-bold text-sm text-left">{label}</span>
    </button>
  );
}
