import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AppShell } from "../components/AppShell";
import { SeatMap } from "../components/SeatMap";
import { Loading, ErrorState, ScoreBadge, OperatorTag, BoardingSafety, fmtTime, fmtDate, fmtDur, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Sparkles, Snowflake, Wifi, BatteryCharging, Droplet, ShieldCheck, Info, ArrowLeft, Wand2, MapPin } from "lucide-react";

export default function TripDetails() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const [selected, setSelected] = useState([]);
  const [step, setStep] = useState("seats"); // seats | passengers
  const [passengers, setPassengers] = useState([]);
  const [advice, setAdvice] = useState(null);
  const [holding, setHolding] = useState(false);
  const [boardingId, setBoardingId] = useState(null);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["trip", id], queryFn: () => endpoints.trip(id).then((r) => r.data.trip) });

  const getAdvice = async (prefer) => {
    try { const r = await endpoints.seatAdvice(id, prefer, false); setAdvice(r.data.advice); }
    catch (e) { toast.error(apiError(e).message); }
  };

  const toSelect = (list) => {
    setSelected(list);
    setPassengers(list.map((sn, i) => passengers[i] ? { ...passengers[i], seat_no: sn } : { name: "", age: "", gender: "female", seat_no: sn }));
  };

  const hold = async () => {
    if (selected.length === 0) return toast.error("Select at least one seat");
    if (passengers.some((p) => !p.name || !p.age)) return toast.error("Fill all passenger details");
    setHolding(true);
    try {
      const r = await endpoints.createHold({ trip_id: id, seat_nos: selected, passengers, boarding_point_id: boardingId });
      nav(`/checkout/${r.data.hold.id}`);
    } catch (e) { toast.error(apiError(e).message); refetch(); setStep("seats"); }
    finally { setHolding(false); }
  };

  if (isLoading) return <AppShell><Loading /></AppShell>;
  if (error) return <AppShell><ErrorState error={apiError(error)} onRetry={refetch} /></AppShell>;

  const trip = data;
  const total = trip.seats.filter((s) => selected.includes(s.seat_no)).reduce((a, s) => a + s.fare, 0);
  const amenityIcon = { wifi: Wifi, charging: BatteryCharging, water: Droplet, cctv: ShieldCheck, emergency_contact: ShieldCheck, women_conductor: ShieldCheck, blanket: Info };

  return (
    <AppShell>
      <div className="px-4 pt-3 pb-40">
        <button onClick={() => nav(-1)} className="flex items-center gap-1 text-sm text-muted-foreground mb-2" data-testid="back-btn"><ArrowLeft className="h-4 w-4" />Back</button>

        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2"><span className="font-heading font-extrabold">{trip.operator_name}</span><OperatorTag type={trip.operator_type} demo={trip.is_synthetic_demo} /></div>
            <ScoreBadge score={trip.journey_score.score} band={trip.journey_score.band} size="sm" />
          </div>
          <div className="flex items-center justify-between mt-3">
            <div><p className="font-heading font-extrabold text-xl">{fmtTime(trip.departure)}</p><p className="text-xs text-muted-foreground">{trip.origin}</p></div>
            <div className="text-center text-xs text-muted-foreground"><p>{fmtDur(trip.duration_minutes)}</p><div className="w-16 h-px bg-border my-1" /><p>{fmtDate(trip.departure)}</p></div>
            <div className="text-right"><p className="font-heading font-extrabold text-xl">{fmtTime(trip.arrival)}</p><p className="text-xs text-muted-foreground">{trip.destination}</p></div>
          </div>
          <div className="flex items-center gap-2 mt-3 text-xs">
            <span className="inline-flex items-center gap-1 bg-secondary px-2 py-1 rounded-full">{trip.is_ac && <Snowflake className="h-3 w-3" />}{trip.layout_label_en}</span>
            {(trip.amenities || []).slice(0, 4).map((a) => { const I = amenityIcon[a] || Info; return <span key={a} className="inline-flex items-center gap-1 bg-secondary px-2 py-1 rounded-full"><I className="h-3 w-3" />{a}</span>; })}
          </div>
        </div>

        {/* Journey score explain */}
        <div className="mt-3 rounded-xl bg-tnbluelight border border-tnblue/20 p-3">
          <p className="text-xs font-bold text-tnblue flex items-center gap-1 mb-1"><Info className="h-3.5 w-3.5" />Journey Reliability — {trip.journey_score.score}/100</p>
          <ul className="text-xs text-muted-foreground space-y-0.5">{trip.journey_score.reasons.map((r, i) => <li key={i}>• {r}</li>)}</ul>
        </div>

        {step === "seats" && (
          <>
            {/* Boarding point with safety intelligence */}
            {trip.boarding_points?.length > 0 && (
              <div className="mt-4 rounded-xl border border-border bg-card p-3" data-testid="boarding-picker">
                <p className="font-heading font-bold text-sm flex items-center gap-1 mb-1"><MapPin className="h-4 w-4 text-tnblue" />Boarding point <span className="text-[10px] font-normal text-muted-foreground">(safety info · demo)</span></p>
                <div className="space-y-2 mt-2">
                  {trip.boarding_points.map((b, i) => {
                    const active = (boardingId || trip.boarding_points[0].id) === b.id;
                    return (
                      <button key={b.id} onClick={() => setBoardingId(b.id)} className={`w-full text-left rounded-lg border p-2.5 ${active ? "border-tnblue bg-tnbluelight" : "border-border"}`} data-testid={`boarding-opt-${i}`}>
                        <div className="flex items-center justify-between"><span className="text-sm font-semibold">{b.name}</span>{active && <span className="text-[10px] font-bold text-tnblue">Selected</span>}</div>
                        <div className="mt-1"><BoardingSafety safety={b.safety} /></div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Smart seat advisor */}
            <div className="mt-4 rounded-xl border border-gold/30 bg-amber-50 p-3">
              <p className="font-heading font-bold text-sm flex items-center gap-1 mb-2"><Wand2 className="h-4 w-4 text-gold" />{t("smartSeat")}</p>
              <div className="flex flex-wrap gap-2">
                {["window", "lower", "aisle", "any"].map((p) => <button key={p} onClick={() => getAdvice(p)} className="text-xs font-semibold border border-gold/40 rounded-full px-2.5 py-1 bg-white" data-testid={`advisor-${p}`}>Prefer {p}</button>)}
              </div>
              {advice && (
                <div className="mt-2 space-y-1">
                  {advice.map((a) => (
                    <button key={a.seat_no} onClick={() => toSelect([...new Set([...selected, a.seat_no])])} className="w-full flex items-center justify-between text-xs bg-white rounded-lg px-2 py-1.5 border border-border" data-testid={`advice-seat-${a.seat_no}`}>
                      <span className="font-semibold">{a.seat_no} · {rupee(a.fare)}</span><span className="text-muted-foreground">{a.reasons.join(", ")}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4"><p className="font-heading font-bold text-sm mb-2">{t("selectSeat")}</p><SeatMap seats={trip.seats} selected={selected} onToggle={toSelect} /></div>
          </>
        )}

        {step === "passengers" && (
          <div className="mt-4 space-y-3" data-testid="passenger-form">
            <p className="font-heading font-bold text-sm">{t("passengerDetails")}</p>
            {passengers.map((p, i) => (
              <div key={i} className="rounded-xl border border-border p-3 space-y-2">
                <p className="text-xs font-bold text-tnblue">Seat {p.seat_no}</p>
                <div><Label>Name</Label><Input value={p.name} onChange={(e) => setPassengers(passengers.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} data-testid={`pax-name-${i}`} /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label>Age</Label><Input type="number" value={p.age} onChange={(e) => setPassengers(passengers.map((x, j) => j === i ? { ...x, age: e.target.value } : x))} data-testid={`pax-age-${i}`} /></div>
                  <div><Label>Gender</Label>
                    <select value={p.gender} onChange={(e) => setPassengers(passengers.map((x, j) => j === i ? { ...x, gender: e.target.value } : x))} className="w-full h-10 rounded-md border border-input px-3 text-sm bg-background" data-testid={`pax-gender-${i}`}>
                      <option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sticky footer */}
      <div className="fixed bottom-16 z-50 w-full max-w-md glass border-t border-border px-4 py-3 flex items-center justify-between">
        <div><p className="text-xs text-muted-foreground">{selected.length} seat(s)</p><p className="font-heading font-extrabold text-lg text-tnblue">{rupee(total)}</p></div>
        {step === "seats" ? (
          <Button disabled={!selected.length} onClick={() => setStep("passengers")} className="h-11 px-6" data-testid="to-passengers-btn">{t("continue")}</Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("seats")} className="h-11" data-testid="back-seats-btn">Seats</Button>
            <Button disabled={holding} onClick={hold} className="h-11 px-6 bg-gold hover:bg-saffron" data-testid="hold-seats-btn">{holding ? "…" : "Hold & Pay"}</Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
