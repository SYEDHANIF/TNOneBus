import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AppShell } from "../components/AppShell";
import { Loading, EmptyState, fmtTime, fmtDate, rupee, StatusPill } from "../components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Ticket as TicketIcon, Radar, XCircle, RefreshCw, IndianRupee } from "lucide-react";

const BK_STATES = { confirmed: { label: "Confirmed", cls: "bg-emeraldbg text-emerald2", dot: "bg-emerald2" }, completed: { label: "Completed", cls: "bg-secondary text-muted-foreground" }, cancelled: { label: "Cancelled", cls: "bg-sosbg text-sos" } };
const RF_STATES = { initiated: { label: "Initiated", cls: "bg-amber-50 text-gold" }, processing: { label: "Processing", cls: "bg-tnbluelight text-tnblue" }, completed: { label: "Completed", cls: "bg-emeraldbg text-emerald2" } };

export default function MyTrips() {
  const nav = useNavigate();
  const { t } = useI18n();
  const qc = useQueryClient();
  const [tab, setTab] = useState("bookings");
  const [cancelFor, setCancelFor] = useState(null);
  const [quote, setQuote] = useState(null);

  const { data: bookings, isLoading } = useQuery({ queryKey: ["bookings"], queryFn: () => endpoints.bookings().then((r) => r.data.bookings) });
  const { data: refunds } = useQuery({ queryKey: ["refunds"], queryFn: () => endpoints.refunds().then((r) => r.data.refunds) });

  const openCancel = async (b) => {
    try { const r = await endpoints.cancelQuote(b.id); setQuote(r.data); setCancelFor(b); }
    catch (e) { toast.error(apiError(e).message); }
  };
  const confirmCancel = async () => {
    try { await endpoints.cancel(cancelFor.id); toast.success(`Cancelled. Refund ${rupee(quote.refund_amount)} initiated.`); setCancelFor(null); qc.invalidateQueries(); }
    catch (e) { toast.error(apiError(e).message); }
  };
  const advance = async (id) => { try { await endpoints.advanceRefund(id); qc.invalidateQueries({ queryKey: ["refunds"] }); toast.success("Refund advanced"); } catch (e) { toast.error(apiError(e).message); } };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6">
        <h2 className="font-heading font-extrabold text-xl mb-3">{t("myTrips")}</h2>
        <div className="flex bg-secondary rounded-xl p-1 mb-4">
          {[["bookings", t("trips")], ["refunds", t("refund")]].map(([v, l]) => (
            <button key={v} onClick={() => setTab(v)} className={`flex-1 py-2 rounded-lg text-sm font-semibold ${tab === v ? "bg-background shadow" : "text-muted-foreground"}`} data-testid={`trips-tab-${v}`}>{l}</button>
          ))}
        </div>

        {tab === "bookings" && (
          isLoading ? <Loading /> : (bookings || []).length === 0 ? <EmptyState title="No trips yet" hint="Search and book your first journey." icon={TicketIcon} action={<Button className="mt-4" onClick={() => nav("/")}>Search buses</Button>} /> : (
            <div className="space-y-3">
              {bookings.map((b) => (
                <div key={b.id} className="rounded-2xl border border-border bg-card p-4" data-testid="booking-card">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-heading font-bold text-sm">{b.origin} → {b.destination}</span>
                    <StatusPill status={b.booking_state} map={BK_STATES} />
                  </div>
                  <p className="text-xs text-muted-foreground">{b.operator_name} · {fmtDate(b.departure)} {fmtTime(b.departure)} · Seats {b.seats.join(", ")}</p>
                  <p className="text-xs text-muted-foreground">PNR <span className="font-mono font-semibold text-foreground">{b.pnr}</span> · {rupee(b.amount)}</p>
                  <div className="flex gap-2 mt-3">
                    <Button size="sm" variant="outline" onClick={() => nav(`/ticket/${b.id}`)} data-testid="view-ticket-btn">Ticket</Button>
                    {b.booking_state === "confirmed" && <Button size="sm" variant="outline" onClick={() => nav(`/track/${b.trip_id}`)} data-testid="track-booking-btn"><Radar className="h-3.5 w-3.5 mr-1" />Track</Button>}
                    {b.booking_state === "confirmed" && <Button size="sm" variant="ghost" className="text-sos" onClick={() => openCancel(b)} data-testid="cancel-booking-btn"><XCircle className="h-3.5 w-3.5 mr-1" />Cancel</Button>}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === "refunds" && (
          (refunds || []).length === 0 ? <EmptyState title="No refunds" hint="Cancellations and payment rescues appear here." icon={IndianRupee} /> : (
            <div className="space-y-3">
              <div className="rounded-xl bg-tnbluelight border border-tnblue/20 p-3 text-xs text-muted-foreground" data-testid="refund-assistant-note">
                <span className="font-semibold text-tnblue">Refund Assistant</span> — we track each refund against its promised time. If one runs late, we auto-raise a support case so a human picks it up. Ask "Where is my refund?" anytime.
              </div>
              {refunds.map((r) => {
                const stages = ["initiated", "processing", "completed"];
                const idx = r.stage_index ?? stages.indexOf(r.state);
                return (
                  <div key={r.id} className="rounded-2xl border border-border bg-card p-4" data-testid="refund-card">
                    <div className="flex items-center justify-between">
                      <span className="font-heading font-bold text-lg text-tnblue">{rupee(r.amount)}</span>
                      <div className="flex items-center gap-1.5">
                        {r.escalated && <span className="text-[10px] font-bold bg-sosbg text-sos px-2 py-0.5 rounded-full" data-testid="refund-escalated">Escalated</span>}
                        {r.overdue && !r.escalated && <span className="text-[10px] font-bold bg-amber-50 text-gold px-2 py-0.5 rounded-full" data-testid="refund-overdue">Overdue</span>}
                        <StatusPill status={r.state} map={RF_STATES} />
                      </div>
                    </div>
                    {/* stage progress */}
                    <div className="flex items-center gap-1 mt-3" aria-label={`Refund stage ${r.state}`}>
                      {stages.map((s, i) => (
                        <React.Fragment key={s}>
                          <div className={`h-6 px-2 rounded-full text-[10px] font-semibold flex items-center ${i <= idx ? "bg-emerald2 text-white" : "bg-secondary text-muted-foreground"}`}>{s}</div>
                          {i < 2 && <div className={`h-0.5 flex-1 ${i < idx ? "bg-emerald2" : "bg-secondary"}`} />}
                        </React.Fragment>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">
                      {r.refund_type === "partial" && <span className="font-semibold text-gold mr-1">Partial</span>}
                      Reason: {r.reason} · Promised by {r.promised_by ? fmtDate(r.promised_by) : "—"} · {r.on_time ? "on time" : "late"}
                    </p>
                    {(r.breakdown || []).length > 0 && (
                      <div className="mt-2 rounded-lg bg-secondary/60 p-2 space-y-0.5" data-testid="refund-breakdown">
                        {r.breakdown.map((b, i) => (
                          <div key={i} className="flex justify-between text-[11px]"><span className="text-muted-foreground">{b.label}</span><span className={b.amount < 0 ? "text-sos" : "font-semibold"}>{rupee(b.amount)}</span></div>
                        ))}
                      </div>
                    )}
                    {r.state !== "completed" && <Button size="sm" variant="outline" className="mt-2" onClick={() => advance(r.id)} data-testid="advance-refund-btn"><RefreshCw className="h-3.5 w-3.5 mr-1" />Advance status</Button>}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      <Dialog open={!!cancelFor} onOpenChange={() => setCancelFor(null)}>
        <DialogContent data-testid="cancel-dialog">
          <DialogHeader><DialogTitle>Cancel booking?</DialogTitle></DialogHeader>
          {quote && (
            <div className="text-sm space-y-1">
              <Line label="Amount paid" value={rupee(quote.amount_paid)} />
              <Line label="Hours before departure" value={quote.hours_before_departure} />
              <Line label="Refund %" value={`${quote.refund_pct}%`} />
              <Line label="Cancellation fee" value={rupee(quote.cancellation_fee)} />
              <div className="border-t pt-1 mt-1"><Line label="You get back" value={<b className="text-emerald2">{rupee(quote.refund_amount)}</b>} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelFor(null)} data-testid="cancel-abort-btn">Keep booking</Button>
            <Button className="bg-sos hover:bg-red-700" onClick={confirmCancel} data-testid="cancel-confirm-btn">Confirm cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
const Line = ({ label, value }) => <div className="flex justify-between"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{value}</span></div>;
