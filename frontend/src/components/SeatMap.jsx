import React from "react";
import { Accessibility } from "lucide-react";

// Accessible interactive bus seat map with text-alternative list.
export function SeatMap({ seats, selected, onToggle, maxSelect = 6 }) {
  const decks = [...new Set(seats.map((s) => s.deck))];
  const isSel = (sn) => selected.includes(sn);

  const seatClass = (s) => {
    if (s.status === "booked") return "bg-secondary text-muted-foreground border-border cursor-not-allowed opacity-70";
    if (s.status === "held") return "bg-amber-100 text-gold border-gold/40 cursor-not-allowed";
    if (isSel(s.seat_no)) return "bg-primary text-primary-foreground border-primary shadow-md scale-105";
    return "bg-white text-foreground border-border hover:border-tnblue hover:bg-tnbluelight";
  };

  const handle = (s) => {
    if (s.status !== "available") return;
    if (isSel(s.seat_no)) onToggle(selected.filter((x) => x !== s.seat_no));
    else if (selected.length < maxSelect) onToggle([...selected, s.seat_no]);
  };

  return (
    <div data-testid="seat-map">
      <div className="flex flex-wrap gap-3 text-xs mb-3">
        <Legend cls="bg-white border-border" label="Available" />
        <Legend cls="bg-primary border-primary" label="Selected" />
        <Legend cls="bg-secondary border-border" label="Booked" />
        <Legend cls="bg-amber-100 border-gold/40" label="Held" />
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded ring-2 ring-pink-400 inline-block" />Women</span>
        <span className="inline-flex items-center gap-1"><Accessibility className="h-3.5 w-3.5 text-tnblue" />Accessible</span>
      </div>

      {decks.map((deck) => {
        const ds = seats.filter((s) => s.deck === deck);
        const cols = 5;
        return (
          <div key={deck} className="mb-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">{deck} deck · Front ▲</p>
            <div className="rounded-xl border border-border bg-secondary/40 p-3">
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
                {ds.map((s) => (
                  <button
                    key={s.seat_no}
                    type="button"
                    disabled={s.status !== "available"}
                    onClick={() => handle(s)}
                    style={{ gridColumn: s.col + 1, gridRow: s.row + 1 }}
                    className={`relative h-10 rounded-lg border text-[11px] font-semibold transition-all ${seatClass(s)} ${s.is_women_reserved ? "ring-2 ring-pink-400" : ""}`}
                    data-testid={`seat-${s.seat_no}`}
                    aria-label={`Seat ${s.seat_no}, ${s.position}, ${s.deck} deck, ₹${s.fare}, ${s.status}${s.is_women_reserved ? ", women reserved" : ""}${s.is_accessible ? ", accessible" : ""}`}
                    aria-pressed={isSel(s.seat_no)}
                  >
                    {s.seat_no}
                    {s.is_accessible && <Accessibility className="h-3 w-3 absolute -top-1 -right-1 text-tnblue bg-white rounded-full" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {/* Accessible text alternative */}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-tnblue font-medium" data-testid="seat-text-alt-toggle">Accessible seat list (text)</summary>
        <ul className="mt-2 space-y-1 max-h-48 overflow-auto no-scrollbar">
          {seats.filter((s) => s.status === "available").map((s) => (
            <li key={s.seat_no}>
              <button onClick={() => handle(s)} className="text-left w-full py-1 px-2 rounded hover:bg-secondary" data-testid={`seat-alt-${s.seat_no}`}>
                {s.seat_no} — {s.deck} {s.position}, ₹{s.fare}{s.is_women_reserved ? ", women-reserved" : ""}{s.is_accessible ? ", accessible" : ""} {isSel(s.seat_no) ? "✓ selected" : ""}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Legend({ cls, label }) {
  return <span className="inline-flex items-center gap-1"><span className={`h-3 w-3 rounded border ${cls} inline-block`} />{label}</span>;
}
