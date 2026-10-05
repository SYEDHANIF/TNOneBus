import React, { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AppShell } from "../components/AppShell";
import { Loading, ErrorState, EmptyState, ScoreBadge, OperatorTag, fmtTime, fmtDur, rupee } from "../components/common";
import { Button } from "@/components/ui/button";
import { Snowflake, BedDouble, Armchair, Star, Sparkles, SlidersHorizontal, ChevronRight, Shield } from "lucide-react";

export default function SearchPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const origin = sp.get("origin"), destination = sp.get("destination"), isAi = sp.get("ai");
  const [sort, setSort] = useState("departure");
  const [filters, setFilters] = useState({ operator_type: "", ac: "", seat_kind: "", women_friendly: false });
  const [showFilters, setShowFilters] = useState(false);

  const params = { origin, destination, sort };
  if (filters.operator_type) params.operator_type = filters.operator_type;
  if (filters.ac !== "") params.ac = filters.ac;
  if (filters.seat_kind) params.seat_kind = filters.seat_kind;
  if (filters.women_friendly) params.women_friendly = true;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["search", params],
    queryFn: () => endpoints.search(params).then((r) => r.data),
  });

  const results = data?.results || [];
  const recommended = results.length ? [...results].sort((a, b) => b.journey_score.score - a.journey_score.score)[0] : null;

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{isAi && <span className="text-tnblue font-semibold">AI · </span>}{data?.count ?? 0} buses</p>
            <h2 className="font-heading font-extrabold text-xl">{origin} → {destination}</h2>
          </div>
          <Button variant="outline" size="sm" onClick={() => setShowFilters((s) => !s)} data-testid="toggle-filters">
            <SlidersHorizontal className="h-4 w-4 mr-1" /> Filters
          </Button>
        </div>

        {/* Sort chips */}
        <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
          {[["departure", "Earliest"], ["fare", "Cheapest"], ["score", "Most reliable"], ["duration", "Fastest"]].map(([v, l]) => (
            <button key={v} onClick={() => setSort(v)} className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full border ${sort === v ? "bg-primary text-primary-foreground border-primary" : "border-border"}`} data-testid={`sort-${v}`}>{l}</button>
          ))}
        </div>

        {showFilters && (
          <div className="mt-3 rounded-xl border border-border p-3 space-y-3 bg-card" data-testid="filters-panel">
            <FilterRow label="Operator">
              {["", "government", "private"].map((v) => <Chip key={v} active={filters.operator_type === v} onClick={() => setFilters({ ...filters, operator_type: v })} label={v || "All"} />)}
            </FilterRow>
            <FilterRow label="AC">
              {[["", "All"], ["true", "AC"], ["false", "Non-AC"]].map(([v, l]) => <Chip key={v} active={String(filters.ac) === v} onClick={() => setFilters({ ...filters, ac: v })} label={l} />)}
            </FilterRow>
            <FilterRow label="Type">
              {[["", "All"], ["sleeper", "Sleeper"], ["seater", "Seater"]].map(([v, l]) => <Chip key={v} active={filters.seat_kind === v} onClick={() => setFilters({ ...filters, seat_kind: v })} label={l} />)}
            </FilterRow>
            <FilterRow label="Safety">
              <Chip active={filters.women_friendly} onClick={() => setFilters({ ...filters, women_friendly: !filters.women_friendly })} label="Women-friendly" icon={Shield} />
            </FilterRow>
          </div>
        )}

        <div className="mt-4 space-y-3">
          {isLoading && <Loading />}
          {error && <ErrorState error={apiError(error)} onRetry={refetch} />}
          {!isLoading && !error && results.length === 0 && <EmptyState title={t("noResults")} hint="Try different cities or clear filters." />}
          {!isLoading && results.map((trip) => (
            <TripCard key={trip.id} trip={trip} recommended={recommended?.id === trip.id} onClick={() => nav(`/trip/${trip.id}`)} />
          ))}
        </div>
      </div>
    </AppShell>
  );
}

function TripCard({ trip, recommended, onClick }) {
  return (
    <button onClick={onClick} className={`w-full text-left rounded-2xl border bg-card p-4 transition-all hover:shadow-md ${recommended ? "border-tnblue ring-1 ring-tnblue/30" : "border-border"}`} data-testid="trip-card">
      {recommended && <div className="flex items-center gap-1 text-[11px] font-bold text-tnblue mb-2"><Sparkles className="h-3.5 w-3.5" /> AI Recommended</div>}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-heading font-bold text-sm">{trip.operator_name}</span>
            <OperatorTag type={trip.operator_type} demo={trip.is_synthetic_demo} />
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
            {trip.is_ac ? <span className="inline-flex items-center gap-0.5"><Snowflake className="h-3 w-3" />AC</span> : <span>Non-AC</span>}
            {trip.seat_kind === "sleeper" ? <span className="inline-flex items-center gap-0.5"><BedDouble className="h-3 w-3" />Sleeper</span> : <span className="inline-flex items-center gap-0.5"><Armchair className="h-3 w-3" />Seater</span>}
            <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 text-gold fill-gold" />{trip.reliability_score}</span>
          </div>
        </div>
        <ScoreBadge score={trip.journey_score.score} band={trip.journey_score.band} size="sm" />
      </div>

      <div className="flex items-center justify-between mt-3">
        <div className="flex items-center gap-3">
          <div className="text-center"><p className="font-heading font-extrabold text-lg">{fmtTime(trip.departure)}</p><p className="text-[10px] text-muted-foreground">{trip.origin}</p></div>
          <div className="flex flex-col items-center"><span className="text-[10px] text-muted-foreground">{fmtDur(trip.duration_minutes)}</span><div className="w-12 h-px bg-border my-1" /><span className="text-[10px] text-muted-foreground">{trip.distance_km}km</span></div>
          <div className="text-center"><p className="font-heading font-extrabold text-lg">{fmtTime(trip.arrival)}</p><p className="text-[10px] text-muted-foreground">{trip.destination}</p></div>
        </div>
        <div className="text-right">
          <p className="font-heading font-extrabold text-lg text-tnblue">{rupee(trip.min_fare)}</p>
          <p className="text-[10px] text-muted-foreground">{trip.available_seats} {trip.available_seats === 1 ? "seat" : "seats"} left</p>
        </div>
      </div>
      {trip.women_friendly && <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald2 bg-emeraldbg px-2 py-0.5 rounded-full"><Shield className="h-3 w-3" />Women-friendly</div>}
    </button>
  );
}

const FilterRow = ({ label, children }) => (
  <div><p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold mb-1">{label}</p><div className="flex flex-wrap gap-1.5">{children}</div></div>
);
const Chip = ({ active, onClick, label, icon: Icon }) => (
  <button onClick={onClick} className={`text-xs font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 ${active ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>{Icon && <Icon className="h-3 w-3" />}{label}</button>
);
