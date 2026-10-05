import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { AppShell } from "../components/AppShell";
import { Loading, ErrorState, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Clock, Smartphone, CreditCard, Building2, ShieldCheck, AlertTriangle, Loader2, LifeBuoy } from "lucide-react";

const METHODS = [["upi", "UPI", Smartphone], ["card", "Card", CreditCard], ["netbanking", "Net Banking", Building2]];
const SCENARIOS = [
  ["success", "Success"], ["pending", "Success → Booking Pending (Rescue)"],
  ["timeout", "Payment Timeout (Unknown)"], ["fail", "Payment Failed"], ["duplicate", "Duplicate Payment"],
];

export default function Checkout() {
  const { holdId } = useParams();
  const nav = useNavigate();
  const [method, setMethod] = useState("upi");
  const [scenario, setScenario] = useState("success");
  const [paying, setPaying] = useState(false);
  const [recovery, setRecovery] = useState(null);
  const [payment, setPayment] = useState(null);
  const [left, setLeft] = useState(null);

  const { data: hold, isLoading, error } = useQuery({ queryKey: ["hold", holdId], queryFn: () => endpoints.getHold(holdId).then((r) => r.data.hold), retry: false });

  useEffect(() => {
    if (!hold?.expires_at) return;
    const tick = () => {
      const s = Math.max(0, Math.floor((new Date(hold.expires_at) - new Date()) / 1000));
      setLeft(s);
      if (s === 0) toast.error("Seat hold expired");
    };
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv);
  }, [hold]);

  const pay = async () => {
    setPaying(true); setRecovery(null);
    try {
      const r = await endpoints.pay({ hold_id: holdId, method, scenario });
      setPayment(r.data.payment);
      if (r.data.booking) { toast.success("Booking confirmed!"); nav(`/ticket/${r.data.booking.id}`); return; }
      // payment didn't yield a booking -> show recovery
      if (r.data.payment.state === "failed") toast.error("Payment failed. Try again.");
      else toast.warning("Payment needs recovery. Run Payment Rescue.");
    } catch (e) { const er = apiError(e); toast.error(er.message); if (er.code === "SEAT_HOLD_EXPIRED") nav(-1); }
    finally { setPaying(false); }
  };

  const runRecovery = async () => {
    setPaying(true);
    try {
      const r = await endpoints.recover(payment.id);
      setRecovery(r.data);
      if (r.data.booking) { toast.success(`Payment Rescue: ${r.data.reconciliation.action}`); setTimeout(() => nav(`/ticket/${r.data.booking.id}`), 1200); }
      else toast.info(`Rescue result: ${r.data.reconciliation.action}`);
    } catch (e) { toast.error(apiError(e).message); }
    finally { setPaying(false); }
  };

  if (isLoading) return <AppShell><Loading /></AppShell>;
  if (error) return <AppShell><ErrorState error={apiError(error)} onRetry={() => nav(-1)} /></AppShell>;

  const mm = String(Math.floor((left || 0) / 60)).padStart(2, "0");
  const ss = String((left || 0) % 60).padStart(2, "0");

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6 space-y-4">
        <div className={`rounded-xl p-3 flex items-center justify-between ${left > 60 ? "bg-tnbluelight" : "bg-sosbg"}`} data-testid="seat-hold-timer">
          <div className="flex items-center gap-2"><Clock className={`h-5 w-5 ${left > 60 ? "text-tnblue" : "text-sos"}`} /><div><p className="text-xs text-muted-foreground">Seats held — expires in</p><p className="font-heading font-extrabold text-lg">{mm}:{ss}</p></div></div>
          <p className="text-xs text-muted-foreground">{hold.seat_nos.join(", ")}</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="font-heading font-bold text-sm mb-3">Payment — sandbox simulator</p>
          <div className="flex items-center gap-2 text-[11px] text-emerald2 bg-emeraldbg rounded-lg px-2 py-1.5 mb-3"><ShieldCheck className="h-3.5 w-3.5" />No CVV / UPI PIN stored · PCI-safe sandbox</div>

          <p className="text-xs font-semibold text-muted-foreground mb-1">Method</p>
          <div className="grid grid-cols-3 gap-2 mb-3">
            {METHODS.map(([v, l, Icon]) => (
              <button key={v} onClick={() => setMethod(v)} className={`rounded-xl border p-2 flex flex-col items-center gap-1 text-xs font-semibold ${method === v ? "border-tnblue bg-tnbluelight" : "border-border"}`} data-testid={`pay-method-${v}`}>
                <Icon className="h-4 w-4" />{l}
              </button>
            ))}
          </div>

          <p className="text-xs font-semibold text-muted-foreground mb-1">Demo outcome</p>
          <select value={scenario} onChange={(e) => setScenario(e.target.value)} className="w-full h-10 rounded-md border border-input px-3 text-sm bg-background mb-3" data-testid="pay-scenario">
            {SCENARIOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>

          <div className="flex items-center justify-between border-t border-border pt-3">
            <p className="text-sm text-muted-foreground">Amount</p>
            <p className="font-heading font-extrabold text-xl text-tnblue">{rupee(hold.amount)}</p>
          </div>
        </div>

        {payment && !recovery && payment.state !== "success" && (
          <div className="rounded-xl border border-gold/40 bg-amber-50 p-3" data-testid="recovery-panel">
            <p className="font-bold text-sm flex items-center gap-1 text-gold"><AlertTriangle className="h-4 w-4" />Payment state: {payment.state}</p>
            <p className="text-xs text-muted-foreground mt-1">Your money is safe. The deterministic Payment Rescue service will reconcile gateway ↔ booking ↔ seat hold and either confirm your booking or initiate a refund.</p>
            {payment.state !== "failed" && <Button onClick={runRecovery} disabled={paying} className="w-full mt-2 bg-gold hover:bg-saffron" data-testid="run-recovery-btn"><LifeBuoy className="h-4 w-4 mr-1" />Run Payment Rescue</Button>}
          </div>
        )}

        {recovery && (
          <div className="rounded-xl border border-border bg-card p-3" data-testid="recovery-result">
            <p className="font-bold text-sm mb-2">Payment Rescue — {recovery.reconciliation.action}</p>
            <ol className="text-xs text-muted-foreground space-y-1">
              {recovery.reconciliation.steps.map((s, i) => <li key={i}>→ {s.step}: <b>{s.result}</b></li>)}
            </ol>
            {!recovery.booking && <p className="text-xs text-emerald2 mt-2">A refund has been initiated where applicable — track it under Trips → Refunds.</p>}
          </div>
        )}

        {!payment || payment.state === "failed" ? (
          <Button onClick={pay} disabled={paying || left === 0} className="w-full h-12 text-base bg-gold hover:bg-saffron font-bold" data-testid="pay-now-btn">
            {paying ? <Loader2 className="h-5 w-5 animate-spin" /> : `Pay ${rupee(hold.amount)}`}
          </Button>
        ) : null}
      </div>
    </AppShell>
  );
}
