import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { AppShell } from "../components/AppShell";
import { Loading, EmptyState } from "../components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Shield, UserPlus, Trash2, ShieldCheck, Share2, Lock, Users, CheckCircle2 } from "lucide-react";

export default function SafetyPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", phone: "", relation: "" });
  const [precise, setPrecise] = useState(false);

  const { data: contacts, isLoading } = useQuery({ queryKey: ["contacts"], queryFn: () => endpoints.contacts().then((r) => r.data.contacts) });
  const { data: bookings } = useQuery({ queryKey: ["bookings", "confirmed"], queryFn: () => endpoints.bookings("confirmed").then((r) => r.data.bookings) });
  const { data: active, refetch: refetchActive } = useQuery({ queryKey: ["sj-active"], queryFn: () => endpoints.activeSafeJourney().then((r) => r.data.safe_journey) });

  const addContact = async () => {
    if (!form.name || !form.phone) return toast.error("Name and phone required");
    try { await endpoints.addContact(form); setForm({ name: "", phone: "", relation: "" }); qc.invalidateQueries({ queryKey: ["contacts"] }); toast.success("Trusted contact added"); }
    catch (e) { toast.error(apiError(e).message); }
  };
  const del = async (id) => { await endpoints.delContact(id); qc.invalidateQueries({ queryKey: ["contacts"] }); };

  const activate = async () => {
    const b = bookings?.[0];
    if (!b) return toast.error("Book a trip first to start Safe Journey");
    try { await endpoints.activateSafeJourney({ booking_id: b.id, trip_id: b.trip_id, share_precise_location: precise, contact_ids: (contacts || []).map((c) => c.id) });
      toast.success("Safe Journey activated — contacts can follow your trip"); refetchActive(); }
    catch (e) { toast.error(apiError(e).message); }
  };
  const complete = async () => { try { await endpoints.completeSafeJourney(active.id); toast.success("Trusted arrival notified. Sharing revoked."); refetchActive(); } catch (e) { toast.error(apiError(e).message); } };

  return (
    <AppShell>
      <div className="px-4 pt-4 pb-6 space-y-4">
        <div className="rounded-2xl bg-emeraldbg border border-emerald2/20 p-4">
          <div className="flex items-center gap-2"><Shield className="h-6 w-6 text-emerald2" /><div><p className="font-heading font-extrabold text-lg">{t("safeJourney")}</p><p className="text-xs text-muted-foreground">Consent-based · time-limited · revocable · encrypted & audited</p></div></div>
        </div>

        {/* Safe Journey toggle */}
        <div className="rounded-xl border border-border bg-card p-4" data-testid="safe-journey-panel">
          {active ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald2"><CheckCircle2 className="h-5 w-5" /><p className="font-semibold text-sm">Safe Journey is active</p></div>
              <Button size="sm" variant="outline" onClick={complete} data-testid="complete-sj-btn">Mark arrived</Button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <div><p className="font-semibold text-sm flex items-center gap-1"><Lock className="h-4 w-4 text-tnblue" />Share precise location</p><p className="text-[11px] text-muted-foreground">Requires explicit consent</p></div>
                <Switch checked={precise} onCheckedChange={setPrecise} data-testid="precise-toggle" />
              </div>
              <Button onClick={activate} className="w-full bg-emerald2 hover:bg-emerald-700" data-testid="activate-sj-btn"><Shield className="h-4 w-4 mr-1" />Activate Safe Journey</Button>
            </>
          )}
        </div>

        {/* Trusted contacts */}
        <div>
          <p className="font-heading font-bold text-sm mb-2 flex items-center gap-1"><Users className="h-4 w-4" />{t("trustedContacts")}</p>
          <div className="rounded-xl border border-border bg-card p-3 space-y-2 mb-3">
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="contact-name" />
              <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} data-testid="contact-phone" />
            </div>
            <Input placeholder="Relation (e.g. father)" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} data-testid="contact-relation" />
            <Button onClick={addContact} variant="outline" className="w-full" data-testid="add-contact-btn"><UserPlus className="h-4 w-4 mr-1" />Add contact</Button>
          </div>
          {isLoading ? <Loading /> : (contacts || []).length === 0 ? <EmptyState title="No trusted contacts" hint="Add people who can follow your journeys." icon={Users} /> : (
            <div className="space-y-2">
              {contacts.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-3" data-testid="contact-card">
                  <div><p className="font-semibold text-sm">{c.name}</p><p className="text-xs text-muted-foreground">{c.phone} {c.relation && `· ${c.relation}`}</p></div>
                  <button onClick={() => del(c.id)} className="text-sos p-2" aria-label="Delete" data-testid="del-contact-btn"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-tnbluelight border border-tnblue/20 p-3 text-xs text-muted-foreground">
          <p className="flex items-center gap-1 font-semibold text-tnblue mb-1"><ShieldCheck className="h-3.5 w-3.5" />Safety principle</p>
          Anomaly detection assists you and operations — it never auto-labels a route as dangerous. You stay in control of all location sharing.
        </div>
      </div>
    </AppShell>
  );
}
