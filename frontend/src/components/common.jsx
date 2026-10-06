import React from "react";
import { Loader2, AlertTriangle, Inbox, RefreshCw, Lightbulb, Video, UserCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export const ERROR_COPY = {
  OPERATOR_UNAVAILABLE: "This operator is temporarily unavailable.",
  INVENTORY_UNAVAILABLE: "Seat inventory is temporarily unavailable.",
  SEAT_UNAVAILABLE: "That seat was just taken. Please pick another.",
  SEAT_HOLD_EXPIRED: "Your seat hold expired. Please select seats again.",
  PAYMENT_TIMEOUT: "Payment timed out. We'll verify and recover automatically.",
  BOOKING_TIMEOUT: "Booking is taking longer than usual. Running recovery…",
  GPS_OFFLINE: "GPS is offline for this bus. Showing scheduled info.",
  GPS_STALE: "GPS signal is stale — last known position shown.",
  AI_UNAVAILABLE: "The AI assistant is temporarily unavailable.",
  MAP_UNAVAILABLE: "The live map is temporarily unavailable.",
  NETWORK_OFFLINE: "You appear to be offline. Check your connection.",
  SAFETY_ADAPTER_UNAVAILABLE: "Safety service is temporarily unavailable — your alert is queued.",
};

export function Loading({ label = "Loading…" }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3" data-testid="loading-state" role="status" aria-live="polite">
      <Loader2 className="h-7 w-7 animate-spin text-tnblue" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title, hint, icon: Icon = Inbox, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center px-6" data-testid="empty-state">
      <div className="h-14 w-14 rounded-2xl bg-secondary flex items-center justify-center mb-4">
        <Icon className="h-7 w-7 text-muted-foreground" />
      </div>
      <p className="font-heading font-semibold text-base">{title}</p>
      {hint && <p className="text-sm text-muted-foreground mt-1 max-w-xs">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const msg = error?.message || ERROR_COPY[error?.code] || "Something went wrong.";
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center px-6" data-testid="error-state" role="alert">
      <div className="h-14 w-14 rounded-2xl bg-sosbg flex items-center justify-center mb-4">
        <AlertTriangle className="h-7 w-7 text-sos" />
      </div>
      <p className="font-heading font-semibold text-base text-sos">{error?.code || "ERROR"}</p>
      <p className="text-sm text-muted-foreground mt-1 max-w-xs">{msg}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry} data-testid="error-retry-btn">
          <RefreshCw className="h-4 w-4 mr-2" /> Retry
        </Button>
      )}
    </div>
  );
}

export function ScoreBadge({ score, band, size = "md" }) {
  const color = band === "high" ? "bg-emeraldbg text-emerald2 border-emerald2/30"
    : band === "medium" ? "bg-amber-50 text-gold border-gold/30"
    : "bg-sosbg text-sos border-sos/30";
  const s = size === "sm" ? "text-xs px-2 py-0.5" : "text-sm px-2.5 py-1";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold ${color} ${s}`} data-testid="journey-score-badge">
      <span className="font-mono">{score}</span>
      <span className="opacity-80">{band === "high" ? "Reliable" : band === "medium" ? "Fair" : "Watch"}</span>
    </span>
  );
}

export function OperatorTag({ type, demo }) {
  const gov = type === "government";
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${gov ? "bg-tnbluelight text-tnblue" : "bg-secondary text-muted-foreground"}`}>
      {gov ? "Govt" : "Private"}{demo ? " · Demo" : ""}
    </span>
  );
}

export function StatusPill({ status, map = {} }) {
  const cfg = map[status] || { label: status, cls: "bg-secondary text-foreground" };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.cls}`} data-testid={`status-${status}`}>
      {cfg.dot && <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />}{cfg.label}
    </span>
  );
}

export function BoardingSafety({ safety, compact }) {
  if (!safety) return null;
  const level = safety.safety_level;
  const color = level === "high" ? "bg-emeraldbg text-emerald2 border-emerald2/30"
    : level === "moderate" ? "bg-amber-50 text-gold border-gold/30" : "bg-secondary text-muted-foreground border-border";
  const items = [];
  if (safety.well_lit) items.push(["Well-lit", Lightbulb]);
  if (safety.cctv) items.push(["CCTV", Video]);
  if (safety.staffed) items.push(["Staffed", UserCheck]);
  if (safety.women_only_gate) items.push(["Women gate", ShieldCheck]);
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="boarding-safety">
      <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full border ${color}`}>
        {level === "high" ? "Safer" : level === "moderate" ? "Moderate" : "Basic"}
      </span>
      {items.map(([label, Icon]) => (
        <span key={label} className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
          <Icon className="h-3 w-3" />{!compact && label}
        </span>
      ))}
    </div>
  );
}

export function fmtTime(iso) {
  try { return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }); } catch { return "--"; }
}
export function fmtDate(iso) {
  try { return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", weekday: "short" }); } catch { return "--"; }
}
export function fmtDur(min) { const h = Math.floor(min / 60); const m = min % 60; return `${h}h ${m}m`; }
export function rupee(n) { return "₹" + Number(n || 0).toLocaleString("en-IN"); }
