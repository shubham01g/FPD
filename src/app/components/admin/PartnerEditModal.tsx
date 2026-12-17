// Partnership Admin › Edit Organization (client's Figma, 2026-12-04).
// The full partner profile: organization, primary point of contact and
// partnership details, plus the setup-fee status (paid / waived / due), the
// partner's dashboard and invite links, and the referred-accounts list.
// FPD Manager, Renewal Date and Internal Notes are admin-only
// (partner_admin_profile); the partner never sees them.
import React, { useEffect, useState } from "react";
import { Building2, X, Save, Copy, Loader2, Mail, BadgeCheck, Gift, CircleDollarSign } from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { copyWithToast } from "../../utils/clipboard";
import { publicOrigin } from "../../utils/publicOrigin";

export const ORG_TYPES = [
  { id: "law_firm", label: "Law Firm" }, { id: "financial", label: "Financial Advisor" },
  { id: "insurance", label: "Insurance Agency" }, { id: "funeral", label: "Funeral Home" },
  { id: "medical", label: "Medical / Healthcare" }, { id: "senior", label: "Senior Care" },
  { id: "bank", label: "Bank / Credit Union" }, { id: "other", label: "Other" },
] as const;

export const orgTypeLabel = (id: string | null | undefined) =>
  ORG_TYPES.find((t) => t.id === id)?.label ?? (id ? id.replace(/_/g, " ") : "Other");

export interface PartnerRow {
  id: string;
  organization_name: string;
  organization_type: string;
  contact_name?: string | null;
  contact_email: string;
  contact_phone?: string | null;
  contact_title?: string | null;
  legal_name?: string | null;
  general_email?: string | null;
  main_phone?: string | null;
  website?: string | null;
  street_address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  tier: 1 | 2 | 3;
  commission_rate: number;
  total_accounts: number;
  monthly_recurring: number;
  total_earned: number;
  status: "active" | "inactive" | "suspended" | "invited";
  joined_at: string;
  created_at?: string;
  partner_code?: string;
  user_id?: string | null;
  application_notes?: string | null;
  invite_note?: string | null;
  setup_fee_waived?: boolean;
  setup_fee_waived_at?: string | null;
  stripe_checkout_session_id?: string | null;
  welcome_sent_at?: string | null;
  admin?: {
    fpd_manager: string | null; renewal_date: string | null; internal_notes: string | null;
    setup_fee_waive_reason: string | null; setup_fee_waived_by_name: string | null;
  };
}

interface PartnerAccountRow {
  id: string;
  plan: string;
  commission: number;
  referred_at: string;
  users: { email: string; full_name: string } | null;
}

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const LABEL: React.CSSProperties = { ...MONO, color: "#8A9AB8", fontSize: 12.5, letterSpacing: "0.06em", display: "block", marginBottom: 6 };
const INPUT: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,110,225,0.25)", color: "#FFFFFF", fontSize: 15.5, outline: "none" };
const SECTION: React.CSSProperties = { ...MONO, color: "#7E90E8", fontSize: 13, letterSpacing: "0.1em", fontWeight: 700 };

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");

type Form = Record<string, string>;

function formFrom(p: PartnerRow): Form {
  return {
    organization_name: p.organization_name ?? "", legal_name: p.legal_name ?? "", organization_type: p.organization_type ?? "other",
    general_email: p.general_email ?? "", main_phone: p.main_phone ?? "", website: p.website ?? "",
    street_address: p.street_address ?? "", city: p.city ?? "", state: p.state ?? "", zip: p.zip ?? "",
    contact_name: p.contact_name ?? "", contact_title: p.contact_title ?? "", contact_phone: p.contact_phone ?? "", contact_email: p.contact_email ?? "",
    fpd_manager: p.admin?.fpd_manager ?? "", renewal_date: p.admin?.renewal_date ?? "", internal_notes: p.admin?.internal_notes ?? "",
    tier: String(p.tier), commission_pct: String(Math.round(Number(p.commission_rate) * 10000) / 100),
  };
}

export function PartnerEditModal({ partner, editable, onClose, onSaved }: {
  partner: PartnerRow; editable: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [form, setForm] = useState<Form>(() => formFrom(partner));
  const [saving, setSaving] = useState(false);
  const [waiving, setWaiving] = useState(false);
  const [waiveReason, setWaiveReason] = useState("");
  const [sendingWelcome, setSendingWelcome] = useState(false);
  const [accounts, setAccounts] = useState<PartnerAccountRow[] | null>(null);

  useEffect(() => {
    let live = true;
    adminApi.get<{ accounts: PartnerAccountRow[] }>(`/partnerships/${partner.id}/accounts`)
      .then((r) => { if (live) setAccounts(r.accounts); })
      .catch(() => { if (live) setAccounts([]); });
    return () => { live = false; };
  }, [partner.id]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const invited = partner.status === "invited";
  const dashboardLink = `${publicOrigin()}/partner/login`;
  const inviteLink = partner.partner_code ? `${publicOrigin()}/partner?ref=${partner.partner_code}` : null;
  const parCode = partner.partner_code ? partner.partner_code : partner.id.slice(0, 8);

  async function save() {
    const pct = Number(form.commission_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) { toast.error("Commission must be a percentage between 0 and 100"); return; }
    setSaving(true);
    try {
      const { commission_pct: _pct, ...rest } = form;
      await adminApi.patch(`/partnerships/${partner.id}`, {
        ...rest, tier: Number(form.tier), commission_rate: Math.round(pct * 100) / 10000,
      });
      toast.success("Organization saved");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function setWaived(on: boolean) {
    setWaiving(true);
    try {
      await adminApi.patch(`/partnerships/${partner.id}`, { setup_fee_waived: on, waive_reason: waiveReason || undefined });
      toast.success(on ? "Setup fee waived — their invite link now activates without payment" : "Waiver removed — the $599 setup fee applies again");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the waiver");
    } finally {
      setWaiving(false);
    }
  }

  async function resendWelcome() {
    setSendingWelcome(true);
    try {
      await adminApi.post(`/partnerships/${partner.id}/welcome`, {});
      toast.success(`Welcome email with the dashboard link sent to ${partner.contact_email}`);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The email wasn't sent");
    } finally {
      setSendingWelcome(false);
    }
  }

  const field = (key: string, label: string, opts: { type?: string; placeholder?: string } = {}) => (
    <div>
      <label style={LABEL}>{label}</label>
      <input type={opts.type ?? "text"} value={form[key] ?? ""} onChange={set(key)} disabled={!editable}
        placeholder={editable ? opts.placeholder : "—"} className="w-full px-3.5 py-2.5 rounded-xl disabled:opacity-80" style={INPUT}/>
    </div>
  );

  const statusColor = partner.status === "active" ? "#6FAE8B" : partner.status === "invited" ? "#D9B36B" : "#8A9AB8";
  const fee = partner.stripe_checkout_session_id
    ? { icon: <CircleDollarSign size={15}/>, text: `Paid · $599 · ${fmtDate(partner.joined_at)}`, color: "#6FAE8B" }
    : partner.setup_fee_waived
      ? { icon: <Gift size={15}/>, text: `Waived${partner.admin?.setup_fee_waived_by_name ? ` by ${partner.admin.setup_fee_waived_by_name}` : ""} · ${fmtDate(partner.setup_fee_waived_at)}${partner.admin?.setup_fee_waive_reason ? ` · ${partner.admin.setup_fee_waive_reason}` : ""}`, color: "#7E90E8" }
      : invited
        ? { icon: <CircleDollarSign size={15}/>, text: "Due — $599, paid through their invite link", color: "#D9B36B" }
        : { icon: <CircleDollarSign size={15}/>, text: "No setup fee on record", color: "#8A9AB8" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)" }}
      role="dialog" aria-modal="true" aria-label={`Edit organization ${partner.organization_name}`}>
      <div className="w-full max-w-3xl rounded-2xl border max-h-[92vh] flex flex-col" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-7 pt-6 pb-4 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-start gap-3 min-w-0">
            <div className="rounded-xl p-2.5 flex-shrink-0" style={{ background: "rgba(91,110,225,0.12)" }}><Building2 size={20} color="#AEB9F5"/></div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--foreground)" }}>{editable ? "Edit Organization" : partner.organization_name}</h3>
                <span className="px-2 py-0.5 rounded" style={{ ...MONO, fontSize: 12, fontWeight: 700, color: statusColor, background: `${statusColor}1f` }}>{partner.status.toUpperCase()}</span>
              </div>
              <div style={{ color: "var(--muted-foreground)", fontSize: 14, marginTop: 2 }}>
                {parCode} · {orgTypeLabel(partner.organization_type)} · {invited ? `Invited ${fmtDate(partner.created_at ?? partner.joined_at)}` : `Partner since ${fmtDate(partner.joined_at)}`}
              </div>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ color: "var(--muted-foreground)" }}><X size={18}/></button>
        </div>

        <div className="overflow-y-auto px-5 sm:px-7 py-5 space-y-6">
          {/* Organization */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field("organization_name", "DISPLAY NAME")}
            {field("legal_name", "LEGAL BUSINESS NAME", { placeholder: "e.g. Carter & Associates, LLP" })}
            <div>
              <label style={LABEL}>ORGANIZATION TYPE</label>
              <select value={form.organization_type} onChange={set("organization_type")} disabled={!editable} className="w-full px-3.5 py-2.5 rounded-xl disabled:opacity-80" style={INPUT}>
                {ORG_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            {field("general_email", "GENERAL EMAIL", { type: "email", placeholder: "info@organization.com" })}
            {field("main_phone", "MAIN PHONE", { type: "tel", placeholder: "(916) 555-0100" })}
            {field("website", "WEBSITE", { placeholder: "www.organization.com" })}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-4">
            <div className="col-span-2 sm:col-span-3">{field("street_address", "STREET ADDRESS")}</div>
            <div className="col-span-2 sm:col-span-1">{field("city", "CITY")}</div>
            <div className="sm:col-span-1">{field("state", "STATE")}</div>
            <div className="sm:col-span-1">{field("zip", "ZIP")}</div>
          </div>

          {/* Contact */}
          <div>
            <div style={SECTION} className="mb-3">PRIMARY POINT OF CONTACT</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field("contact_name", "CONTACT NAME")}
              {field("contact_title", "TITLE", { placeholder: "e.g. Managing Partner" })}
              {field("contact_phone", "DIRECT PHONE", { type: "tel" })}
              {field("contact_email", "CONTACT EMAIL", { type: "email" })}
            </div>
            {invited && editable && (
              <p style={{ color: "var(--muted-foreground)", fontSize: 13, marginTop: 6 }}>
                Only this contact email can accept the invite. Changing it means they must sign in with the new address.
              </p>
            )}
          </div>

          {/* Partnership details */}
          <div>
            <div style={SECTION} className="mb-3">PARTNERSHIP DETAILS</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div className="col-span-2 sm:col-span-1">{field("fpd_manager", "FPD MANAGER", { placeholder: "e.g. Danielle Brooks" })}</div>
              <div className="col-span-2 sm:col-span-1">{field("renewal_date", "RENEWAL DATE", { type: "date" })}</div>
              <div>
                <label style={LABEL}>TIER</label>
                <select value={form.tier} onChange={set("tier")} disabled={!editable} className="w-full px-3.5 py-2.5 rounded-xl disabled:opacity-80" style={INPUT}>
                  <option value="1">1 · 20%</option><option value="2">2 · 25%</option><option value="3">3 · 30%</option>
                </select>
              </div>
              <div>
                <label style={LABEL}>COMMISSION %</label>
                <input type="number" min={0} max={100} step={0.5} value={form.commission_pct} onChange={set("commission_pct")} disabled={!editable}
                  className="w-full px-3.5 py-2.5 rounded-xl disabled:opacity-80" style={INPUT}/>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label style={LABEL}>ACCOUNTS</label>
                <div className="w-full px-3.5 py-2.5 rounded-xl" style={{ ...INPUT, opacity: 0.8 }} title="Counted from the members who signed up through their referral link">
                  {partner.total_accounts}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <label style={LABEL}>INTERNAL NOTES <span style={{ color: "#5E6E8C" }}>(admins only)</span></label>
              <textarea value={form.internal_notes} onChange={set("internal_notes")} disabled={!editable} rows={3}
                placeholder={editable ? "Only Final Pass Down admins see this." : "—"} className="w-full px-3.5 py-2.5 rounded-xl resize-y disabled:opacity-80" style={INPUT}/>
            </div>
            {(partner.application_notes || partner.invite_note) && (
              <div className="mt-3 space-y-1" style={{ color: "var(--muted-foreground)", fontSize: 14, lineHeight: 1.5 }}>
                {partner.application_notes && <div><span style={MONO}>HOW THEY'LL REFER:</span> {partner.application_notes}</div>}
                {partner.invite_note && <div><span style={MONO}>INVITE NOTE:</span> {partner.invite_note}</div>}
              </div>
            )}
          </div>

          {/* Setup fee + links */}
          <div className="rounded-2xl p-4 space-y-3" style={{ background: "rgba(91,110,225,0.06)", border: "1px solid rgba(91,110,225,0.15)" }}>
            <div className="flex items-center gap-2 flex-wrap">
              <span style={{ ...LABEL, marginBottom: 0 }}>SETUP FEE</span>
              <span className="flex items-center gap-1.5" style={{ color: fee.color, fontSize: 15 }}>{fee.icon}{fee.text}</span>
            </div>
            {invited && editable && (
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                {!partner.setup_fee_waived && (
                  <input value={waiveReason} onChange={(e) => setWaiveReason(e.target.value)} placeholder="Reason (optional)"
                    className="flex-1 px-3 py-2 rounded-xl" style={{ ...INPUT, fontSize: 14 }}/>
                )}
                <button onClick={() => setWaived(!partner.setup_fee_waived)} disabled={waiving}
                  className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
                  style={{ background: partner.setup_fee_waived ? "rgba(255,255,255,0.06)" : "rgba(91,110,225,0.2)", color: partner.setup_fee_waived ? "var(--muted-foreground)" : "#AEB9F5" }}>
                  {waiving ? "Saving…" : partner.setup_fee_waived ? "Remove waiver" : "Waive $599 setup fee"}
                </button>
              </div>
            )}
            <LinkRow label="PARTNER DASHBOARD" value={dashboardLink} hint="The partner's sign-in page (partner-only login). Their referral link, referrals, payouts and company profile are inside."/>
            {invited && inviteLink && <LinkRow label="INVITE LINK" value={inviteLink} hint={partner.setup_fee_waived ? "Opens their activation (no payment, no account sign-up)." : "Opens their details and the $599 payment (no account sign-up)."}/>}
            {!invited && partner.partner_code && <LinkRow label="REFERRAL LINK" value={`${publicOrigin()}/signup?ref=${partner.partner_code}`} hint="Shown to the partner in their dashboard."/>}
            {partner.status === "active" && partner.user_id && editable && (
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={resendWelcome} disabled={sendingWelcome} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
                  style={{ background: "rgba(111,174,139,0.14)", color: "#8FD0AA" }}>
                  {sendingWelcome ? <Loader2 size={14} className="animate-spin"/> : <Mail size={14}/>}
                  {partner.welcome_sent_at ? "Resend welcome email" : "Send welcome email"}
                </button>
                <span style={{ color: "var(--muted-foreground)", fontSize: 13 }}>If they haven't changed their temporary password yet, the email carries a new one.</span>
                <span style={{ color: "var(--muted-foreground)", fontSize: 13 }}>
                  {partner.welcome_sent_at ? <><BadgeCheck size={12} className="inline mr-1"/>Last sent {fmtDate(partner.welcome_sent_at)}</> : "Not sent yet"}
                </span>
              </div>
            )}
          </div>

          {/* Referred accounts */}
          <div>
            <div style={SECTION} className="mb-3">REFERRED ACCOUNTS</div>
            {accounts === null && <div style={{ color: "var(--muted-foreground)", fontSize: 15 }}>Loading…</div>}
            {accounts?.length === 0 && <div style={{ color: "var(--muted-foreground)", fontSize: 15 }}>No referred accounts yet.</div>}
            {accounts && accounts.length > 0 && (
              <div className="space-y-2">
                {accounts.map((a) => (
                  <div key={a.id} className="flex items-center justify-between px-3 py-2 rounded-xl" style={{ background: "rgba(255,255,255,0.06)" }}>
                    <div>
                      <div style={{ color: "var(--foreground)", fontSize: 15 }}>{a.users?.full_name ?? "Referred member"}</div>
                      <div style={{ color: "var(--muted-foreground)", fontSize: 13 }}>{a.plan} · {new Date(a.referred_at).toLocaleDateString()}</div>
                    </div>
                    <span style={{ color: "#D99A6B", fontSize: 14, ...MONO }}>${Number(a.commission).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-5 sm:px-7 py-4 border-t" style={{ borderColor: "var(--border)" }}>
          <button onClick={onClose} className="px-5 py-2.5 rounded-2xl text-sm" style={{ background: "rgba(91,110,225,0.06)", color: "#8A9AB8" }}>{editable ? "Cancel" : "Close"}</button>
          {editable && (
            <button onClick={save} disabled={saving} className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-semibold disabled:opacity-60"
              style={{ background: "linear-gradient(135deg,#5B6EE1,#4A5BCB)", color: "#F0F4FA" }}>
              {saving ? <Loader2 size={14} className="animate-spin"/> : <Save size={14}/>} Save changes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function LinkRow({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl" style={{ background: "#141B2E", border: "1px solid rgba(91,110,225,0.15)" }}>
        <span style={{ ...MONO, color: "#8A9AB8", fontSize: 12, flexShrink: 0 }}>{label}:</span>
        <span className="truncate flex-1" style={{ color: "#8FB0E8", fontSize: 13.5 }}>{value}</span>
        <button onClick={() => { void copyWithToast(value, "Link copied"); }} aria-label={`Copy ${label.toLowerCase()}`} style={{ color: "#8FB0E8", flexShrink: 0 }}><Copy size={13}/></button>
      </div>
      <div style={{ color: "#5E6E8C", fontSize: 12.5, marginTop: 3 }}>{hint}</div>
    </div>
  );
}
