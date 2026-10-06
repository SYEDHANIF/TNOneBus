import axios from "axios";

const BASE = `${process.env.REACT_APP_BACKEND_URL}/api/v1`;

export const api = axios.create({ baseURL: BASE });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("onebus_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers["X-Correlation-Id"] = "web-" + Math.random().toString(36).slice(2, 12);
  return config;
});

// Normalize structured backend errors -> {code, message}
export function apiError(e) {
  const err = e?.response?.data?.error;
  if (err && typeof err === "object") return err;
  const d = e?.response?.data?.detail;
  if (typeof d === "string") return { code: "ERROR", message: d };
  if (d?.message) return d;
  if (e?.response?.status === 0 || e?.code === "ERR_NETWORK")
    return { code: "NETWORK_OFFLINE", message: "You appear to be offline. Check your connection." };
  return { code: "UNKNOWN", message: "Something unexpected happened. Please try again." };
}

export const endpoints = {
  login: (body) => api.post("/auth/login", body),
  register: (body) => api.post("/auth/register", body),
  me: () => api.get("/auth/me"),
  updateMe: (body) => api.patch("/users/me", body),

  search: (params) => api.get("/search", { params }),
  aiSearch: (text) => api.post("/ai/search", { text }),
  operators: () => api.get("/operators"),
  routes: (corridor_only) => api.get("/routes", { params: { corridor_only } }),
  trip: (id) => api.get(`/trips/${id}`),
  seats: (id) => api.get(`/seats/${id}`),
  seatAdvice: (id, prefer, women_only) => api.get(`/seats/${id}/advice`, { params: { prefer, women_only } }),

  createHold: (body) => api.post("/seat-holds", body),
  getHold: (id) => api.get(`/seat-holds/${id}`),
  releaseHold: (id) => api.delete(`/seat-holds/${id}`),

  pay: (body) => api.post("/payments", body),
  recover: (payment_id) => api.post("/payments/recover", { payment_id }),

  bookings: (state) => api.get("/bookings", { params: { state } }),
  booking: (id) => api.get(`/bookings/${id}`),
  ticket: (bookingId) => api.get(`/tickets/${bookingId}`),

  cancelQuote: (bookingId) => api.get(`/cancellations/quote/${bookingId}`),
  cancel: (booking_id) => api.post("/cancellations", { booking_id, confirm: true }),
  refunds: () => api.get("/refunds"),
  advanceRefund: (id) => api.post(`/refunds/${id}/advance`),

  tracking: (id) => api.get(`/tracking/${id}`),
  tick: (id) => api.post(`/tracking/${id}/tick`),
  eta: (id) => api.get(`/eta/${id}`),

  notifications: () => api.get("/notifications"),
  markRead: () => api.post("/notifications/read"),

  aiChat: (message, conversation_id) => api.post("/ai/chat", { message, conversation_id }),

  support: () => api.get("/support"),
  createSupport: (body) => api.post("/support", body),

  contacts: () => api.get("/trusted-contacts"),
  addContact: (body) => api.post("/trusted-contacts", body),
  delContact: (id) => api.delete(`/trusted-contacts/${id}`),

  activateSafeJourney: (body) => api.post("/safety/safe-journey", body),
  completeSafeJourney: (id) => api.post(`/safety/safe-journey/${id}/complete`),
  activeSafeJourney: () => api.get("/safety/safe-journey/active"),
  share: (body) => api.post("/trip-sharing", body),
  viewShare: (token) => api.get(`/trip-sharing/${token}`),
  revokeShare: (token) => api.post(`/trip-sharing/${token}/revoke`),
  sos: (body) => api.post("/safety/sos", body),
  anomaly: (body) => api.post("/safety/anomaly", body),
  incidents: (state) => api.get("/safety/incidents", { params: { state } }),
  incidentAction: (id, body) => api.post(`/safety/incidents/${id}/action`, body),

  operatorDashboard: () => api.get("/operator/dashboard"),
  operatorTrips: (status) => api.get("/operator/trips", { params: { status } }),
  setDelay: (body) => api.post("/operator/trips/delay", body),
  cancelService: (trip_id) => api.post("/operator/trips/cancel-service", { trip_id }),
  gpsStatus: () => api.get("/operator/gps-status"),

  commandCenter: () => api.get("/admin/command-center"),
  operatorPerf: () => api.get("/admin/operator-performance"),
  demandForecast: () => api.get("/analytics/demand-forecast"),
  analyticsOverview: () => api.get("/analytics/overview"),
  audit: (action) => api.get("/audit", { params: { action } }),
  adminSettings: () => api.get("/admin/settings"),
  updateSettings: (body) => api.put("/admin/settings", body),
  resetSettings: () => api.post("/admin/settings/reset"),
  analyticsTrends: (days) => api.get("/analytics/trends", { params: { days } }),
  safetyForecast: () => api.get("/analytics/safety-forecast"),
  operatorBoardingPoints: () => api.get("/operator/boarding-points"),
  submitBoardingSafety: (body) => api.post("/operator/boarding-safety", body),
  pendingBoardingSafety: () => api.get("/admin/boarding-safety/pending"),
  approveBoardingSafety: (id) => api.post(`/admin/boarding-safety/${id}/approve`),
  rejectBoardingSafety: (id) => api.post(`/admin/boarding-safety/${id}/reject`),

  demoScenarios: () => api.get("/demo/scenarios"),
  reseed: () => api.post("/demo/reseed"),
};
