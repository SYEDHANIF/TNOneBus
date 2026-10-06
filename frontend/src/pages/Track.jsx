import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AppShell } from "../components/AppShell";
import { LiveMap } from "../components/LiveMap";
import { Loading, EmptyState, ErrorState, BoardingSafety, fmtTime, ERROR_COPY } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Radar, Gauge, Clock, Navigation2, Shield, Share2, Siren, Sparkles, MapPin, Play, AlertTriangle, CheckCircle2 } from "lucide-react";

export default function Track() {
  const { tripId } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();

  const { data: bookings } = useQuery({ queryKey: ["bookings", "confirmed"], queryFn: () => endpoints.bookings("confirmed").then((r) => r.data.bookings) });
  const activeTrip = tripId || bookings?.[0]?.trip_id;

  if (!activeTrip) return <AppShell><EmptyState title="No active journey" hint="Book a trip to start live tracking and Journey Mode." icon={Radar} action={<Button className="mt-4" onClick={() => nav("/")}>Find a bus</Button>} /></AppShell>;
  return <AppShell><TrackInner tripId={activeTrip} /></AppShell>;
}

function TrackInner({ tripId }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [tracking, setTracking] = useState(null);
  const [eta, setEta] = useState(null);
  const [err, setErr] = useState(null);
  const [sosBusy, setSosBusy] = useState(false);
  const [sjActive, setSjActive] = useState(null);

  const load = async () => {
    try {
      const [tr, et] = await Promise.all([endpoints.tracking(tripId), endpoints.eta(tripId)]);
      setTracking(tr.data); setEta(et.data); setErr(null);
    } catch (e) { setErr(apiError(e)); }
  };
  useEffect(() => { load(); const iv = setInterval(load, 6000); return () => clearInterval(iv); }, [tripId]);
  useEffect(() => { endpoints.activeSafeJourney().then((r) => setSjActive(r.data.safe_journey)).catch(() => {}); }, []);

  const tick = async () => { try { await endpoints.tick(tripId); load(); toast.success("Bus moved"); } catch (e) { toast.error(apiError(e).message); } };

  const sos = async (silent) => {
    setSosBusy(true);
    try {
      await endpoints.sos({ trip_id: tripId, location: tracking?.position ? { lat: tracking.position[0], lon: tracking.position[1] } : null, silent });
      toast.success(silent ? "Silent alert sent to Safety Ops & contacts" : "SOS sent! Safety Operations & trusted contacts alerted.");
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    } catch (e) { toast.error(apiError(e).message); }
    finally { setSosBusy(false); }
  };

  const share = async () => {
    try { const r = await endpoints.share({ trip_id: tripId, minutes: 120 }); const url = window.location.origin + r.data.share_path;
      await navigator.clipboard?.writeText(url).catch(() => {}); toast.success("Secure link copied (expires 2h, revocable)"); }
    catch (e) { toast.error(apiError(e).message); }
  };

  const reportDeviation = async () => {
    try { const r = await endpoints.anomaly({ trip_id: tripId, kind: "route_deviation", deviation_meters: 1200 });
      toast(r.data.advisory_only ? "Logged as advisory (not flagged dangerous)" : "Flagged for Safety Ops review"); }
    catch (e) { toast.error(apiError(e).message); }
  };

  if (!tracking && !err) return <Loading />;

  return (
    <div className="px-4 pt-4 pb-6 space-y-4">
      {/* Journey Mode banner */}
      <div className="rounded-2xl app-gradient text-white p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" /><p className="font-heading font-bold text-sm">{t("journeyMode")}</p></div>
          {sjActive && <span className="text-[10px] bg-emerald-500/30 text-emerald-100 px-2 py-0.5 rounded-full">{t("safeJourney")} ON</span>}
        </div>
        <p className="text-xs text-white/70 mt-1">Live bus status & boarding navigation</p>
      </div>

      {err ? <ErrorState error={err} onRetry={load} /> : (
        <>
          <LiveMap tracking={tracking} />

          <div className="grid grid-cols-3 gap-2">
            <Stat icon={Gauge} label="Speed" value={tracking.speed_kmph ? `${tracking.speed_kmph} km/h` : "—"} />
            <Stat icon={Navigation2} label="Progress" value={`${Math.round((tracking.progress || 0) * 100)}%`} />
            <Stat icon={Clock} label="Delay" value={tracking.delay_minutes ? `+${tracking.delay_minutes}m` : "On time"} />
          </div>

          {/* ETA */}
          <div className="rounded-xl border border-border bg-card p-3" data-testid="eta-panel">
            <p className="text-xs font-bold flex items-center gap-1 mb-1"><Clock className="h-3.5 w-3.5 text-tnblue" />{t("eta")}</p>
            {eta?.eta_available ? (
              <div className="flex items-center justify-between">
                <div><p className="font-heading font-extrabold text-xl">{eta.eta_minutes} min</p><p className="text-[11px] text-muted-foreground">{eta.remaining_km} km left · {eta.stale ? "stale GPS" : `${eta.confidence} confidence`} · <span className="italic">estimated</span></p></div>
                <span className="text-xs text-muted-foreground">arr ~{fmtTime(eta.eta_time)}</span>
              </div>
            ) : <p className="text-sm text-amber-600">{ERROR_COPY[eta?.reason] || "Live ETA unavailable"} · scheduled {fmtTime(eta?.scheduled_arrival)}</p>}
          </div>

          {/* Boarding navigation */}
          {tracking.boarding_points?.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-3" data-testid="boarding-nav">
              <p className="text-xs font-bold flex items-center gap-1 mb-1"><MapPin className="h-3.5 w-3.5 text-gold" />Boarding navigation</p>
              <p className="text-sm font-semibold">{tracking.boarding_points[0].name}</p>
              {tracking.boarding_points[0].safety && <div className="mt-1"><BoardingSafety safety={tracking.boarding_points[0].safety} /></div>}
              <p className="text-[11px] text-muted-foreground mt-1">Geofence arrival alerts active · walk directions shown on arrival</p>
            </div>
          )}

          <Button variant="outline" onClick={tick} className="w-full" data-testid="sim-gps-btn"><Play className="h-4 w-4 mr-1" />Simulate GPS movement</Button>

          {/* Journey Mode actions: Safe Journey, Share, SOS, Ask AI */}
          <div className="grid grid-cols-2 gap-3">
            <Button onClick={() => nav("/safety")} className="h-14 bg-emerald2 hover:bg-emerald-700 flex-col gap-0.5" data-testid="jm-safe-journey"><Shield className="h-5 w-5" /><span className="text-xs">{t("safeJourney")}</span></Button>
            <Button onClick={share} variant="outline" className="h-14 flex-col gap-0.5" data-testid="jm-share"><Share2 className="h-5 w-5" /><span className="text-xs">{t("shareTrip")}</span></Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Button onClick={() => sos(true)} disabled={sosBusy} variant="outline" className="h-12 flex-col gap-0.5 border-gold text-gold" data-testid="jm-silent"><AlertTriangle className="h-4 w-4" /><span className="text-xs">{t("silentAlert")}</span></Button>
            <Button onClick={() => sos(false)} disabled={sosBusy} className="h-12 bg-sos hover:bg-red-700 flex-col gap-0.5 sos-pulse" data-testid="jm-sos"><Siren className="h-4 w-4" /><span className="text-xs">{t("sos")}</span></Button>
          </div>
          <Button variant="ghost" onClick={reportDeviation} className="w-full text-muted-foreground text-xs" data-testid="report-deviation-btn">Report route deviation (demo)</Button>
        </>
      )}
    </div>
  );
}

const Stat = ({ icon: Icon, label, value }) => (
  <div className="rounded-xl border border-border bg-card p-2.5 text-center"><Icon className="h-4 w-4 mx-auto text-tnblue mb-1" /><p className="font-heading font-bold text-sm">{value}</p><p className="text-[10px] text-muted-foreground">{label}</p></div>
);
