import React from "react";
import { Bus, MapPin, Navigation } from "lucide-react";

// Self-contained SVG route map (no external maps key).
export function LiveMap({ tracking }) {
  if (!tracking || !tracking.origin_coord || !tracking.dest_coord) {
    return <div className="h-48 rounded-xl bg-secondary flex items-center justify-center text-sm text-muted-foreground" data-testid="map-unavailable">Map unavailable</div>;
  }
  const W = 320, H = 180, PAD = 28;
  const pts = [tracking.origin_coord, tracking.dest_coord, ...(tracking.position ? [tracking.position] : []),
    ...(tracking.boarding_points || []).map((b) => [b.lat, b.lon])];
  const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const sx = (lon) => PAD + ((lon - minLon) / (maxLon - minLon || 1)) * (W - 2 * PAD);
  const sy = (lat) => H - PAD - ((lat - minLat) / (maxLat - minLat || 1)) * (H - 2 * PAD);

  const o = tracking.origin_coord, d = tracking.dest_coord;
  const ox = sx(o[1]), oy = sy(o[0]), dx = sx(d[1]), dy = sy(d[0]);
  const bus = tracking.position ? { x: sx(tracking.position[1]), y: sy(tracking.position[0]) } : null;
  const offline = tracking.gps_status === "offline";
  const stale = tracking.gps_status === "stale";

  return (
    <div className="relative rounded-xl overflow-hidden border border-border bg-gradient-to-br from-tnbluelight to-white" data-testid="live-map">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48" role="img" aria-label="Live bus route map">
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#grid)" />
        <line x1={ox} y1={oy} x2={dx} y2={dy} stroke="#1E40AF" strokeWidth="3" strokeDasharray="2 0" strokeLinecap="round" opacity="0.35" />
        {bus && !offline && <line x1={ox} y1={oy} x2={bus.x} y2={bus.y} stroke="#059669" strokeWidth="3" strokeLinecap="round" />}
        {(tracking.boarding_points || []).slice(0, 4).map((b, i) => (
          <circle key={i} cx={sx(b.lon)} cy={sy(b.lat)} r="2.5" fill="#D97706" />
        ))}
        <circle cx={ox} cy={oy} r="5" fill="#1E40AF" stroke="#fff" strokeWidth="2" />
        <circle cx={dx} cy={dy} r="5" fill="#0F172A" stroke="#fff" strokeWidth="2" />
        {bus && (
          <g transform={`translate(${bus.x - 9}, ${bus.y - 9})`} opacity={offline ? 0.4 : stale ? 0.7 : 1}>
            <circle cx="9" cy="9" r="11" fill="#059669" opacity="0.18" />
            <rect x="2" y="2" width="14" height="14" rx="3" fill="#059669" />
          </g>
        )}
      </svg>
      <div className="absolute top-2 left-2 flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full glass">
        <MapPin className="h-3 w-3 text-tnblue" /> {tracking.origin || "Origin"}
      </div>
      <div className="absolute bottom-2 right-2 flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full glass">
        <Navigation className="h-3 w-3 text-primary" /> {tracking.destination || "Dest"}
      </div>
      {offline && <div className="absolute inset-0 flex items-center justify-center"><span className="text-xs font-semibold bg-sosbg text-sos px-3 py-1 rounded-full" data-testid="gps-offline">GPS Offline</span></div>}
      {stale && <div className="absolute top-2 right-2"><span className="text-[11px] font-semibold bg-amber-100 text-gold px-2 py-1 rounded-full" data-testid="gps-stale">GPS Stale</span></div>}
    </div>
  );
}
