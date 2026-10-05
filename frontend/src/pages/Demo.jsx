import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { AppShell } from "../components/AppShell";
import { Loading } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { PlayCircle, RotateCw, Sparkles, LifeBuoy, Bus, Shield } from "lucide-react";

const ICONS = [Sparkles, LifeBuoy, Bus, Shield];

export default function Demo() {
  const nav = useNavigate();
  const { hasRole } = useAuth();
  const { data, isLoading } = useQuery({ queryKey: ["demo"], queryFn: () => endpoints.demoScenarios().then((r) => r.data.scenarios) });

  const reseed = async () => { try { toast.loading("Reseeding…"); const r = await endpoints.reseed(); toast.success(`Reseeded: ${r.data.result.trips} trips`); } catch (e) { toast.error(apiError(e).message); } };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6 space-y-4">
        <div className="rounded-2xl app-gradient text-white p-5">
          <p className="font-heading font-extrabold text-xl">Stakeholder Demo Mode</p>
          <p className="text-xs text-white/70 mt-1">Four guided scenarios across the unified journey, AI, payment rescue and safety.</p>
        </div>

        {isLoading ? <Loading /> : (data || []).map((s, i) => {
          const Icon = ICONS[i % ICONS.length];
          return (
            <div key={s.id} className="rounded-2xl border border-border bg-card p-4" data-testid={`demo-scenario-${s.id}`}>
              <div className="flex items-center gap-2 mb-2"><div className="h-9 w-9 rounded-xl bg-tnbluelight flex items-center justify-center"><Icon className="h-5 w-5 text-tnblue" /></div><p className="font-heading font-bold text-sm">{s.title}</p></div>
              <ol className="text-xs text-muted-foreground space-y-1 mb-3">{s.steps.map((st, j) => <li key={j}>{j + 1}. {st}</li>)}</ol>
              <Button size="sm" onClick={() => nav(i === 0 ? "/" : i === 2 || i === 1 ? "/trips" : "/safety")} data-testid={`demo-start-${s.id}`}><PlayCircle className="h-4 w-4 mr-1" />Start</Button>
            </div>
          );
        })}

        {hasRole("admin") && <Button variant="outline" onClick={reseed} className="w-full" data-testid="reseed-btn"><RotateCw className="h-4 w-4 mr-1" />Reseed demo data (admin)</Button>}
      </div>
    </AppShell>
  );
}
