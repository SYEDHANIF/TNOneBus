import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, AreaChart, Area } from "recharts";
import { endpoints, apiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Loading, fmtTime, fmtDate, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Bus, Clock, SatelliteDish, Ban, AlertTriangle, Globe, Sliders, RotateCcw, Save, TrendingUp } from "lucide-react";

function Shell({ title, subtitle, actions, children }) {
  const nav = useNavigate();
  const { logout } = useAuth();
  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <header className="sticky top-0 z-20 bg-[#151C2C]/90 backdrop-blur border-b border-slate-800 px-4 md:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => nav("/")} className="text-slate-400 hover:text-white" data-testid="portal-back"><ArrowLeft className="h-5 w-5" /></button>
          <div><p className="font-heading font-extrabold">{title}</p><p className="text-[11px] text-slate-400">{subtitle}</p></div>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <Button size="sm" variant="outline" className="border-slate-700 text-slate-200 bg-transparent hover:bg-slate-800" onClick={() => { logout(); nav("/login"); }}>Sign out</Button>
        </div>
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

      <OperatorBoardingSafetyCard />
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
  const nav = useNavigate();
  const [days, setDays] = useState(14);
  const [opType, setOpType] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["cc"], queryFn: () => endpoints.commandCenter().then((r) => r.data) });
  const { data: perf } = useQuery({ queryKey: ["perf"], queryFn: () => endpoints.operatorPerf().then((r) => r.data.operators) });
  const { data: forecast } = useQuery({ queryKey: ["forecast"], queryFn: () => endpoints.demandForecast().then((r) => r.data.top_corridors) });
  const { data: trends } = useQuery({ queryKey: ["trends", days], queryFn: () => endpoints.analyticsTrends(days).then((r) => r.data.series) });

  if (isLoading) return <Shell title="Government Command Center" subtitle="Statewide mobility & safety"><Loading /></Shell>;

  const chartData = (trends || []).map((d) => ({ ...d, label: d.date.slice(5) }));

  return (
    <Shell title="Government Command Center" subtitle="Statewide mobility · payments · safety"
      actions={<Button size="sm" className="bg-tnblue hover:bg-blue-800 h-8" onClick={() => nav("/admin/settings")} data-testid="goto-settings-btn"><Sliders className="h-3.5 w-3.5 mr-1" />Settings</Button>}>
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

      {/* Trend charts */}
      <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4 mb-4" data-testid="trend-charts">
        <div className="flex items-center justify-between mb-1">
          <p className="font-heading font-bold flex items-center gap-1"><TrendingUp className="h-4 w-4 text-emerald-400" />Trends</p>
          <div className="flex gap-1" data-testid="trend-range">
            {[7, 14, 30].map((n) => (<button key={n} onClick={() => setDays(n)} className={`text-[11px] px-2 py-0.5 rounded-full ${days === n ? "bg-emerald-600 text-white" : "bg-slate-700 text-slate-300"}`} data-testid={`range-${n}`}>{n}d</button>))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500 mb-3">Historical points are synthesized demo data; the latest point is live.</p>
        <div className="grid md:grid-cols-2 gap-5">
          <TrendChart title="Revenue (₹)" data={chartData} dataKey="revenue" color="#D97706" area />
          <TrendChart title="Bookings" data={chartData} dataKey="bookings" color="#1E40AF" area />
          <TrendChart title="Payment success %" data={chartData} dataKey="payment_success_rate" color="#059669" />
          <TrendChart title="On-time %" data={chartData} dataKey="on_time_performance" color="#38bdf8" />
          <TrendChart title="Safety incidents" data={chartData} dataKey="safety_incidents" color="#DC2626" />
        </div>
      </div>

      <div className="mb-4"><SafetyForecastCard /></div>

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
        <div className="flex items-center justify-between mb-3">
          <p className="font-heading font-bold">Operator performance</p>
          <div className="flex gap-1" data-testid="op-type-filter">
            {[["", "All"], ["government", "Govt"], ["private", "Private"]].map(([v, l]) => (
              <button key={v} onClick={() => setOpType(v)} className={`text-[11px] px-2 py-0.5 rounded-full ${opType === v ? "bg-tnblue text-white" : "bg-slate-700 text-slate-300"}`} data-testid={`optype-${v || "all"}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          {(perf || []).filter((o) => !opType || o.type === opType).map((o) => (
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

function TrendChart({ title, data, dataKey, color, area }) {
  return (
    <div>
      <p className="text-xs font-semibold text-slate-300 mb-1">{title}</p>
      <ResponsiveContainer width="100%" height={140}>
        {area ? (
          <AreaChart data={data} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
            <defs><linearGradient id={`g-${dataKey}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.5} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} />
            <Tooltip contentStyle={{ background: "#0B0F17", border: "1px solid #1e293b", borderRadius: 8, color: "#fff", fontSize: 12 }} />
            <Area type="monotone" dataKey={dataKey} stroke={color} fill={`url(#g-${dataKey})`} strokeWidth={2} />
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} />
            <Tooltip contentStyle={{ background: "#0B0F17", border: "1px solid #1e293b", borderRadius: 8, color: "#fff", fontSize: 12 }} />
            <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={false} />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function AdminSettings() {
  const { data, isLoading, refetch } = useQuery({ queryKey: ["settings"], queryFn: () => endpoints.adminSettings().then((r) => r.data) });
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  React.useEffect(() => { if (data?.settings) setForm(data.settings); }, [data]);

  const save = async () => {
    setSaving(true);
    try {
      await endpoints.updateSettings({
        seat_hold_seconds: Number(form.seat_hold_seconds),
        refund_sla_hours: Number(form.refund_sla_hours),
        geofence_meters: Number(form.geofence_meters),
        unexpected_stop_minutes: Number(form.unexpected_stop_minutes),
        score_weights: {
          operator: Number(form.score_weights.operator),
          punctuality: Number(form.score_weights.punctuality),
          gps: Number(form.score_weights.gps),
        },
        cancellation_rules: form.cancellation_rules.map((r) => ({ hours_before: Number(r.hours_before), refund_pct: Number(r.refund_pct) })),
      });
      toast.success("Settings saved — applied live across the platform");
      refetch();
    } catch (e) { toast.error(apiError(e).message); } finally { setSaving(false); }
  };
  const reset = async () => { try { await endpoints.resetSettings(); toast.success("Reset to defaults"); refetch(); } catch (e) { toast.error(apiError(e).message); } };

  if (isLoading || !form) return <Shell title="Admin Settings" subtitle="Live platform rules"><Loading /></Shell>;

  const Field = ({ label, value, onChange, hint, testid }) => (
    <label className="block"><span className="text-xs text-slate-400">{label}</span>
      <Input type="number" step="any" value={value} onChange={(e) => onChange(e.target.value)} className="bg-[#0B0F17] border-slate-700 text-white mt-1" data-testid={testid} />
      {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
    </label>
  );

  return (
    <Shell title="Admin Settings" subtitle="Live platform rules · audited"
      actions={<div className="flex gap-2"><Button size="sm" variant="outline" className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800 h-8" onClick={reset} data-testid="reset-settings-btn"><RotateCcw className="h-3.5 w-3.5 mr-1" />Reset</Button><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-8" onClick={save} disabled={saving} data-testid="save-settings-btn"><Save className="h-3.5 w-3.5 mr-1" />Save</Button></div>}>
      <div className="grid md:grid-cols-2 gap-4 max-w-3xl">
        <Card title="Booking">
          <Field label="Seat-hold countdown (seconds)" value={form.seat_hold_seconds} onChange={(v) => setForm({ ...form, seat_hold_seconds: v })} hint="Applies to the next seat hold immediately" testid="set-hold-seconds" />
        </Card>
        <Card title="Journey Reliability Score weights">
          <div className="grid grid-cols-3 gap-2">
            <Field label="Operator" value={form.score_weights.operator} onChange={(v) => setForm({ ...form, score_weights: { ...form.score_weights, operator: v } })} testid="set-w-operator" />
            <Field label="Punctuality" value={form.score_weights.punctuality} onChange={(v) => setForm({ ...form, score_weights: { ...form.score_weights, punctuality: v } })} testid="set-w-punctuality" />
            <Field label="GPS" value={form.score_weights.gps} onChange={(v) => setForm({ ...form, score_weights: { ...form.score_weights, gps: v } })} testid="set-w-gps" />
          </div>
          <p className="text-[10px] text-slate-500 mt-1">Weights are normalised automatically.</p>
        </Card>
        <Card title="Refund & safety thresholds">
          <Field label="Refund SLA (hours)" value={form.refund_sla_hours} onChange={(v) => setForm({ ...form, refund_sla_hours: v })} hint="Overdue refunds auto-escalate to support" testid="set-refund-sla" />
          <Field label="Safety geofence (meters)" value={form.geofence_meters} onChange={(v) => setForm({ ...form, geofence_meters: v })} testid="set-geofence" />
          <Field label="Unexpected-stop review threshold (min)" value={form.unexpected_stop_minutes} onChange={(v) => setForm({ ...form, unexpected_stop_minutes: v })} testid="set-stop-min" />
        </Card>
        <Card title="Cancellation rules (refund %)">
          {form.cancellation_rules.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 mb-2">
              <Field label="Hours before dep." value={r.hours_before} onChange={(v) => setForm({ ...form, cancellation_rules: form.cancellation_rules.map((x, j) => j === i ? { ...x, hours_before: v } : x) })} testid={`set-cxl-hours-${i}`} />
              <Field label="Refund %" value={r.refund_pct} onChange={(v) => setForm({ ...form, cancellation_rules: form.cancellation_rules.map((x, j) => j === i ? { ...x, refund_pct: v } : x) })} testid={`set-cxl-pct-${i}`} />
            </div>
          ))}
        </Card>
      </div>
      <div className="max-w-3xl mt-4"><BoardingSafetyApprovals /></div>
    </Shell>
  );
}

function Card({ title, children }) {
  return <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4"><p className="font-heading font-bold text-sm mb-3">{title}</p>{children}</div>;
}

function SafetyForecastCard() {
  const { data } = useQuery({ queryKey: ["safety-forecast"], queryFn: () => endpoints.safetyForecast().then((r) => r.data) });
  const band = { elevated: "bg-red-500/20 text-red-300", watch: "bg-amber-500/20 text-amber-300", normal: "bg-slate-700 text-slate-300" };
  return (
    <div className="rounded-2xl bg-[#151C2C] border border-amber-900/40 p-4" data-testid="safety-forecast-card">
      <p className="font-heading font-bold mb-1 flex items-center gap-1 text-amber-300"><TrendingUp className="h-4 w-4" />Safety Forecast (advisory)</p>
      <p className="text-[11px] text-slate-500 mb-3">Corridor risk from accumulated incident history — guidance, not an alarm.</p>
      <div className="space-y-1.5">
        {(data?.forecast || []).map((f, i) => (
          <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-slate-800 last:border-0" data-testid="forecast-row">
            <span className="text-slate-300">{f.corridor}</span>
            <span className="flex items-center gap-2">
              <span className="text-slate-400 text-xs">{f.incidents} inc · {f.recent_72h} recent</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full ${band[f.band]}`}>{f.band}{f.trend === "rising" ? " ↑" : ""}</span>
            </span>
          </div>
        ))}
        {(data?.forecast || []).length === 0 && <p className="text-slate-400 text-sm">No incident history yet.</p>}
      </div>
    </div>
  );
}

function OperatorBoardingSafetyCard() {
  const { data } = useQuery({ queryKey: ["op-bps"], queryFn: () => endpoints.operatorBoardingPoints().then((r) => r.data.boarding_points) });
  const [bp, setBp] = useState("");
  const [attrs, setAttrs] = useState({ well_lit: false, cctv: false, staffed: false, women_only_gate: false });
  const toggle = (k) => setAttrs({ ...attrs, [k]: !attrs[k] });
  const submit = async () => {
    if (!bp) return toast.error("Pick a boarding point");
    try { await endpoints.submitBoardingSafety({ boarding_point_id: bp, ...attrs }); toast.success("Submitted for admin approval"); setAttrs({ well_lit: false, cctv: false, staffed: false, women_only_gate: false }); }
    catch (e) { toast.error(apiError(e).message); }
  };
  return (
    <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4 mb-4" data-testid="op-boarding-safety">
      <p className="font-heading font-bold mb-2">Submit boarding-point safety</p>
      <select value={bp} onChange={(e) => setBp(e.target.value)} className="w-full h-9 rounded-md bg-[#0B0F17] border border-slate-700 text-white text-sm px-2 mb-2" data-testid="op-bp-select">
        <option value="">Select boarding point…</option>
        {(data || []).slice(0, 120).map((b) => <option key={b.id} value={b.id}>{b.city} · {b.name}</option>)}
      </select>
      <div className="flex flex-wrap gap-2 mb-2">
        {[["well_lit", "Well-lit"], ["cctv", "CCTV"], ["staffed", "Staffed"], ["women_only_gate", "Women gate"]].map(([k, l]) => (
          <button key={k} onClick={() => toggle(k)} className={`text-xs px-2.5 py-1 rounded-full border ${attrs[k] ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-700 text-slate-300"}`} data-testid={`op-attr-${k}`}>{l}</button>
        ))}
      </div>
      <Button size="sm" className="bg-tnblue hover:bg-blue-800 h-8" onClick={submit} data-testid="op-submit-safety">Submit for approval</Button>
    </div>
  );
}

function BoardingSafetyApprovals() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["bp-pending"], queryFn: () => endpoints.pendingBoardingSafety().then((r) => r.data.submissions) });
  const act = async (id, approve) => {
    try { approve ? await endpoints.approveBoardingSafety(id) : await endpoints.rejectBoardingSafety(id); toast.success(approve ? "Approved & applied live" : "Rejected"); qc.invalidateQueries({ queryKey: ["bp-pending"] }); }
    catch (e) { toast.error(apiError(e).message); }
  };
  return (
    <div className="rounded-2xl bg-[#151C2C] border border-slate-800 p-4" data-testid="bp-approvals">
      <p className="font-heading font-bold text-sm mb-3">Boarding-safety approvals (operator submissions)</p>
      <div className="space-y-2">
        {(data || []).map((s) => (
          <div key={s.id} className="flex items-center justify-between text-sm border-b border-slate-800 pb-2 last:border-0" data-testid="bp-approval-row">
            <div><p className="font-semibold">{s.boarding_point_name}</p><p className="text-[11px] text-slate-400">level {s.safety.safety_level} · by {s.submitted_role}</p></div>
            <div className="flex gap-1">
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-7" onClick={() => act(s.id, true)} data-testid="bp-approve-btn">Approve</Button>
              <Button size="sm" variant="outline" className="border-slate-700 bg-transparent text-slate-300 h-7" onClick={() => act(s.id, false)} data-testid="bp-reject-btn">Reject</Button>
            </div>
          </div>
        ))}
        {(data || []).length === 0 && <p className="text-slate-400 text-sm">No pending submissions.</p>}
      </div>
    </div>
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
      <div className="mb-4"><SafetyForecastCard /></div>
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
