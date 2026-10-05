import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { endpoints, apiError } from "../lib/api";
import { LiveMap } from "../components/LiveMap";
import { Loading, ErrorState, fmtTime } from "../components/common";
import { Shield, Clock } from "lucide-react";

export default function ShareView() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);

  const load = () => endpoints.viewShare(token).then((r) => { setData(r.data); setErr(null); }).catch((e) => setErr(apiError(e)));
  useEffect(() => { load(); const iv = setInterval(load, 8000); return () => clearInterval(iv); }, [token]);

  return (
    <div className="min-h-screen bg-secondary/40 flex justify-center">
      <div className="w-full max-w-md bg-background min-h-screen">
        <div className="app-gradient text-white p-5">
          <div className="flex items-center gap-2"><Shield className="h-5 w-5 text-emerald-300" /><p className="font-heading font-extrabold">Live Trip Share</p></div>
          <p className="text-xs text-white/70 mt-1">Shared via TN OneBus AI · secure & time-limited</p>
        </div>
        <div className="p-4">
          {err ? <ErrorState error={err} /> : !data ? <Loading /> : (
            <>
              <div className="rounded-xl border border-border bg-card p-4 mb-3">
                <p className="font-heading font-bold">{data.trip.origin} → {data.trip.destination}</p>
                <p className="text-xs text-muted-foreground">{data.trip.operator} · departs {fmtTime(data.trip.departure)}</p>
              </div>
              <LiveMap tracking={{ ...data.tracking, origin: data.trip.origin, destination: data.trip.destination }} />
              <div className="flex items-center gap-1 text-xs text-muted-foreground mt-3"><Clock className="h-3.5 w-3.5" />Link expires {fmtTime(data.expires_at)} · the traveller can revoke anytime</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
