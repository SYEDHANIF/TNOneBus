import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Loading, fmtTime, fmtDate, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ArrowLeft, Bus, Clock, SatelliteDish, Ban, AlertTriangle, Globe } from "lucide-react";

function Shell({ title, subtitle, children }) {
  const nav = useNavigate();
  const { logout } = useAuth();
  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <header className="sticky top-0 z-20 bg-[#151C2C]/90 backdrop-blur border-b border-slate-800 px-4 md:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => nav("/")} className="text-slate-400 hover:text-white" data-testid="portal-back"><ArrowLeft className="h-5 w-5" /></button>
          <div><p className="font-heading font-extrabold">{title}</p><p className="text-[11px] text-slate-400">{subtitle}</p></div>
        </div>
        <Button size="sm" variant="outline" className="border-slate-700 text-slate-200 bg-transparent hover:bg-slate-800" onClick={() => { logout(); nav("/login"); }}>Sign out</Button>
      </header>
      <div className="p-4 md:p-8 max-w-6xl mx-auto">{children}</div>
    </div>
  );
}

function Metric({ label, value, accent = "text-white", sub }) {
  return (
    <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4" data-testid={`metric-${label}`}>
      <p className="text-[11px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`font-heading font-extrabold text-2xl mt-1 ${accent}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export function OperatorPortal() {
  const qc = useQueryClient();
  const { data: dash } = useQuery({ queryKey: ["op-dash"], queryFn: () => endpoints.operatorDashboard().then((r) => r.data) });
  const { data: trips, isLoading } = useQuery({ queryKey: ["op-trips"], queryFn: () => endpoints.operatorTrips().then((r) => r.data.trips) });

  const delay = async (id) => { try { await endpoints.setDelay({ trip_id: id, delay_minutes: 30 }); toast.success("Delay set +30m, passengers notified"); qc.invalidateQueries(); } catch (e) { toast.error(apiError(e).message); } };
  const cancelSvc = async (id) => { try { const r = await endpoints.cancelService(id); toast.success(`Service cancelled, ${r.data.affected_bookings} bookings notified`); qc.invalidateQueries(); } catch (e) { toast.error(apiError(e).message); } };

  return (
    <Shell title="Operator Portal" subtitle="Trips · schedules · GPS · service control">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <Metric label="Total trips" value={dash?.total_trips ?? "—"} />
        <Metric label="Running" value={dash?.running ?? "—"} accent="text-emerald-400" />
        <Metric label="Delayed" value={dash?.delayed ?? "—"} accent="text-amber-400" />
        <Metric label="GPS offline" value={dash?.gps_offline ?? "—"} accent="text-red-400" />
        <Metric label="Bookings" value={dash?.total_bookings ?? "—"} />
      </div>

      <p className="font-heading font-bold mb-2">Trips</p>
      {isLoading ? <Loading /> : (
        <div className="space-y-2">
          {(trips || []).slice(0, 30).map((t) => (
            <div key={t.id} className="rounded-xl bg-[#151C2C] border border-slate-800 p-3 flex items-center justify-between flex-wrap gap-2" data-testid="op-trip-row">
              <div className="min-w-[180px]">
                <p className="font-semibold text-sm">{t.origin} → {t.destination}</p>
                <p className="text-[11px] text-slate-400">{t.operator_name} · {fmtDate(t.departure)} {fmtTime(t.departure)} · {t.layout_label_en}</p>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className={`px-2 py-0.5 rounded-full ${t.trip_status === "running" ? "bg-emerald-500/20 text-emerald-300" : t.trip_status === "cancelled" ? "bg-red-500/20 text-red-300" : "bg-slate-700 text-slate-300"}`}>{t.trip_status}</span>
                {t.delay_minutes > 0 && <span className="text-amber-400">+{t.delay_minutes}m</span>}
                <span className={`flex items-center gap-1 ${t.gps_status === "online" ? "text-emerald-400" : "text-amber-400"}`}><SatelliteDish className="h-3 w-3" />{t.gps_status}</span>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800 h-8" onClick={() => delay(t.id)} data-testid="op-delay-btn"><Clock className="h-3.5 w-3.5 mr-1" />+30m</Button>
                <Button size="sm" variant="outline" className="border-red-800 bg-transparent text-red-300 hover:bg-red-950 h-8" onClick={() => cancelSvc(t.id)} data-testid="op-cancel-btn"><Ban className="h-3.5 w-3.5 mr-1" />Cancel</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

export function CommandCenter() {
  const { data, isLoading } = useQuery({ queryKey: ["cc"], queryFn: () => endpoints.commandCenter().then((r) => r.data) });
  const { data: perf } = useQuery({ queryKey: ["perf"], queryFn: () => endpoints.operatorPerf().then((r) => r.data.operators) });
  const { data: forecast } = useQuery({ queryKey: ["forecast"], queryFn: () => endpoints.demandForecast().then((r) => r.data.top_corridors) });

  if (isLoading) return <Shell title="Government Command Center" subtitle="Statewide mobility & safety"><Loading /></Shell>;

  return (
    <Shell title="Government Command Center" subtitle="Statewide mobility · payments · safety">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Metric label="Active buses" value={data.active_buses} accent="text-emerald-400" />
        <Metric label="Revenue" value={rupee(data.revenue)} accent="text-gold" />
        <Metric label="Payment success" value={`${data.payment_success_rate}%`} />
        <Metric label="Booking success" value={`${data.booking_success_rate}%`} />
        <Metric label="On-time perf" value={`${data.on_time_performance}%`} />
        <Metric label="Refund backlog" value={data.refund_backlog} accent="text-amber-400" />
        <Metric label="GPS offline" value={data.gps_offline_vehicles} accent="text-red-400" />
        <Metric label="Cancelled svc" value={data.cancelled_services} />
        <Metric label="Passenger vol" value={data.passenger_volume} />
        <Metric label="Support open" value={data.support_issues} />
        <Metric label="AI usage" value={data.ai_usage} />
        <Metric label="Delayed trips" value={data.delayed_trips} accent="text-amber-400" />
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-4">
        <div className="rounded-2xl bg-[#151C2C] border border-red-900/40 p-4">
          <p className="font-heading font-bold mb-3 flex items-center gap-1 text-red-300"><AlertTriangle className="h-4 w-4" />Safety overview</p>
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Incidents" value={data.safety_incidents} accent="text-red-400" />
            <Metric label="SOS" value={data.sos} accent="text-red-400" />
            <Metric label="Route deviations" value={data.route_deviations} accent="text-amber-400" />
            <Metric label="Unexpected stops" value={data.unexpected_stops} accent="text-amber-400" />
          </div>
        </div>
        <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4">
          <p className="font-heading font-bold mb-3 flex items-center gap-1"><Globe className="h-4 w-4 text-tnblue" />Demand forecast</p>
          <div className="space-y-2">
            {(forecast || []).slice(0, 6).map((f, i) => (
              <div key={i} className="flex items-center justify-between text-sm"><span className="text-slate-300">{f.route}</span><span className="text-slate-400">{f.bookings} → <span className="text-emerald-400 font-semibold">{f.forecast_next_week}</span></span></div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4">
        <p className="font-heading font-bold mb-3">Operator performance</p>
        <div className="space-y-1.5">
          {(perf || []).map((o) => (
            <div key={o.code} className="flex items-center justify-between text-sm py-1 border-b border-slate-800 last:border-0" data-testid="perf-row">
              <span className="flex items-center gap-2"><span className="font-semibold">{o.operator}</span><span className={`text-[10px] px-1.5 py-0.5 rounded ${o.type === "government" ? "bg-tnblue/30 text-blue-200" : "bg-slate-700 text-slate-300"}`}>{o.type}{o.is_synthetic_demo ? " · demo" : ""}</span></span>
              <span className="flex items-center gap-3 text-slate-400"><span>★ {o.rating}</span><span>{o.trips} trips</span><span className="text-emerald-400 font-semibold">{o.on_time_pct}%</span></span>
            </div>
          ))}
        </div>
      </div>
    </Shell>
  );
}

export function SafetyConsole() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["incidents"], queryFn: () => endpoints.incidents().then((r) => r.data.incidents) });
  const act = async (id, action) => { try { await endpoints.incidentAction(id, { action }); toast.success(`Incident ${action}d`); qc.invalidateQueries({ queryKey: ["incidents"] }); } catch (e) { toast.error(apiError(e).message); } };

  const sev = { high: "bg-red-500/20 text-red-300", medium: "bg-amber-500/20 text-amber-300", info: "bg-slate-700 text-slate-300" };
  const st = { open: "text-red-400", acknowledged: "text-amber-400", resolved: "text-emerald-400" };

  return (
    <Shell title="Safety Operations Console" subtitle="SOS · silent alerts · anomalies">
      {isLoading ? <Loading /> : (
        <div className="space-y-2">
          {(data || []).map((inc) => (
            <div key={inc.id} className="rounded-xl bg-[#151C2C] border border-slate-800 p-4" data-testid="incident-row">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2"><span className={`text-[11px] px-2 py-0.5 rounded-full ${sev[inc.severity] || sev.info}`}>{inc.severity}</span><span className="font-heading font-bold text-sm uppercase">{inc.type.replace("_", " ")}</span></div>
                <span className={`text-xs font-semibold ${st[inc.state]}`}>{inc.state}</span>
              </div>
              <p className="text-xs text-slate-400">{inc.user_name || "Passenger"} · {inc.note || "—"} · trip {inc.trip_id?.slice(0, 8)}</p>
              {inc.state !== "resolved" && (
                <div className="flex gap-2 mt-2">
                  {inc.state === "open" && <Button size="sm" variant="outline" className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800 h-8" onClick={() => act(inc.id, "acknowledge")} data-testid="ack-btn">Acknowledge</Button>}
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-8" onClick={() => act(inc.id, "resolve")} data-testid="resolve-btn">Resolve</Button>
                </div>
              )}
            </div>
          ))}
          {(data || []).length === 0 && <p className="text-slate-400 text-sm">No safety incidents.</p>}
        </div>
      )}
    </Shell>
  );
}
