import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { AppShell } from "../components/AppShell";
import { Loading, ErrorState, BoardingSafety, fmtTime, fmtDate, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CheckCircle2, MapPin, Radar, Share2, Download, Armchair } from "lucide-react";

// Lightweight QR stand-in (deterministic dot grid from payload) — no external lib.
function QRBlock({ payload }) {
  let h = 0; for (let i = 0; i < payload.length; i++) h = (h * 31 + payload.charCodeAt(i)) >>> 0;
  const cells = []; let seed = h;
  for (let i = 0; i < 169; i++) { seed = (seed * 1103515245 + 12345) >>> 0; cells.push((seed >> 16) & 1); }
  return (
    <div className="bg-white p-2 rounded-xl border border-border inline-block" data-testid="ticket-qr">
      <div className="grid" style={{ gridTemplateColumns: "repeat(13, 1fr)", width: 130, height: 130 }}>
        {cells.map((c, i) => <div key={i} style={{ background: c ? "#0F172A" : "#fff" }} />)}
      </div>
    </div>
  );
}

export default function Ticket() {
  const { bookingId } = useParams();
  const nav = useNavigate();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["ticket", bookingId], queryFn: () => endpoints.ticket(bookingId).then((r) => r.data) });

  if (isLoading) return <AppShell><Loading /></AppShell>;
  if (error) return <AppShell><ErrorState error={apiError(error)} onRetry={refetch} /></AppShell>;

  const { ticket, booking } = data;
  const share = async () => {
    try { const r = await endpoints.share({ trip_id: booking.trip_id, booking_id: booking.id, minutes: 120 });
      const url = window.location.origin + r.data.share_path;
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.success("Secure trip link copied (expires in 2h)");
    } catch (e) { toast.error(apiError(e).message); }
  };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6">
        <div className="flex flex-col items-center text-center mb-4">
          <div className="h-14 w-14 rounded-full bg-emeraldbg flex items-center justify-center mb-2"><CheckCircle2 className="h-8 w-8 text-emerald2" /></div>
          <p className="font-heading font-extrabold text-xl">Booking Confirmed</p>
          <p className="text-sm text-muted-foreground">PNR <span className="font-mono font-bold text-foreground">{booking.pnr}</span></p>
        </div>

        <div className="rounded-2xl border border-border bg-card overflow-hidden" data-testid="digital-ticket">
          <div className="app-gradient text-white p-4">
            <p className="text-xs text-white/70">{booking.operator_name} · {booking.layout_label_en}</p>
            <div className="flex items-center justify-between mt-2">
              <div><p className="font-heading font-extrabold text-xl">{fmtTime(booking.departure)}</p><p className="text-xs text-white/70">{booking.origin}</p></div>
              <div className="text-center text-[10px] text-white/70">{fmtDate(booking.departure)}<div className="w-12 h-px bg-white/30 my-1" /></div>
              <div className="text-right"><p className="font-heading font-extrabold text-xl">{fmtTime(booking.arrival)}</p><p className="text-xs text-white/70">{booking.destination}</p></div>
            </div>
          </div>
          <div className="p-4 flex items-center gap-4">
            <QRBlock payload={ticket?.qr_payload || booking.pnr} />
            <div className="text-xs space-y-1.5 flex-1">
              <Row icon={Armchair} label="Seats" value={booking.seats.join(", ")} />
              <Row icon={MapPin} label="Boarding" value={booking.boarding_point?.name || "—"} />
              {booking.boarding_point?.safety && <div className="pt-0.5"><BoardingSafety safety={booking.boarding_point.safety} compact /></div>}
              <div className="pt-1 border-t border-border"><p className="text-muted-foreground">Fare paid</p><p className="font-heading font-extrabold text-lg text-tnblue">{rupee(booking.amount)}</p></div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <Button onClick={() => nav(`/track/${booking.trip_id}`)} className="h-11" data-testid="ticket-track-btn"><Radar className="h-4 w-4 mr-1" />Track Bus</Button>
          <Button variant="outline" onClick={share} className="h-11" data-testid="ticket-share-btn"><Share2 className="h-4 w-4 mr-1" />Share Trip</Button>
        </div>
        <Button variant="ghost" onClick={() => window.print()} className="w-full mt-2 text-muted-foreground" data-testid="ticket-print-btn"><Download className="h-4 w-4 mr-1" />Save / Print (offline)</Button>
        <Button variant="link" onClick={() => nav("/trips")} className="w-full" data-testid="ticket-mytrips-btn">Go to My Trips</Button>
      </div>
    </AppShell>
  );
}

const Row = ({ icon: Icon, label, value }) => (
  <div className="flex items-center gap-2"><Icon className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-muted-foreground">{label}:</span><span className="font-semibold">{value}</span></div>
);
