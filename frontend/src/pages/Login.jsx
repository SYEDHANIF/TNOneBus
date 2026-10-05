import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, apiError } from "../context/AuthContext";
import { useI18n } from "../lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Bus, Shield, Sparkles, Search } from "lucide-react";

export default function Login() {
  const { login, register } = useAuth();
  const { t } = useI18n();
  const nav = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "demo@onebus.tn.gov.in", password: "Demo@2026", name: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const u = mode === "login" ? await login(form.email, form.password) : await register(form);
      toast.success("Welcome to TN OneBus AI");
      const roles = u?.roles || [];
      const dest = roles.includes("admin") ? "/admin"
        : roles.includes("operator") ? "/operator"
        : roles.includes("safety_officer") ? "/safety-console" : "/";
      nav(dest);
    } catch (ex) {
      const er = apiError(ex); setErr(er.message); toast.error(er.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen flex justify-center bg-secondary/40">
      <div className="w-full max-w-md min-h-screen bg-background flex flex-col">
        <div className="app-gradient px-6 pt-12 pb-10 text-white rounded-b-[2rem]">
          <div className="h-12 w-12 rounded-2xl bg-white/15 flex items-center justify-center mb-4">
            <span className="text-gold font-heading font-black text-xl">1</span>
          </div>
          <h1 className="font-heading font-extrabold text-3xl leading-tight">{t("appName")}</h1>
          <p className="text-white/80 text-sm mt-2 leading-relaxed">{t("tagline")}</p>
          <div className="flex gap-3 mt-5">
            {[[Search, "Unified"], [Sparkles, "AI"], [Shield, "Safe"]].map(([Icon, l], i) => (
              <div key={i} className="flex items-center gap-1.5 text-xs bg-white/10 rounded-full px-2.5 py-1"><Icon className="h-3.5 w-3.5 text-gold" />{l}</div>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="px-6 py-7 flex-1 flex flex-col gap-4" data-testid="auth-form">
          <div className="flex bg-secondary rounded-xl p-1">
            {["login", "register"].map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold ${mode === m ? "bg-background shadow" : "text-muted-foreground"}`} data-testid={`tab-${m}`}>
                {m === "login" ? t("signIn") : t("signUp")}
              </button>
            ))}
          </div>

          {mode === "register" && (
            <>
              <div><Label>{t("name")}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required data-testid="reg-name" /></div>
              <div><Label>{t("phone")}</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} data-testid="reg-phone" /></div>
            </>
          )}
          <div><Label>{t("email")}</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required data-testid="auth-email" /></div>
          <div><Label>{t("password")}</Label><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required data-testid="auth-password" /></div>

          {err && <p className="text-sm text-sos" role="alert" data-testid="auth-error">{err}</p>}

          <Button type="submit" disabled={busy} className="h-12 text-base" data-testid="auth-submit">
            {busy ? "…" : mode === "login" ? t("signIn") : t("signUp")}
          </Button>

          <div className="text-xs text-muted-foreground bg-secondary rounded-xl p-3 mt-2">
            <p className="font-semibold mb-1">Demo logins</p>
            <p>Passenger: demo@onebus.tn.gov.in / Demo@2026</p>
            <p>Admin: syedhanif@espotg.com / OneBus@2026</p>
            <p>Operator: operator@onebus.tn.gov.in / Operator@2026</p>
            <p>Safety: safety@onebus.tn.gov.in / Safety@2026</p>
          </div>
        </form>
      </div>
    </div>
  );
}
