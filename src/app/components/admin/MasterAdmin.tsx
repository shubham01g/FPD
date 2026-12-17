import React, { useEffect, useState } from "react";
import { AdminRoles } from "./AdminRoles";
import { ReportsDownloads } from "./ReportsDownloads";
import { UserDetailModal } from "./UserDetailModal";
import { UserAvatar } from "./UserAvatar";
import { SystemHealth } from "./SystemHealth";
import { DisasterRecoveryAdmin } from "./DisasterRecoveryAdmin";
import { LegacyClaims } from "./LegacyClaims";
import { MarkDeceasedModal } from "./MarkDeceasedModal";
import { DeleteUserModal } from "./DeleteUserModal";
import type { AdminPageId } from "./AdminLayout";
import { PayoutManagement } from "./PayoutManagement";
import { ContinuationFeeAdmin } from "./ContinuationFeeAdmin";
import { ComplianceConsents } from "./ComplianceConsents";
import { AccountCleanup } from "./AccountCleanup";
import { useAuditDelete, deletedLabel, type AuditMeta } from "./AuditLogActions";
import { ClearAllChecksDialog, DeleteCheckDialog } from "./IdentityDeleteDialogs";
import { fmtWhen, relativeTime } from "../../utils/formatDate";
import { adminApi, fetchAllAdminPages } from "../../services/adminApi";
import { useAdminMe } from "../../hooks/useAdminMe";
import { useAdminFetch, ADMIN_LIVE_POLL_MS } from "../../hooks/useAdminFetch";
import { downloadCSV } from "../../utils/exportCsv";
import { findAdminPlan, useAdminPlans } from "./adminPlans";
import {
  Users, DollarSign, HardDrive, TrendingUp, TrendingDown, Globe, Crown,
  Activity, Search, Filter, Eye, CheckCircle, Clock, Edit, Download,
  AlertTriangle, Bell, BarChart3, UserCheck, Shield, UserPlus, X,
  ToggleLeft, ToggleRight, Star, Send, Gift, Handshake, ShieldAlert, RefreshCw, Heart, Trash2, FileSignature, ShieldX
} from "lucide-react";

// Ticks its own 1s clock so it can show "updated Ns ago" without re-rendering
// the rest of MasterAdmin every second.
function LiveUpdatedBadge({ updatedAt, loading }: { updatedAt: number | null; loading: boolean }) {
  const [, setNow] = useState(Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const secondsAgo = updatedAt ? Math.max(0, Math.round((Date.now() - updatedAt) / 1000)) : null;
  const label = loading ? "Refreshing…" : secondsAgo === null ? "" : secondsAgo < 1 ? "Updated just now" : `Updated ${secondsAgo}s ago`;
  return (
    <div className="flex items-center gap-1.5 px-2" title={`Auto-refreshes every ${ADMIN_LIVE_POLL_MS / 1000}s`}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#6FAE8B", display: "inline-block" }} className={loading ? undefined : "animate-pulse"} />
      <span style={{ color: "#8A9AB8", fontSize: 12.5 }}>{label}</span>
    </div>
  );
}
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { DEFAULT_WAIVER, WaiverLengthPicker, type WaiverLength } from "./WaiverLength";

const GLASS: React.CSSProperties = { background:"#101728", border:"1px solid rgba(91,110,225,0.16)", borderRadius:20 };
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

/* Icon-chip tones — same values as the Dashboard/Calendar "at a glance" tiles, for a consistent look */
const CHIP_TONES: Record<string, { bg: string; fg: string }> = {
  accent:   { bg: "linear-gradient(150deg, rgba(91,110,225,0.32), rgba(91,110,225,0.09))",  fg: "#AEB9F5" },
  sky:      { bg: "linear-gradient(150deg, rgba(91,167,214,0.32), rgba(91,167,214,0.09))",  fg: "#9FD3EE" },
  mint:     { bg: "linear-gradient(150deg, rgba(111,174,139,0.32), rgba(111,174,139,0.09))", fg: "#A9DABC" },
  good:     { bg: "linear-gradient(150deg, rgba(95,190,145,0.30), rgba(95,190,145,0.09))",   fg: "#A9E6C4" },
  warn:     { bg: "linear-gradient(150deg, rgba(217,165,94,0.30), rgba(217,165,94,0.09))",   fg: "#F0C088" },
  critical: { bg: "linear-gradient(150deg, rgba(208,107,107,0.30), rgba(208,107,107,0.09))", fg: "#F0A9A9" },
};

/* Every tab in this file reads from the admin backend (services/adminApi).
 * Where the schema has no column to answer a question — demographics,
 * engagement, NPS, churn history — the chart renders an explicit "not
 * collected yet" state rather than a seeded stand-in. */

/* Row shape from GET /admin/verification — see routes/verification.ts */
interface PendingVerification {
  id: string;
  id_type: string;
  submitted_at: string;
  contacts: {
    full_name: string;
    owner: { full_name: string } | null;
  } | null;
}

/* Row shape from GET /admin/audit — written by the auditLog middleware. */
interface AuditLogRow {
  id: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  severity: "info" | "warning" | "critical" | null;
  created_at: string;
  metadata?: AuditMeta;
}

/* The Didit check an audit line is about, if it still makes sense to delete it:
   a member starting a check (routes/identity.ts writes target_type
   "identity_verification") or an admin approving / declining one. */
function diditCheckId(log: AuditLogRow): string | null {
  if (!log.target_id) return null;
  if (log.target_type === "identity_verification") return log.target_id;
  if (log.target_type === "identity" && /\/admin\/identity\/[^/]+\/override$/.test(log.action)) return log.target_id;
  return null;
}

const PLAN_COLORS = ["#6E90C9", "#6FAE8B", "#D99A6B", "#F6AD55", "#7E6BD8"];

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric" });
}

// PageId values are kebab-case ("file-cabinet") — this is the only place
// that needs a human label for them, so a formatter beats hand-maintaining
// a ~30-entry map that would silently go stale as screens are added.
function prettyPageLabel(pageId: string): string {
  return pageId.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function formatBytesShort(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? v : Math.round(v * 10) / 10} ${units[i]}`;
}

function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs}s`;
}


/* Shown in place of a chart whose underlying data the platform does not
 * record anywhere. Says what is missing and what would populate it, so the
 * empty panel reads as a known gap rather than a loading failure. */
function NotCollected({ what, how }: { what:string; how:string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center" style={{ padding:"28px 18px", minHeight:120 }}>
      <div style={{ width:34, height:34, borderRadius:"50%", border:"1px dashed rgba(138,154,184,0.45)", marginBottom:10 }}/>
      <div style={{ color:"#B8C8E0", fontSize:15, fontWeight:600 }}>{what} isn't collected yet</div>
      <div style={{ color:"#8A9AB8", fontSize:13.5, marginTop:4, maxWidth:340, lineHeight:1.5 }}>{how}</div>
    </div>
  );
}

type AdminTab = "overview"|"users"|"revenue"|"storage"|"legacy_claims"|"payouts"|"audit"|"compliance"|"continuation"|"analytics"|"notifications"|"admin_roles"|"reports"|"system_health"|"disaster_recovery";

/* ── Reusable chart sub-components ────────────────────────────────── */
function HorizBar({ label, pct, value, color, subtext }: { label:string; pct:number; value?:string|number; color:string; subtext?:string }) {
  const maxW = pct;
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div>
          <span style={{ color:"#E8EDF5", fontSize:16 }}>{label}</span>
          {subtext && <span style={{ color:"#8A9AB8", fontSize:14, marginLeft:6 }}>{subtext}</span>}
        </div>
        <span style={{ color, fontSize:15, fontWeight:700, fontFamily:"var(--font-mono)" }}>
          {value !== undefined ? value : `${pct}%`}
        </span>
      </div>
      <div className="h-2 rounded-full" style={{ background:"rgba(255,255,255,0.08)" }}>
        <div className="h-2 rounded-full transition-all" style={{ width:`${Math.min(maxW,100)}%`, background:color }}/>
      </div>
    </div>
  );
}

function StatChip({ label, value, sub, color }: { label:string; value:string|number; sub?:string; color:string }) {
  return (
    <div className="p-4 rounded-2xl transition-all" style={GLASS}>
      <div style={{ fontFamily:"var(--font-display)", fontSize:27.5, fontWeight:700, color, lineHeight:1.15 }}>{value}</div>
      <div style={{ color:"#EFF2F9", fontSize:14.5, fontWeight:500, marginTop:5 }}>{label}</div>
      {sub && <div style={{ color:"#8A9AB8", fontSize:13, marginTop:2 }}>{sub}</div>}
    </div>
  );
}

function SectionHead({ title, sub }: { title:string; sub?:string }) {
  return (
    <div className="flex items-baseline gap-3 mb-4">
      <div style={{ fontFamily:"var(--font-display)", fontSize:20, fontWeight:600, color:"#EFF2F9" }}>{title}</div>
      {sub && <div style={{ color:"#8A9AB8", fontSize:14.5 }}>{sub}</div>}
    </div>
  );
}

function Card({ children, className = "" }: { children:React.ReactNode; className?:string }) {
  return (
    <div className={`p-5 ${className}`} style={GLASS}>
      {children}
    </div>
  );
}

/* Renders HorizBar rows for a { value: count } breakdown (gender, country,
 * device, referral source, age bucket), or the NotCollected empty state if
 * nobody has answered that field yet. `order` fixes the row order (age
 * buckets); omit it to sort by count descending (everything else). */
function DemographicBars({ counts, reported, totalUsers, labelMap, colors, what, howEmpty, order }: {
  counts: Record<string, number>; reported: number; totalUsers: number;
  labelMap?: Record<string,string>; colors: string[]; what: string; howEmpty: string; order?: string[];
}) {
  if (reported === 0) return <NotCollected what={what} how={howEmpty}/>;
  const entries = order
    ? order.filter(k => counts[k]).map(k => [k, counts[k]] as [string, number])
    : Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="space-y-3">
        {entries.map(([key, cnt], i) => (
          <HorizBar key={key} label={labelMap?.[key] ?? key} pct={(cnt / reported) * 100}
            value={`${Math.round((cnt / reported) * 1000) / 10}% · ${cnt}`} color={colors[i % colors.length]}/>
        ))}
      </div>
      <div style={{ color:"#6B7FA8", fontSize:13, marginTop:12 }}>{reported} of {totalUsers} accounts reported</div>
    </>
  );
}

function VertBar({ label, pct, color, topLabel }: { label:string; pct:number; color:string; topLabel?:string }) {
  const h = Math.round((pct / 100) * 120);
  return (
    <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
      {topLabel && <span style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)" }}>{topLabel}</span>}
      <div style={{ width:"100%", height:120, display:"flex", alignItems:"flex-end" }}>
        <div style={{ width:"100%", height:h, background:color, borderRadius:"4px 4px 0 0" }}/>
      </div>
      <span style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)", textAlign:"center", lineHeight:1.2 }}>{label}</span>
    </div>
  );
}

/* One proportional strip under a breakdown (the Figma "stacked strip"). */
function StackedStrip({ counts, colors, labelMap }: { counts: Record<string, number>; colors: string[]; labelMap?: Record<string, string> }) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
  const sum = entries.reduce((s, [, n]) => s + n, 0);
  if (!sum) return null;
  return (
    <div className="flex gap-0.5 h-3 rounded-full overflow-hidden mt-4" role="img"
      aria-label={entries.map(([k, n]) => `${labelMap?.[k] ?? k} ${Math.round((n / sum) * 100)}%`).join(", ")}>
      {entries.map(([k, n], i) => (
        <div key={k} style={{ flex:n, background:colors[i % colors.length] }} title={`${labelMap?.[k] ?? k} · ${n}`}/>
      ))}
    </div>
  );
}

/* A top-10 list (states, cities): ranked bars, or a numbered list. */
function RankedBars({ rows, reported, total, color, list, what, howEmpty }: {
  rows: { label: string; count: number }[]; reported: number; total: number; color: string; list?: boolean; what: string; howEmpty: string;
}) {
  if (reported === 0) return <NotCollected what={what} how={howEmpty}/>;
  const max = Math.max(1, ...rows.map(r => r.count));
  return (
    <>
      <div className={list ? "space-y-2" : "space-y-3"}>
        {rows.map((r, i) => list ? (
          <div key={r.label} className="flex items-center gap-3">
            <span style={{ color:"#6B7FA8", fontSize:13, fontFamily:"var(--font-mono)", width:20 }}>{i + 1}</span>
            <span style={{ color:"#E8EDF5", fontSize:15, flex:1, minWidth:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{r.label}</span>
            <span style={{ color, fontSize:14, fontFamily:"var(--font-mono)", fontWeight:700 }}>{r.count}</span>
          </div>
        ) : (
          <HorizBar key={r.label} label={`${i + 1}. ${r.label}`} pct={(r.count / max) * 100}
            value={`${Math.round((r.count / reported) * 1000) / 10}% · ${r.count}`} color={color}/>
        ))}
      </div>
      <div style={{ color:"#6B7FA8", fontSize:13, marginTop:12 }}>{reported} of {total} accounts reported</div>
    </>
  );
}

const RELATIONSHIP_LABELS: Record<string, string> = {
  married_partnered:"Married / Partnered", single:"Single", divorced_separated:"Divorced / Separated",
  widowed:"Widowed", prefer_not_to_say:"Prefer not to say",
};
const REFERRAL_LABELS: Record<string, string> = {
  search:"Search engine", social:"Social media", friend:"Friend or family", advisor:"Financial / legal advisor", ad:"Online ad", other:"Other",
};

const WAIVE_REASONS = [
  { id:"white_glove",  label:"White Glove Service client" },
  { id:"partner",      label:"Strategic partner / referral" },
  { id:"charity",      label:"Nonprofit / charitable org" },
  { id:"press",        label:"Press / media / influencer" },
  { id:"beta",         label:"Beta tester / early adopter" },
  { id:"internal",     label:"Internal / employee account" },
  { id:"hardship",     label:"Financial hardship waiver" },
  { id:"other",        label:"Other (see notes)" },
];

function OnboardUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { authUser } = useAuth();
  const PLANS = useAdminPlans();
  const [step, setStep] = useState<"info"|"plan"|"review">("info");
  const [form, setForm] = useState({
    name:"", email:"", phone:"", plan:"foundation",
    subscriptionWaived:false, waiveReason:"white_glove",
    whiteGlove:false, sendWelcome:true, notes:"",
  });
  const [saving, setSaving] = useState(false);
  // How long the waiver lasts (client 12-16).
  const [waiver, setWaiver] = useState<WaiverLength>(DEFAULT_WAIVER);

  const selectedPlan = findAdminPlan(PLANS, form.plan);

  async function submit() {
    if (!form.name.trim() || !form.email.trim()) { toast.error("Name and email are required"); return; }
    if (form.subscriptionWaived && waiver.duration === "custom" && !waiver.until) { toast.error("Choose the date the waiver ends"); return; }
    setSaving(true);
    try {
      await adminApi.post("/users", {
        name: form.name, email: form.email, phone: form.phone || undefined, plan: form.plan,
        subscriptionWaived: form.subscriptionWaived, waiveReason: form.waiveReason, whiteGlove: form.whiteGlove,
        ...(form.subscriptionWaived ? { waiveDuration: waiver.duration, waiveUntil: waiver.duration === "custom" ? waiver.until : undefined } : {}),
        notes: form.notes || undefined, sendWelcome: form.sendWelcome,
      });
      onCreated();
      toast.success(`${form.name} onboarded${form.subscriptionWaived ? " · Subscription waived" : ""}${form.whiteGlove ? " · White Glove assigned" : ""}${form.sendWelcome ? " · Invite emailed" : ""}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create the account");
    } finally {
      setSaving(false);
    }
  }

  const CARD: React.CSSProperties = { background:"#101728", border:"1px solid rgba(91,110,225,0.16)", borderRadius:20 };
  const INPUT: React.CSSProperties = { background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)", color:"#FFFFFF", fontSize:16, outline:"none", borderRadius:10, padding:"8px 12px", width:"100%" };
  const MONO_S: React.CSSProperties = { fontFamily:"var(--font-mono)" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background:"rgba(0,0,0,0.6)", backdropFilter:"blur(8px)" }}>
      <div className="w-full max-w-lg rounded-2xl overflow-hidden" style={{ ...CARD, maxHeight:"92vh", overflowY:"auto" }}>

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 z-10" style={{ background:"#0A0F1A", borderColor:"rgba(91,110,225,0.2)" }}>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl p-2" style={{ background:"rgba(91,110,225,0.08)" }}>
              <UserPlus size={16} color="#FFFFFF"/>
            </div>
            <div>
              <div style={{ fontFamily:"var(--font-display)", fontSize:20, color:"#E8EDF5" }}>Manually Onboard User</div>
              <div style={{ color:"#8A9AB8", fontSize:14, ...MONO_S }}>
                {step === "info" ? "1 · Contact Information" : step === "plan" ? "2 · Package & Billing" : "3 · Review & Create"}
              </div>
            </div>
          </div>
          <button onClick={onClose} style={{ color:"#8A9AB8" }}><X size={16}/></button>
        </div>

        <div className="p-6 space-y-5">

          {/* ── Step 1: Contact Info ── */}
          {step === "info" && (
            <>
              {[
                { label:"FULL NAME *",    key:"name",  ph:"e.g. Dorothy Henderson",    type:"text" },
                { label:"EMAIL ADDRESS *",key:"email", ph:"their-email@example.com",   type:"email" },
                { label:"PHONE NUMBER",   key:"phone", ph:"+1 (555) 000-0000",         type:"tel" },
              ].map(f => (
                <div key={f.key}>
                  <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:5 }}>{f.label}</label>
                  <input type={f.type} value={(form as any)[f.key]} placeholder={f.ph}
                    onChange={e => setForm(p => ({ ...p, [f.key]:e.target.value }))} style={INPUT}/>
                </div>
              ))}

              {/* White Glove toggle */}
              <div className="flex items-center justify-between p-4 rounded-2xl" style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)" }}>
                <div>
                  <div className="flex items-center gap-2">
                    <Star size={14} color="#FFFFFF"/>
                    <span style={{ color:"#E8EDF5", fontSize:16, fontWeight:600 }}>White Glove Service</span>
                  </div>
                  <div style={{ color:"#8A9AB8", fontSize:14, marginTop:2 }}>Assign a dedicated FPD concierge to assist this user</div>
                </div>
                <button onClick={() => setForm(p => ({ ...p, whiteGlove:!p.whiteGlove, subscriptionWaived: !p.whiteGlove || p.subscriptionWaived }))}
                  style={{ color:form.whiteGlove?"#6FAE8B":"#8A9AB8" }}>
                  {form.whiteGlove ? <ToggleRight size={28}/> : <ToggleLeft size={28}/>}
                </button>
              </div>

              <div>
                <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:5 }}>ADMIN NOTES (optional)</label>
                <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes:e.target.value }))} rows={2}
                  placeholder="e.g. Client's daughter called on their behalf. Needs full setup assistance."
                  className="w-full resize-none" style={INPUT}/>
              </div>

              <button onClick={() => {
                if (!form.name.trim() || !form.email.trim()) { toast.error("Name and email are required"); return; }
                setStep("plan");
              }} className="w-full py-3 rounded-2xl font-bold text-sm"
                style={{ background:"linear-gradient(135deg,#5B6EE1,#5B6EE1)", color:"#F0F4FA" }}>
                Continue to Package Selection →
              </button>
            </>
          )}

          {/* ── Step 2: Plan & Billing ── */}
          {step === "plan" && (
            <>
              <div>
                <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:10 }}>SELECT SUBSCRIPTION PACKAGE</label>
                <div className="space-y-2">
                  {PLANS.map(plan => (
                    <button key={plan.id} onClick={() => setForm(p => ({ ...p, plan:plan.id }))}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-2xl transition-all"
                      style={{ background:form.plan===plan.id?`${plan.color}10`:"rgba(91,110,225,0.03)",
                        border:`1.5px solid ${form.plan===plan.id?plan.color:"rgba(91,110,225,0.12)"}` }}>
                      <div className="flex items-center gap-3">
                        <div style={{ width:10, height:10, borderRadius:"50%", background:plan.color, flexShrink:0 }}/>
                        <div className="text-left">
                          <div style={{ color:"#E8EDF5", fontSize:16, fontWeight:600 }}>{plan.name}</div>
                          <div style={{ color:"#8A9AB8", fontSize:14 }}>{plan.storage} storage</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div style={{ color:plan.color, fontFamily:"var(--font-display)", fontSize:20, fontWeight:700 }}>
                          {form.subscriptionWaived ? <span style={{ textDecoration:"line-through", color:"#8A9AB8", fontSize:16 }}>${plan.price}/mo</span> : `$${plan.price}/mo`}
                        </div>
                        {form.plan===plan.id && <CheckCircle size={14} color={plan.color}/>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Subscription waiver */}
              <div className="rounded-2xl overflow-hidden" style={{ border:`2px solid ${form.subscriptionWaived?"rgba(72,187,120,0.4)":"rgba(91,110,225,0.15)"}` }}>
                <div className="flex items-center justify-between px-4 py-3"
                  style={{ background:form.subscriptionWaived?"rgba(72,187,120,0.08)":"rgba(91,110,225,0.04)" }}>
                  <div className="flex items-center gap-2">
                    <Gift size={15} color={form.subscriptionWaived?"#48BB78":"#5B6EE1"}/>
                    <div>
                      <div style={{ color:"#E8EDF5", fontSize:16, fontWeight:600 }}>Waive Subscription Fee</div>
                      <div style={{ color:"#8A9AB8", fontSize:14 }}>User gets full access at $0/mo</div>
                    </div>
                  </div>
                  <button onClick={() => setForm(p => ({ ...p, subscriptionWaived:!p.subscriptionWaived }))}
                    style={{ color:form.subscriptionWaived?"#D99A6B":"#8A9AB8" }}>
                    {form.subscriptionWaived ? <ToggleRight size={28}/> : <ToggleLeft size={28}/>}
                  </button>
                </div>
                {form.subscriptionWaived && (
                  <div className="px-4 py-3 border-t" style={{ borderColor:"rgba(72,187,120,0.2)" }}>
                    <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:6 }}>WAIVER REASON</label>
                    <div className="grid grid-cols-2 gap-2">
                      {WAIVE_REASONS.map(r => (
                        <button key={r.id} onClick={() => setForm(p => ({ ...p, waiveReason:r.id }))}
                          className="px-3 py-2 rounded-xl text-xs text-left transition-all"
                          style={{ background:form.waiveReason===r.id?"rgba(72,187,120,0.1)":"rgba(91,110,225,0.04)",
                            border:`1px solid ${form.waiveReason===r.id?"#48BB78":"rgba(91,110,225,0.1)"}`,
                            color:form.waiveReason===r.id?"#D99A6B":"#8A9AB8", fontWeight:form.waiveReason===r.id?600:400 }}>
                          {r.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ marginTop: 12 }}><WaiverLengthPicker value={waiver} onChange={setWaiver}/></div>
                  </div>
                )}
              </div>

              {/* Send welcome email toggle */}
              <div className="flex items-center justify-between p-3 rounded-2xl" style={{ background:"rgba(91,110,225,0.04)", border:"1px solid rgba(91,110,225,0.1)" }}>
                <div className="flex items-center gap-2">
                  <Send size={13} color="#FFFFFF"/>
                  <span style={{ color:"#E8EDF5", fontSize:16 }}>Send welcome email to user</span>
                </div>
                <button onClick={() => setForm(p => ({ ...p, sendWelcome:!p.sendWelcome }))}
                  style={{ color:form.sendWelcome?"#6E90C9":"#8A9AB8" }}>
                  {form.sendWelcome ? <ToggleRight size={26}/> : <ToggleLeft size={26}/>}
                </button>
              </div>

              <div className="flex gap-3">
                <button onClick={() => setStep("info")} className="px-5 py-3 rounded-2xl text-sm"
                  style={{ background:"rgba(91,110,225,0.06)", color:"#8A9AB8" }}>← Back</button>
                <button onClick={() => setStep("review")} className="flex-1 py-3 rounded-2xl font-bold text-sm"
                  style={{ background:"linear-gradient(135deg,#5B6EE1,#5B6EE1)", color:"#F0F4FA" }}>
                  Review & Create Account →
                </button>
              </div>
            </>
          )}

          {/* ── Step 3: Review ── */}
          {step === "review" && (
            <>
              <div className="rounded-2xl overflow-hidden" style={{ border:"1px solid rgba(91,110,225,0.15)" }}>
                {[
                  { label:"Name",    value:form.name },
                  { label:"Email",   value:form.email },
                  { label:"Phone",   value:form.phone || "—" },
                  // A plan is only given without payment when an admin comps it (fee
                  // waived). Otherwise the account has no plan until it pays by card
                  // (there is no free plan, migration 059).
                  { label:"Package", value: form.subscriptionWaived
                    ? `${selectedPlan.name} · ${selectedPlan.storage} (comped by admin)`
                    : `No plan until they pay — they choose ${selectedPlan.name} or another plan at checkout` },
                  { label:"Monthly", value:form.subscriptionWaived ? "Comped (fee waived)" : `$${selectedPlan.price.toFixed(2)}/mo, paid by card` },
                  { label:"Waiver",  value:form.subscriptionWaived ? (WAIVE_REASONS.find(r=>r.id===form.waiveReason)?.label ?? "—") : "None" },
                  { label:"White Glove", value:form.whiteGlove ? "✓ Assigned" : "No" },
                  { label:"Welcome Email", value:form.sendWelcome ? "Will be sent" : "Skip" },
                ].map((row, i) => (
                  <div key={row.label} className="flex items-center px-4 py-3"
                    style={{ background:i%2===0?"transparent":"rgba(255,255,255,0.025)", borderBottom:"1px solid rgba(91,110,225,0.06)" }}>
                    <span style={{ color:"#8A9AB8", fontSize:14, width:120, flexShrink:0, ...MONO_S }}>{row.label.toUpperCase()}</span>
                    <span style={{ color:row.label==="Monthly"&&form.subscriptionWaived?"#D99A6B":row.label==="White Glove"&&form.whiteGlove?"#6FAE8B":"#E8EDF5", fontSize:16, fontWeight:500 }}>{row.value}</span>
                  </div>
                ))}
              </div>

              {form.notes && (
                <div className="px-4 py-3 rounded-2xl" style={{ background:"rgba(91,110,225,0.05)", border:"1px solid rgba(91,110,225,0.1)" }}>
                  <div style={{ color:"#8A9AB8", fontSize:12.5, ...MONO_S, marginBottom:4 }}>ADMIN NOTES</div>
                  <div style={{ color:"#8A9AB8", fontSize:15 }}>{form.notes}</div>
                </div>
              )}

              {form.subscriptionWaived && (
                <div className="flex items-start gap-2 px-4 py-3 rounded-2xl" style={{ background:"rgba(72,187,120,0.06)", border:"1px solid rgba(72,187,120,0.2)" }}>
                  <Gift size={13} color="#FFFFFF" style={{ marginTop:1 }}/>
                  <p style={{ color:"#D99A6B", fontSize:15 }}>
                    <strong>Subscription waived.</strong> This account will be created with full {selectedPlan.name} access at $0/mo. The waiver and reason are logged in the audit trail.
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={() => setStep("plan")} className="px-5 py-3 rounded-2xl text-sm"
                  style={{ background:"rgba(91,110,225,0.06)", color:"#8A9AB8" }}>← Back</button>
                <button onClick={submit} disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm"
                  style={{ background:"linear-gradient(135deg,#5B6EE1,#5B6EE1)", color:"#F0F4FA", opacity:saving?0.7:1 }}>
                  <UserPlus size={15}/>{saving ? "Creating Account…" : "Create Account"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface TopMetric {
  label: string; value: string; color: string; tone: string;
  icon: React.ReactNode; change?: number; lowerBetter?: boolean; note?: string;
}

/* KPI row. `change` is only set where the trend endpoint actually returns a
 * previous month to compare against — a metric with no prior period shows its
 * current value and no delta rather than an invented percentage. */
function buildTopMetrics(
  overview: { totalUsers: number; mrr: number; userGrowthPct?: number | null } | null,
  trend: { month: string; mrr: number; overage: number; affiliates: number }[],
  avgStorageGb: number | null,
  churn: { monthlyPct: number | null; churned: number; liveAtStart: number } | null,
): TopMetric[] {
  const cur = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const pctChange = (now: number, before: number): number | undefined =>
    prev && before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : undefined;

  const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
  const monthLabel = cur ? new Date(`${cur.month}-01T00:00:00`).toLocaleDateString("en-US", { month:"short" }) : "";

  return [
    { label:"Total Users", value: overview ? overview.totalUsers.toLocaleString() : "—",
      change: overview?.userGrowthPct ?? undefined,
      color:"#6E90C9", tone:"accent", icon:<Users size={16}/>,
      note:"Change since the start of this month" },
    { label:"Monthly Recurring Revenue", value: overview ? money(overview.mrr) : "—",
      color:"#D99A6B", tone:"warn", icon:<DollarSign size={16}/>,
      note:"Paid card subscriptions · yearly ÷ 12 · comps excluded" },
    { label: cur ? `Overage Revenue (${monthLabel})` : "Overage Revenue", value: cur ? money(cur.overage) : "—",
      change: cur && prev ? pctChange(cur.overage, prev.overage) : undefined,
      color:"#6FAE8B", tone:"good", icon:<TrendingUp size={16}/> },
    { label: cur ? `Affiliate Payouts (${monthLabel})` : "Affiliate Payouts", value: cur ? money(cur.affiliates) : "—",
      change: cur && prev ? pctChange(cur.affiliates, prev.affiliates) : undefined,
      color:"#F6AD55", tone:"mint", icon:<Handshake size={16}/> },
    { label:"Avg Storage/User", value: avgStorageGb != null ? `${avgStorageGb} GB` : "—",
      color:"#6E90C9", tone:"sky", icon:<HardDrive size={16}/>,
      note:"Current billing period" },
    { label:"Churn Rate", value: churn?.monthlyPct != null ? `${churn.monthlyPct}%` : "—", color:"#FC8181", lowerBetter:true, tone:"critical", icon:<TrendingDown size={16}/>,
      note: churn ? (churn.liveAtStart ? `Paid plans ended in the last 30 days (${churn.churned} of ${churn.liveAtStart})` : "No paid plans 30 days ago to measure against") : "Last 30 days, paid plans" },
  ];
}

/* ─────────────────────────────────────────────────────────────────
   PUSH NOTIFICATION CENTER
   ───────────────────────────────────────────────────────────────── */

type NotifType = "marketing" | "feature" | "update" | "alert" | "reminder";
type NotifTarget = "all" | "none" | "starter" | "foundation" | "family_archive" | "legacy_pro" | "legacy_vault" | "white_glove";

interface SentNotification {
  id: string; title: string; body: string; type: NotifType; target: NotifTarget;
  sentAt: string; sentBy: string; delivered: number; opened: number; openRate: number;
  scheduled: boolean; scheduledFor?: string;
  /** sent | scheduled | sending | cancelled | failed (migration 054) */
  status: string;
}

const NOTIF_TYPE_COLORS: Record<NotifType, string> = {
  marketing:"#F7931A", feature:"#5B6EE1", update:"#5BA7D6",
  alert:"#FC8181", reminder:"#48BB78",
};

/* Keys must match NotifTarget — the previous map was keyed on plan names that
   no longer exist ("essential"/"premium"/"enterprise"), so three segments
   silently rendered as undefined. */
const TARGET_LABELS: Record<NotifTarget, string> = {
  all:"All Users", none:"No plan yet", starter:"Starter", foundation:"Foundation",
  family_archive:"Legacy Archive", legacy_pro:"Legacy Pro",
  legacy_vault:"Legacy Vault", white_glove:"White Glove Clients",
};

/* Audience size per segment, counted from the live plan mix. White Glove has
   no plan id of its own, so it has no count to report. */
function targetCounts(usersByPlan: Record<string, number>, totalUsers: number): Record<NotifTarget, number | null> {
  return {
    all: totalUsers,
    none: usersByPlan["none"] ?? 0,
    starter: usersByPlan["starter"] ?? 0,
    foundation: usersByPlan["foundation"] ?? 0,
    family_archive: usersByPlan["family_archive"] ?? 0,
    legacy_pro: usersByPlan["legacy_pro"] ?? 0,
    legacy_vault: usersByPlan["legacy_vault"] ?? 0,
    white_glove: null,
  };
}

/* DB row shape returned by GET /admin/notifications — see routes/notifications.ts */
interface DBCampaign {
  id: string; title: string; body: string; notification_type: NotifType; target_segment: NotifTarget;
  sent_at: string; delivered_count: number; opened_count: number;
  is_scheduled: boolean; scheduled_for: string | null; status: string | null;
  sender: { email: string; full_name: string } | null;
}

function mapCampaign(n: DBCampaign): SentNotification {
  return {
    id: n.id, title: n.title, body: n.body, type: n.notification_type, target: n.target_segment,
    sentAt: new Date(n.sent_at).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric" })
      + " · " + new Date(n.sent_at).toLocaleTimeString("en-US", { hour:"2-digit", minute:"2-digit" }),
    sentBy: n.sender?.email ?? n.sender?.full_name ?? "—",
    delivered: n.delivered_count, opened: n.opened_count, openRate: 0,
    scheduled: n.is_scheduled,
    scheduledFor: n.scheduled_for
      ? new Date(n.scheduled_for).toLocaleString("en-US", { month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit" })
      : undefined,
    status: n.status ?? "sent",
  };
}

function PushNotificationCenter({ usersByPlan, totalUsers }: { usersByPlan: Record<string, number>; totalUsers: number }) {
  /* A send writes push_notifications + a `notifications` row per recipient
     (real in-app delivery), device push when enabled, and email for the
     email channels (lib/campaigns.ts). A scheduled campaign is sent by the
     hourly job once its time comes. Opens are not tracked. */
  const { data: historyData, loading: historyLoading, refetch: refetchHistory } = useAdminFetch(
    () => adminApi.get<{ notifications: DBCampaign[] }>("/notifications"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const history = (historyData?.notifications ?? []).map(mapCampaign);
  const [view, setView] = useState<"compose"|"history">("compose");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<NotifType>("marketing");
  const [target, setTarget] = useState<NotifTarget>("all");
  const [scheduleMode, setScheduleMode] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState(false);
  const [channel, setChannel] = useState<"push"|"email"|"both">("push");

  const CARD: React.CSSProperties = { background:"#101728", border:"1px solid rgba(91,110,225,0.16)", borderRadius:20 };
  const INPUT: React.CSSProperties = { background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)", color:"#FFFFFF", fontSize:16, outline:"none", borderRadius:10, padding:"8px 12px", width:"100%" };
  const MONO_S: React.CSSProperties = { fontFamily:"var(--font-mono)" };

  const counts = targetCounts(usersByPlan, totalUsers);
  const recipientCount = counts[target];
  const recipientLabel = recipientCount === null ? "an untracked number of" : recipientCount.toLocaleString();

  async function send() {
    if (!title.trim()) { toast.error("Notification title is required"); return; }
    if (!body.trim()) { toast.error("Message body is required"); return; }
    setSending(true);
    try {
      if (scheduleMode && !scheduleDate) { toast.error("Pick when to send it"); setSending(false); return; }
      const res = await adminApi.post<{ scheduled?: boolean; pushConfigured: boolean; pushSent?: number; emailSent?: number; emailSkipped?: number; recipients?: number }>("/notifications", {
        title, body, type, target, channel,
        scheduled: scheduleMode,
        // datetime-local has no zone; send the admin's local time as an instant.
        scheduledFor: scheduleMode ? new Date(scheduleDate).toISOString() : undefined,
      });
      if (res.scheduled) {
        toast.success(`🗓️ Scheduled for ${new Date(scheduleDate).toLocaleString("en-US", { month:"short", day:"numeric", hour:"numeric", minute:"2-digit" })} — it goes out within the hour after that time.`);
        setTitle(""); setBody(""); setType("marketing"); setTarget("all"); setScheduleMode(false); setScheduleDate("");
        setView("history");
        refetchHistory();
        return;
      }
      // In-app always lands. Real device push only reaches users who've
      // enabled it on a device (AccountSettings > Notifications) — report
      // the true count rather than implying every recipient got a push.
      const emailNote = channel !== "push"
        ? ` — emailed ${res.emailSent ?? 0}${res.emailSkipped ? ` (${res.emailSkipped} opted out or had no address)` : ""}`
        : "";
      const pushNote = channel === "email" ? emailNote : (!res.pushConfigured
        ? " (in-app only — device push isn't configured on the server yet)"
        : (res.pushSent ?? 0) > 0
          ? ` — ${res.pushSent} device${res.pushSent === 1 ? "" : "s"} got a real push`
          : " (no recipients have push notifications enabled yet)") + emailNote;
      toast.success(`🔔 Notification sent to ${(res.recipients ?? 0).toLocaleString()} users${pushNote}`);
      setTitle(""); setBody(""); setType("marketing"); setTarget("all"); setScheduleMode(false); setScheduleDate("");
      setView("history");
      refetchHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send notification");
    } finally {
      setSending(false);
    }
  }

  const totalDelivered = history.reduce((s,n) => s+n.delivered, 0);
  // Open tracking needs a delivery provider webhook; nothing reports it back today.

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label:"Campaigns Sent",        value:history.filter(n=>n.status==="sent").length, color:"#6E90C9" },
          { label:"Total Delivered",       value:totalDelivered.toLocaleString(), color:"#D99A6B" },
          { label:"Avg Open Rate",         value:"—",                             color:"#6FAE8B" },
          { label:"Scheduled / Pending",   value:history.filter(n=>n.status==="scheduled" || n.status==="sending").length, color:"#F6AD55" },
        ].map(s => (
          <div key={s.label} className="p-4 rounded-2xl" style={CARD}>
            <div style={{ fontFamily:"var(--font-display)", fontSize:32.5, color:s.color }}>{s.value}</div>
            <div style={{ color:"#8A9AB8", fontSize:15, marginTop:2 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 p-1 rounded-2xl w-fit" style={{ background:"#0F1624", border:"1px solid rgba(91,110,225,0.18)" }}>
        {[["compose","✏️ Compose"],["history","📋 Sent History"]].map(([id,label]) => (
          <button key={id} onClick={() => setView(id as any)}
            className="px-5 py-2 rounded-xl text-sm font-semibold transition-all"
            style={{ background:view===id?"linear-gradient(180deg,#7E6BD8,#5B6EE1)":"transparent", color:view===id?"#fff":"#8A9AB8" }}>
            {label}
          </button>
        ))}
      </div>

      {/* ── Compose ── */}
      {view === "compose" && (
        <div className="grid md:grid-cols-2 gap-5">
          {/* Form */}
          <div className="p-6 rounded-2xl space-y-4" style={CARD}>
            <div style={{ fontFamily:"var(--font-display)", fontSize:20, color:"#E8EDF5" }}>Compose Push Notification</div>

            {/* Type */}
            <div>
              <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:7 }}>NOTIFICATION TYPE</label>
              <div className="flex flex-wrap gap-2">
                {(Object.entries(NOTIF_TYPE_COLORS) as [NotifType,string][]).map(([id, color]) => (
                  <button key={id} onClick={() => setType(id)}
                    className="px-3 py-1.5 rounded-2xl text-xs font-bold capitalize transition-all"
                    style={{ background:type===id?`${color}15`:"rgba(91,110,225,0.04)",
                      border:`1px solid ${type===id?color:"rgba(91,110,225,0.12)"}`,
                      color:type===id?color:"#8A9AB8" }}>
                    {id}
                  </button>
                ))}
              </div>
            </div>

            {/* Target audience */}
            <div>
              <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:7 }}>TARGET AUDIENCE</label>
              <div className="flex flex-wrap gap-2">
                {(Object.entries(TARGET_LABELS) as [NotifTarget,string][]).map(([id, label]) => (
                  <button key={id} onClick={() => setTarget(id)}
                    className="px-3 py-1.5 rounded-2xl text-xs font-bold transition-all"
                    style={{ background:target===id?"rgba(91,110,225,0.1)":"rgba(91,110,225,0.04)",
                      border:`1px solid ${target===id?"#5B6EE1":"rgba(91,110,225,0.12)"}`,
                      color:target===id?"#6E90C9":"#8A9AB8" }}>
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ color:"#D99A6B", fontSize:14, marginTop:6 }}>
                📣 Will reach <strong>{recipientLabel}</strong> users
              </div>
            </div>

            {/* Delivery channel. Email goes through SendGrid and skips anyone who
                turned email notifications off (notification_preferences). */}
            <div>
              <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:7 }}>DELIVERY CHANNEL</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {([
                  { id:"push",  label:"Push", icon:"🔔", desc:"In-app + real device push", disabled:false },
                  { id:"email", label:"Email", icon:"✉️", desc:"Email only (respects each user's preference)", disabled:false },
                  { id:"both",  label:"Push & Email", icon:"📡", desc:"In-app, device push and email", disabled:false },
                ] as const).map(ch => (
                  <button key={ch.id} onClick={() => !ch.disabled && setChannel(ch.id)} disabled={ch.disabled}
                    className="flex flex-col items-center gap-1.5 px-3 py-3 rounded-2xl text-center transition-all relative"
                    style={{ background:channel===ch.id?"rgba(91,110,225,0.1)":"rgba(91,110,225,0.03)",
                      border:`1px solid ${channel===ch.id?"#5B6EE1":"rgba(91,110,225,0.12)"}`,
                      opacity:ch.disabled?0.45:1, cursor:ch.disabled?"not-allowed":"pointer" }}>
                    <span style={{ fontSize:22.5 }}>{ch.icon}</span>
                    <span style={{ fontSize:14, fontWeight:700, color:channel===ch.id?"#6E90C9":"#8A9AB8" }}>{ch.label}</span>
                    <span style={{ fontSize:11, color:"#8A9AB8", lineHeight:1.3 }}>{ch.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <div>
              <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:5 }}>
                NOTIFICATION TITLE * <span style={{ color:"#8A9AB8" }}>({title.length}/65 chars)</span>
              </label>
              <input value={title} onChange={e => setTitle(e.target.value.slice(0,65))}
                placeholder="e.g. 🎉 New Feature: Document Scanner" style={INPUT}/>
            </div>

            {/* Body */}
            <div>
              <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:5 }}>
                MESSAGE * <span style={{ color:"#8A9AB8" }}>({body.length}/240 chars)</span>
              </label>
              <textarea value={body} onChange={e => setBody(e.target.value.slice(0,240))} rows={4}
                placeholder="Write your message here. Keep it concise — push notifications are most effective at 100 characters or less."
                className="w-full resize-none" style={INPUT}/>
            </div>

            {/* Schedule toggle */}
            <div className="flex items-center justify-between p-3 rounded-2xl"
              style={{ background:"rgba(91,110,225,0.04)", border:"1px solid rgba(91,110,225,0.1)" }}>
              <div>
                <div style={{ color:"#E8EDF5", fontSize:16, fontWeight:500 }}>Schedule for later</div>
                <div style={{ color:"#8A9AB8", fontSize:14 }}>Send at a specific date and time</div>
              </div>
              <button onClick={() => setScheduleMode(!scheduleMode)}
                style={{ color:scheduleMode?"#6E90C9":"#8A9AB8" }}>
                {scheduleMode ? <ToggleRight size={26}/> : <ToggleLeft size={26}/>}
              </button>
            </div>
            {scheduleMode && (
              <div>
                <label style={{ color:"#8A9AB8", fontSize:14, ...MONO_S, display:"block", marginBottom:5 }}>SCHEDULE DATE & TIME</label>
                <input type="datetime-local" value={scheduleDate}
                  onChange={e => setScheduleDate(e.target.value)} style={INPUT}/>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setPreview(!preview)}
                className="flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-semibold"
                style={{ background:"rgba(91,110,225,0.08)", color:"#6E90C9" }}>
                {preview ? "Hide Preview" : "Preview"}
              </button>
              <button onClick={send} disabled={sending}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm"
                style={{ background:"linear-gradient(135deg,#5B6EE1,#5B6EE1)", color:"#F0F4FA",
                  boxShadow:"0 0 20px rgba(91,110,225,0.3)", opacity:sending?0.7:1 }}>
                <Bell size={15}/>
                {sending ? "Sending…" : `${scheduleMode ? "Schedule" : "Send"} ${channel === "email" ? "Email" : channel === "both" ? "Push & Email" : "Push"} → ${recipientLabel} Users`}
              </button>
            </div>
          </div>

          {/* Live preview */}
          <div className="space-y-4">
            <div className="p-5 rounded-2xl" style={CARD}>
              <div style={{ color:"#8A9AB8", fontSize:15, fontFamily:"var(--font-mono)", marginBottom:12 }}>LIVE PREVIEW</div>

              {/* Mobile push notification mockup */}
              <div className="rounded-2xl p-4 space-y-3" style={{ background:"#1A1A2E", border:"1px solid rgba(255,255,255,0.1)" }}>
                <div style={{ color:"rgba(255,255,255,0.4)", fontSize:12.5, fontFamily:"var(--font-mono)" }}>LOCK SCREEN NOTIFICATION</div>
                <div className="flex items-start gap-3 p-3 rounded-2xl"
                  style={{ background:"rgba(255,255,255,0.08)", backdropFilter:"blur(10px)" }}>
                  <div className="flex items-center justify-center rounded-2xl flex-shrink-0"
                    style={{ width:36, height:36, background:"linear-gradient(135deg,#5B6EE1,#5B6EE1)" }}>
                    <Bell size={18} color="#fff"/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div style={{ color:"#E8EDF5", fontSize:16, fontWeight:600, marginBottom:2 }}>
                      {title || "Notification Title"}
                    </div>
                    <div style={{ color:"rgba(255,255,255,0.6)", fontSize:15, lineHeight:1.5 }} className="line-clamp-2">
                      {body || "Your notification message will appear here…"}
                    </div>
                    <div style={{ color:"rgba(255,255,255,0.3)", fontSize:12.5, marginTop:4 }}>
                      Final Pass Down · now
                    </div>
                  </div>
                </div>
              </div>

              {/* In-app notification preview */}
              <div className="mt-4 rounded-2xl p-4 space-y-3" style={{ background:"rgba(255,255,255,0.05)", border:"1px solid rgba(91,110,225,0.25)" }}>
                <div style={{ color:"#8A9AB8", fontSize:12.5, fontFamily:"var(--font-mono)" }}>IN-APP NOTIFICATION</div>
                <div className="flex items-start gap-3 px-4 py-3 rounded-2xl"
                  style={{ background:"rgba(91,110,225,0.06)", border:"1px solid rgba(91,110,225,0.1)" }}>
                  <div className="rounded-full flex-shrink-0"
                    style={{ width:8, height:8, marginTop:5, background:NOTIF_TYPE_COLORS[type], boxShadow:`0 0 8px ${NOTIF_TYPE_COLORS[type]}` }}/>
                  <div>
                    <div style={{ color:"#FFFFFF", fontSize:16, fontWeight:600 }}>{title || "Notification Title"}</div>
                    <div style={{ color:"#8A9AB8", fontSize:15, marginTop:2 }}>{body || "Message preview…"}</div>
                    <div style={{ color:"#5A6A88", fontSize:12.5, marginTop:4 }}>just now</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Tips */}
            <div className="p-4 rounded-2xl" style={{ background:"rgba(91,110,225,0.04)", border:"1px solid rgba(91,110,225,0.12)" }}>
              <div style={{ color:"#6E90C9", fontSize:14, fontFamily:"var(--font-mono)", fontWeight:700, marginBottom:8 }}>BEST PRACTICES</div>
              <ul className="space-y-1.5">
                {[
                  "Keep titles under 50 characters for full display on all devices",
                  "Short, specific messages are easier to read on a phone lock screen",
                  "Say what the reader should do next, and where to find it",
                  "Schedule announcements for daytime in your members' time zone",
                ].map(tip => (
                  <li key={tip} className="flex items-start gap-2">
                    <div style={{ width:4, height:4, borderRadius:"50%", background:"#5B6EE1", marginTop:6, flexShrink:0 }}/>
                    <span style={{ color:"#8A9AB8", fontSize:15, lineHeight:1.6 }}>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ── History ── */}
      {view === "history" && (
        <div className="space-y-3">
          {!historyLoading && history.length === 0 && (
            <div className="p-8 rounded-2xl text-center" style={CARD}>
              <div style={{ color:"#B8C8E0", fontSize:15.5, fontWeight:600 }}>No notifications sent yet</div>
              <div style={{ color:"#8A9AB8", fontSize:14, marginTop:6, lineHeight:1.6 }}>
                Notifications you send from here land in each recipient's Notification tab in real time.
              </div>
            </div>
          )}
          {history.map(n => (
            <div key={n.id} className="p-5 rounded-2xl" style={CARD}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center rounded-2xl flex-shrink-0"
                    style={{ width:40, height:40, background:`${NOTIF_TYPE_COLORS[n.type]}15`, color:NOTIF_TYPE_COLORS[n.type] }}>
                    <Bell size={18}/>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5" }}>{n.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold capitalize"
                        style={{ background:`${NOTIF_TYPE_COLORS[n.type]}15`, color:NOTIF_TYPE_COLORS[n.type], fontFamily:"var(--font-mono)" }}>
                        {n.type}
                      </span>
                      {n.status !== "sent" && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase"
                          style={{ background: n.status === "failed" || n.status === "cancelled" ? "rgba(252,129,129,0.12)" : "rgba(246,173,85,0.12)",
                            color: n.status === "failed" || n.status === "cancelled" ? "#FC8181" : "#F6AD55", fontFamily:"var(--font-mono)" }}>
                          {n.status}
                        </span>
                      )}
                      {n.status === "scheduled" && (
                        <button onClick={async () => {
                          try { await adminApi.post(`/notifications/${n.id}/cancel`); toast.success("Scheduled notification cancelled"); refetchHistory(); }
                          catch (err) { toast.error(err instanceof Error ? err.message : "Could not cancel"); }
                        }} className="px-2 py-0.5 rounded-full text-xs font-bold"
                          style={{ background:"rgba(252,129,129,0.1)", color:"#FC8181", border:"1px solid rgba(252,129,129,0.3)", fontFamily:"var(--font-mono)", cursor:"pointer" }}>
                          CANCEL
                        </button>
                      )}
                    </div>
                    <div style={{ color:"#8A9AB8", fontSize:15, marginTop:3, lineHeight:1.5 }}>{n.body}</div>
                    <div style={{ color:"#8A9AB8", fontSize:14, marginTop:4 }}>
                      {n.status === "scheduled" || n.status === "cancelled" ? `Scheduled for: ${n.scheduledFor ?? "—"}` : `Sent: ${n.sentAt}`} · Target: {TARGET_LABELS[n.target]}
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="px-3 py-2 rounded-2xl" style={{ background:"rgba(255,255,255,0.06)" }}>
                  <div style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)" }}>DELIVERED</div>
                  <div style={{ color:"#6E90C9", fontSize:20, fontWeight:700, fontFamily:"var(--font-display)" }}>{n.delivered.toLocaleString()}</div>
                </div>
                <div className="px-3 py-2 rounded-2xl" style={{ background:"rgba(255,255,255,0.06)" }}>
                  <div style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)" }}>OPENED</div>
                  <div style={{ color:"#8A9AB8", fontSize:20, fontWeight:700, fontFamily:"var(--font-display)" }}>—</div>
                </div>
                <div className="px-3 py-2 rounded-2xl" style={{ background:"rgba(255,255,255,0.06)" }}>
                  <div style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)" }}>OPEN RATE</div>
                  <div style={{ color:"#8A9AB8", fontSize:20, fontWeight:700, fontFamily:"var(--font-display)" }}>—</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* DB row shape returned by GET /admin/users (list) — see routes/users.ts */
interface DBUserRow {
  id: string; email: string; full_name: string; phone: string | null; avatar_url: string | null;
  plan: string; plan_status: "active" | "paused" | "cancelled" | "past_due";
  is_admin: boolean; email_verified: boolean; created_at: string;
  contact_count: number; used_bytes: number;
  subscription_waived: boolean; waive_reason: string | null; white_glove: boolean; admin_notes: string | null; onboarded_by: string | null;
  /* Set by Mark Deceased (migration 027). */
  deceased_at: string | null;
}

/* Permission module(s) each Command Center tab reads (any one is enough).
   Tabs with no entry (System Health, Reports) carry their own per-item
   checks. Keep in step with the gates in supabase/functions/server/index.tsx. */
const TAB_MODULES: Partial<Record<AdminTab, string[]>> = {
  overview: ["analytics", "overview"], analytics: ["analytics"], users: ["users"],
  revenue: ["analytics", "revenue"], storage: ["analytics", "storage"],
  legacy_claims: ["legacy_management"], payouts: ["payouts"], continuation: ["continuation"],
  audit: ["audit"], compliance: ["audit"], disaster_recovery: ["users"], notifications: ["notifications"],
  admin_roles: ["admin_team"],
};

export function MasterAdmin({ onNavigate }: { onNavigate?: (page: AdminPageId) => void }) {
  const PLANS = useAdminPlans();
  const [tab, setTab] = useState<AdminTab>("overview");
  // Shared, cached GET /admin/me: decides which tabs and buttons this role sees.
  const { me: adminMe, can, isSuper } = useAdminMe();
  const canDeleteChecks = can("verification", "delete") || can("legacy_management", "delete");
  const [deleteCheck, setDeleteCheck] = useState<{ id: string; label: string } | null>(null);
  const [clearChecksOpen, setClearChecksOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userPlanFilter, setUserPlanFilter] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("");
  const [showUserFilters, setShowUserFilters] = useState(false);
  const [exportingUsers, setExportingUsers] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [deceasedModal, setDeceasedModal] = useState<DBUserRow | null>(null);
  const [deleteModal, setDeleteModal] = useState<DBUserRow | null>(null);
  const [showOnboard, setShowOnboard] = useState(false);

  const userQueryString = `search=${encodeURIComponent(userSearch)}&plan=${userPlanFilter}&status=${userStatusFilter}`;
  // Paged: the list used to stop at the first 50 accounts with no way on.
  const USERS_PAGE = 50;
  const [usersPage, setUsersPage] = useState(1);
  useEffect(() => { setUsersPage(1); }, [userSearch, userPlanFilter, userStatusFilter]);
  const { data: usersData, loading: usersLoading, error: usersError, updatedAt: usersUpdatedAt, refetch: refetchUsers } = useAdminFetch(
    () => adminApi.get<{ users: DBUserRow[]; total: number }>(`/users?${userQueryString}&pageSize=${USERS_PAGE}&page=${usersPage}`),
    [userSearch, userPlanFilter, userStatusFilter, usersPage],
    ADMIN_LIVE_POLL_MS,
  );
  const usersPages = Math.max(1, Math.ceil((usersData?.total ?? 0) / USERS_PAGE));

  async function exportUsersCsv() {
    setExportingUsers(true);
    try {
      // Every matching account, not just the first 100.
      const all = await fetchAllAdminPages<DBUserRow>(`/users?${userQueryString}`, "users");
      const rows = all.map(u => ({
        id: u.id, name: u.full_name, email: u.email, phone: u.phone ?? "",
        plan: u.plan, status: u.plan_status, storage_gb: Math.round((u.used_bytes / 1024 ** 3) * 10) / 10,
        contacts: u.contact_count, white_glove: u.white_glove, is_admin: u.is_admin, created_at: u.created_at,
      }));
      const count = downloadCSV(`fpd-users-${new Date().toISOString().slice(0, 10)}.csv`, rows);
      toast.success(count === 0 ? "No matching users — downloaded an empty file" : `Exported ${count} users`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export users");
    } finally {
      setExportingUsers(false);
    }
  }
  const filteredUsers = usersData?.users ?? [];
  // Real accounts an admin created by hand, rather than a self-signup —
  // derived from onboarded_by, not a session-only shadow list.
  const manuallyOnboarded = filteredUsers.filter(u => u.onboarded_by);

  const { data: revenueTrendData, error: revenueTrendError } = useAdminFetch(
    () => adminApi.get<{ trend: { month: string; mrr: number; overage: number; affiliates: number }[] }>("/analytics/revenue-trend"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const { data: overviewData } = useAdminFetch(
    () => adminApi.get<{ totalUsers: number; userGrowthPct: number | null; usersByPlan: Record<string, number>; mrr: number; totalRevenue: number; revenueByType: Record<string, number> }>("/analytics/overview"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const { data: verificationData, error: verificationError } = useAdminFetch(
    () => adminApi.get<{ verifications: PendingVerification[] }>("/verification?status=pending"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const AUDIT_PAGE = 100;
  const [auditPage, setAuditPage] = useState(1);
  const { data: auditData, loading: auditLoading, error: auditError, refetch: refetchAudit } = useAdminFetch(
    () => adminApi.get<{ logs: AuditLogRow[]; total: number }>(`/audit?pageSize=${AUDIT_PAGE}&page=${auditPage}`),
    [auditPage],
    ADMIN_LIVE_POLL_MS,
  );
  const auditPages = Math.max(1, Math.ceil((auditData?.total ?? 0) / AUDIT_PAGE));
  const auditActions = useAuditDelete(refetchAudit, auditData?.total ?? 0);
  const { data: storageData } = useAdminFetch(
    () => adminApi.get<{ perPlan: { plan: string; planName: string; avgUsedGb: number; limitGb: number }[]; totals: { totalStorageBytes?: number; totalOverageBytes?: number; totalStorageGb: number; totalOverageGb: number; avgPerUserGb: number; overageRatePerGb: number | null } }>("/analytics/storage"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const { data: demographicsData } = useAdminFetch(
    () => adminApi.get<{
      totalUsers: number;
      gender: { counts: Record<string, number>; reported: number };
      age: { counts: Record<string, number>; reported: number; median: number | null; topPlan: Record<string, string> };
      country: { counts: Record<string, number>; reported: number };
      usShare: { us: number; reported: number };
      device: { counts: Record<string, number>; reported: number };
      referralSource: { counts: Record<string, number>; reported: number };
      relationship: { counts: Record<string, number>; reported: number };
      states: { top: { label: string; count: number }[]; reported: number };
      cities: { top: { label: string; count: number }[]; reported: number };
    }>("/analytics/demographics"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  const { data: engagementData } = useAdminFetch(
    () => adminApi.get<{
      totalUsers: number; dau: number; mau: number;
      avgSessionSeconds: number; sessionCount: number;
      featureAdoption: Record<string, number>;
      monthly: { month: string; avgDau: number; mau: number }[];
    }>("/analytics/engagement"),
    [],
    ADMIN_LIVE_POLL_MS,
  );
  // Churn, growth vs churn, retention, vault completion, health tiles.
  const { data: healthData, error: healthError } = useAdminFetch(
    () => adminApi.get<{
      churn: { monthlyPct: number | null; annualPct: number | null; liveAtStart: number; churned: number };
      growth: { month: string; signups: number; cancellations: number }[];
      retention: { months: number; eligible: number; retained: number; ratePct: number | null }[];
      vaultCompletion: { domains: number; members: number; buckets: { label: string; members: number }[]; completePct: number | null; justStartedPct: number | null };
      tiles: { members: number; payingSubscribers: number; arpu: number | null; ltv: number | null; continuationFeePct: number | null;
        whiteGloveClients: number; verifiedIdContacts: number; avgVaultDocs: number | null; storageOveragePct: number | null; twoFactorPct: number | null };
    }>("/analytics/health"),
    [],
    ADMIN_LIVE_POLL_MS,
  );

  const topMetrics = buildTopMetrics(
    overviewData,
    revenueTrendData?.trend ?? [],
    storageData?.totals.avgPerUserGb ?? null,
    healthData?.churn ?? null,
  );

  const allTabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id:"overview",     label:"Overview",        icon:<BarChart3 size={13}/> },
    { id:"analytics",    label:"Analytics",       icon:<Globe size={13}/> },
    { id:"users",        label:"Users",           icon:<Users size={13}/> },
    { id:"revenue",      label:"Revenue",         icon:<DollarSign size={13}/> },
    { id:"storage",      label:"Storage",         icon:<HardDrive size={13}/> },
    { id:"legacy_claims", label:"Legacy Claims",  icon:<UserCheck size={13}/> },
    { id:"payouts",      label:"Payouts",         icon:<TrendingUp size={13}/> },
    { id:"continuation", label:"Continuation Vault", icon:<DollarSign size={13}/> },
    { id:"audit",        label:"Audit Log",       icon:<Shield size={13}/> },
    { id:"compliance",   label:"Compliance & Consents", icon:<FileSignature size={13}/> },
    { id:"system_health",label:"System Health",   icon:<Activity size={13}/> },
    { id:"disaster_recovery", label:"Disaster Recovery", icon:<ShieldAlert size={13}/> },
    { id:"notifications",label:"Push Notifications",icon:<Bell size={13}/> },
    { id:"admin_roles",  label:"Admin Team",          icon:<Shield size={13}/> },
    { id:"reports",      label:"Reports & Downloads", icon:<Download size={13}/> },
  ];
  // Only the tabs this admin's role can read (same modules the server gates
  // on in index.tsx). Every tab used to show for every role, so a restricted
  // admin met a wall of 403s and saw screens like Admin Team that the sidebar
  // hides from them.
  const canView = (mods: string[] | undefined) =>
    !mods || !adminMe || adminMe.permissions === null || adminMe.role === "super_admin"
    || mods.some(m => adminMe.permissions!.some(p => p.module === m && p.canView));
  const tabs = allTabs.filter(t => canView(TAB_MODULES[t.id]));
  useEffect(() => {
    if (tabs.length && !tabs.some(t => t.id === tab)) setTab(tabs[0].id);
  }, [tabs.map(t => t.id).join(","), tab]);

  return (
    <div className="p-7 space-y-6 relative" style={{ maxWidth:1360, margin:"0 auto" }}>
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="inline-flex items-center gap-2 mb-3 px-3 py-1.5 rounded-full" style={{ background:"rgba(91,110,225,0.12)", border:"1px solid rgba(91,110,225,0.3)" }}>
            <Crown size={13} color="#FFFFFF" />
            <span style={{ color:"#AEB9F5", fontSize:13, fontWeight:700, letterSpacing:"0.1em", ...MONO }}>MASTER ADMIN · FINAL PASS DOWN</span>
          </div>
          <h1 style={{ fontFamily:"var(--font-display)", fontSize:30, fontWeight:600, color:"#EFF2F9", letterSpacing:"-0.02em" }}>Platform Command Center</h1>
          <p style={{ color:"#8A9AB8", fontSize:15.5, marginTop:5 }}>Real-time metrics · User management · Revenue · Compliance · Audit trail</p>
        </div>
        <div className="flex items-center gap-3">
          {can("users", "edit") && <button onClick={() => setShowOnboard(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-full font-semibold text-sm transition-transform"
            style={{ background:"linear-gradient(180deg,#7E6BD8,#5B6EE1)", color:"#fff", boxShadow:"0 8px 20px -8px rgba(91,110,225,0.7)" }}>
            <UserPlus size={14}/> Onboard User
          </button>}
          <div className="flex items-center gap-2 px-4 py-2 rounded-full" style={{ background:"rgba(95,190,145,0.08)", border:"1px solid rgba(95,190,145,0.22)" }}>
            <div style={{ width:6, height:6, borderRadius:"50%", background:"#5FBE91", boxShadow:"0 0 6px #5FBE91" }}/>
            <span style={{ color:"#D99A6B", fontSize:13.5, fontWeight:600, ...MONO }}>
              LIVE · {new Date().toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric" })}
            </span>
          </div>
        </div>
      </div>

      {/* Manually onboarded users strip */}
      {manuallyOnboarded.length > 0 && (
        <div className="flex items-center gap-3 px-5 py-3.5 flex-wrap" style={GLASS}>
          <div className="flex items-center gap-2 flex-shrink-0">
            <UserPlus size={14} color="#FFFFFF"/>
            <span style={{ color:"#B8C8E0", fontSize:15, fontWeight:600, whiteSpace:"nowrap" }}>Manually Onboarded</span>
          </div>
          <div className="flex flex-wrap gap-2 flex-1">
            {manuallyOnboarded.slice(0,4).map(u => (
              <span key={u.id} className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs"
                style={{ background:`rgba(91,110,225,0.1)`, color:"#AEB9F5", fontWeight:500 }}>
                {u.white_glove && <Star size={9} color="#FFFFFF"/>}
                {u.full_name}
                {u.subscription_waived && <Gift size={9} color="#FFFFFF"/>}
              </span>
            ))}
            {manuallyOnboarded.length > 4 && <span style={{ color:"#8A9AB8", fontSize:14.5 }}>+{manuallyOnboarded.length-4} more</span>}
          </div>
          <button onClick={() => setTab("users")} style={{ color:"#6FAE8B", fontSize:14, fontWeight:600, flexShrink:0 }}>View all →</button>
        </div>
      )}

      {/* Top metrics — same "at a glance" tile treatment as the Dashboard and Calendar KPI rows */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {topMetrics.map(m => {
          const chip = CHIP_TONES[m.tone] ?? CHIP_TONES.accent;
          const hasChange = m.change !== undefined;
          const good = m.lowerBetter ? (m.change ?? 0) < 0 : (m.change ?? 0) > 0;
          const dot = good ? "#5FBE91" : "#D06B6B";
          return (
            <div key={m.label} className="flex items-start gap-3.5 p-4"
              style={{ background:"rgba(255,255,255,0.02)", border:"1px solid rgba(255,255,255,0.045)", borderRadius:18 }}>
              <div className="flex items-center justify-center flex-shrink-0" style={{ width:36, height:36, borderRadius:13, background:chip.bg, color:chip.fg, boxShadow:"inset 0 1px 0 rgba(255,255,255,0.05)" }}>
                {m.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div style={{ fontFamily:"var(--font-display)", fontSize:20, fontWeight:600, color:m.color, lineHeight:1.15 }}>{m.value}</div>
                <div style={{ fontSize:12.5, color:"#929CBC", marginTop:4, lineHeight:1.3 }}>{m.label}</div>
                {hasChange ? (
                  <div className="flex items-center gap-1.5" style={{ fontSize:12.5, color:"#BCC5DA", marginTop:4 }}>
                    <span style={{ width:5, height:5, borderRadius:"50%", background:dot, flexShrink:0 }} />
                    {(m.change ?? 0) > 0 ? "+" : ""}{m.change}% vs last month
                  </div>
                ) : (
                  <div style={{ fontSize:12, color:"#7C88A6", marginTop:4, lineHeight:1.3 }}>{m.note ?? ""}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tab bar — wraps to as many rows as needed so every tab stays visible, no horizontal scrolling */}
      <div className="flex flex-wrap gap-1 p-1 rounded-2xl" style={{ background:"#0F1624", border:"1px solid rgba(91,110,225,0.18)" }}>
        {tabs.map(t => (
          <button key={t.id} onClick={()=>setTab(t.id)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm transition-all"
            style={{ background:tab===t.id?"linear-gradient(180deg,#7E6BD8,#5B6EE1)":"transparent", color:tab===t.id?"#fff":"#8A9AB8", fontWeight:tab===t.id?700:500, whiteSpace:"nowrap" }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════
          ANALYTICS TAB — the Figma design's panels, in its order, every
          number live: /analytics/demographics, /engagement, /health. A panel
          nobody has answered yet says so instead of showing a stand-in.
          NPS and support tickets have no source and stay "not collected".
          ══════════════════════════════════════════════ */}
      {tab === "analytics" && (() => {
        const demo = demographicsData;
        const health = healthData;
        const total = demo?.totalUsers ?? 0;
        const pctOf = (n: number, d: number) => d ? `${Math.round((n / d) * 1000) / 10}%` : "—";
        const g = demo?.gender;
        const deviceCounts = demo?.device.counts ?? {};
        const deviceReported = demo?.device.reported ?? 0;
        const AGE_ORDER = ["18-24","25-34","35-44","45-54","55-64","65-74","75+"];
        const ageMax = Math.max(1, ...AGE_ORDER.map(k => demo?.age.counts[k] ?? 0));
        const monthly = engagementData?.monthly ?? [];
        const dauMax = Math.max(1, ...monthly.map(m => m.avgDau));
        const avgDau = monthly.length ? Math.round((monthly.reduce((s, m) => s + m.avgDau, 0) / monthly.length) * 10) / 10 : null;
        const vc = health?.vaultCompletion;
        const tiles = health?.tiles;
        const money = (n: number | null | undefined) => n == null ? "—" : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const pctVal = (n: number | null | undefined) => n == null ? "—" : `${n}%`;
        return (
        <div className="space-y-6">

          <div style={{ color:"#8A9AB8", fontSize:14 }}>
            Live platform data. Optional profile answers (gender, birth date, country, state, city, relationship, how they found us) fill their panels as members add them in Account Settings; each panel says how many answered.
          </div>

          {/* ── Headline chips ── */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatChip label="Total Users" value={demo ? total.toLocaleString() : "—"} sub="Member accounts" color="#E8EDF5"/>
            <StatChip label="Female" value={g ? pctOf(g.counts.female ?? 0, g.reported) : "—"} sub={g ? `of ${g.reported} who answered` : undefined} color="#D99A6B"/>
            <StatChip label="Male" value={g ? pctOf(g.counts.male ?? 0, g.reported) : "—"} sub={g ? `of ${g.reported} who answered` : undefined} color="#6E90C9"/>
            <StatChip label="Median Age" value={demo?.age.median ?? "—"} sub={demo ? `${demo.age.reported} birth dates` : undefined} color="#6FAE8B"/>
            <StatChip label="US Users" value={demo ? pctOf(demo.usShare.us, demo.usShare.reported) : "—"} sub={demo ? `of ${demo.usShare.reported} with a country` : undefined} color="#7E6BD8"/>
            <StatChip label="NPS" value="—" sub="Not collected yet" color="#8A9AB8"/>
          </div>

          {/* ── Gender / Relationship ── */}
          <div className="grid md:grid-cols-2 gap-5">
            <Card>
              <SectionHead title="Gender Distribution"/>
              <DemographicBars
                counts={g?.counts ?? {}} reported={g?.reported ?? 0}
                totalUsers={total} colors={PLAN_COLORS}
                labelMap={{ female:"Female", male:"Male", nonbinary:"Non-binary", prefer_not_to_say:"Prefer not to say" }}
                what="Gender" howEmpty="No member has answered the optional gender field at signup or in Account Settings yet."/>
              <StackedStrip counts={g?.counts ?? {}} colors={PLAN_COLORS} labelMap={{ female:"Female", male:"Male", nonbinary:"Non-binary", prefer_not_to_say:"Prefer not to say" }}/>
            </Card>
            <Card>
              <SectionHead title="Relationship Status"/>
              <DemographicBars
                counts={demo?.relationship.counts ?? {}} reported={demo?.relationship.reported ?? 0}
                totalUsers={total} colors={PLAN_COLORS} labelMap={RELATIONSHIP_LABELS}
                order={Object.keys(RELATIONSHIP_LABELS)}
                what="Relationship status" howEmpty="Members can now add it in Account Settings › About You; no one has yet."/>
            </Card>
          </div>

          {/* ── Age ── */}
          <Card>
            <SectionHead title="Age Distribution" sub={demo?.age.reported ? `${demo.age.reported} members gave a birth date` : undefined}/>
            {!demo || demo.age.reported === 0 ? (
              <NotCollected what="Date of birth" how="No member has entered a date of birth at signup or in Account Settings yet."/>
            ) : (
              <div className="grid lg:grid-cols-2 gap-6">
                <div style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
                  {AGE_ORDER.map((k, i) => (
                    <VertBar key={k} label={k} pct={((demo.age.counts[k] ?? 0) / ageMax) * 100} color={PLAN_COLORS[i % PLAN_COLORS.length]}
                      topLabel={String(demo.age.counts[k] ?? 0)}/>
                  ))}
                </div>
                <table style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead>
                    <tr>{["Age","Share","Users","Most common plan"].map(h => (
                      <th key={h} style={{ textAlign:"left", color:"#8A9AB8", fontSize:12.5, ...MONO, padding:"6px 8px", fontWeight:600 }}>{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {AGE_ORDER.map(k => (
                      <tr key={k} style={{ borderTop:"1px solid rgba(91,110,225,0.08)" }}>
                        <td style={{ padding:"6px 8px", color:"#E8EDF5", fontSize:14.5 }}>{k}</td>
                        <td style={{ padding:"6px 8px", color:"#AEB9F5", fontSize:14, ...MONO }}>{pctOf(demo.age.counts[k] ?? 0, demo.age.reported)}</td>
                        <td style={{ padding:"6px 8px", color:"#8A9AB8", fontSize:14, ...MONO }}>{(demo.age.counts[k] ?? 0).toLocaleString()}</td>
                        <td style={{ padding:"6px 8px", color:"#8A9AB8", fontSize:14 }}>{PLANS.find(p => p.id === demo.age.topPlan[k])?.name ?? demo.age.topPlan[k] ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* ── Geography ── */}
          <div className="grid lg:grid-cols-3 gap-5">
            <Card>
              <SectionHead title="Top 10 States"/>
              <RankedBars rows={demo?.states.top ?? []} reported={demo?.states.reported ?? 0} total={total} color="#6E90C9"
                what="State" howEmpty="Members can now add their state in Account Settings › About You; no one has yet."/>
            </Card>
            <Card>
              <SectionHead title="Country Distribution"/>
              <DemographicBars
                counts={demo?.country.counts ?? {}} reported={demo?.country.reported ?? 0}
                totalUsers={total} colors={PLAN_COLORS}
                what="Country" howEmpty="No member has selected a country at signup or in Account Settings yet."/>
              <StackedStrip counts={demo?.country.counts ?? {}} colors={PLAN_COLORS}/>
            </Card>
            <Card>
              <SectionHead title="Top 10 Cities"/>
              <RankedBars rows={demo?.cities.top ?? []} reported={demo?.cities.reported ?? 0} total={total} color="#6FAE8B" list
                what="City" howEmpty="Members can now add their city in Account Settings › About You; no one has yet."/>
            </Card>
          </div>

          {/* ── Device / Acquisition ── */}
          <div className="grid md:grid-cols-2 gap-5">
            <Card>
              <SectionHead title="Device & Platform"/>
              <DemographicBars
                counts={deviceCounts} reported={deviceReported}
                totalUsers={total} colors={PLAN_COLORS}
                labelMap={{ mobile:"Mobile", tablet:"Tablet", desktop:"Desktop" }}
                what="Device and platform" howEmpty="Detected automatically at signup; no member has signed up since this was added."/>
              <StackedStrip counts={deviceCounts} colors={PLAN_COLORS} labelMap={{ mobile:"Mobile", tablet:"Tablet", desktop:"Desktop" }}/>
              {deviceReported > 0 && (
                <div className="grid grid-cols-3 gap-2 mt-4">
                  {([["mobile","Mobile"],["tablet","Tablet"],["desktop","Desktop"]] as const).map(([k, label]) => (
                    <div key={k} className="p-3 rounded-xl text-center" style={{ background:"rgba(91,110,225,0.06)" }}>
                      <div style={{ color:"#E8EDF5", fontSize:18, fontWeight:700, ...MONO }}>{pctOf(deviceCounts[k] ?? 0, deviceReported)}</div>
                      <div style={{ color:"#8A9AB8", fontSize:12.5 }}>{label}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <SectionHead title="Acquisition Sources"/>
              <DemographicBars
                counts={demo?.referralSource.counts ?? {}} reported={demo?.referralSource.reported ?? 0}
                totalUsers={total} colors={PLAN_COLORS} labelMap={REFERRAL_LABELS}
                what="Signup source" howEmpty="No member has answered 'How did you hear about us?' at signup or in Account Settings yet."/>
              <StackedStrip counts={demo?.referralSource.counts ?? {}} colors={PLAN_COLORS} labelMap={REFERRAL_LABELS}/>
            </Card>
          </div>

          {/* ── Feature adoption ── */}
          <Card>
            <SectionHead title="Feature Adoption Rate" sub="% of accounts that opened each screen in the last 30 days"/>
            {!engagementData || Object.keys(engagementData.featureAdoption).length === 0 ? (
              <NotCollected what="Feature usage" how="No page views recorded in the last 30 days."/>
            ) : (
              <div className="grid md:grid-cols-2 gap-x-8 gap-y-3">
                {Object.entries(engagementData.featureAdoption)
                  .sort((a, b) => b[1] - a[1]).slice(0, 12)
                  .map(([pageId, pct], i) => (
                    <HorizBar key={pageId} label={prettyPageLabel(pageId)} pct={pct} value={`${pct}%`} color={PLAN_COLORS[i % PLAN_COLORS.length]}/>
                  ))}
              </div>
            )}
          </Card>

          {/* ── Vault completion / Engagement ── */}
          <div className="grid md:grid-cols-2 gap-5">
            <Card>
              <SectionHead title="Vault Completion Score" sub={vc ? `${vc.domains} core vault areas · ${vc.members} members` : undefined}/>
              {!vc || vc.members === 0 ? (
                <NotCollected what="Vault completion" how={healthError ? `Not available: ${healthError}` : "No member accounts yet."}/>
              ) : (
                <>
                  <div className="space-y-3">
                    {vc.buckets.map((b, i) => (
                      <HorizBar key={b.label} label={b.label} pct={(b.members / vc.members) * 100}
                        value={`${pctOf(b.members, vc.members)} · ${b.members}`} color={["#FC8181","#F6AD55","#D99A6B","#6E90C9","#6FAE8B"][i]}/>
                    ))}
                  </div>
                  <StackedStrip counts={Object.fromEntries(vc.buckets.map(b => [b.label, b.members]))} colors={["#FC8181","#F6AD55","#D99A6B","#6E90C9","#6FAE8B"]}/>
                  <div className="grid grid-cols-2 gap-2 mt-4">
                    <div className="p-3 rounded-xl" style={{ background:"rgba(111,174,139,0.08)" }}>
                      <div style={{ color:"#6FAE8B", fontSize:20, fontWeight:700, ...MONO }}>{pctVal(vc.completePct)}</div>
                      <div style={{ color:"#8A9AB8", fontSize:13 }}>fully complete (all {vc.domains} areas)</div>
                    </div>
                    <div className="p-3 rounded-xl" style={{ background:"rgba(246,173,85,0.08)" }}>
                      <div style={{ color:"#F6AD55", fontSize:20, fontWeight:700, ...MONO }}>{pctVal(vc.justStartedPct)}</div>
                      <div style={{ color:"#8A9AB8", fontSize:13 }}>just started (1–2 areas)</div>
                    </div>
                  </div>
                </>
              )}
            </Card>
            <Card>
              <SectionHead title="Monthly Engagement" sub="Average daily active members per month"/>
              {!engagementData || monthly.every(m => m.mau === 0) ? (
                <NotCollected what="DAU / MAU and session length" how="No session activity recorded in the last six months."/>
              ) : (
                <>
                  <div style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
                    {monthly.map(m => (
                      <VertBar key={m.month} label={new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-US", { month:"short" })}
                        pct={(m.avgDau / dauMax) * 100} color="#6E90C9" topLabel={String(m.avgDau)}/>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4">
                    <StatChip label="Avg DAU" value={avgDau ?? "—"} sub="6 months" color="#6FAE8B"/>
                    <StatChip label="DAU / MAU" value={engagementData.mau ? `${Math.round((engagementData.dau / engagementData.mau) * 1000) / 10}%` : "—"} sub="Last 30 days" color="#6E90C9"/>
                    <StatChip label="Avg Session" value={formatDuration(engagementData.avgSessionSeconds)} sub={`${engagementData.sessionCount} sessions`} color="#D99A6B"/>
                  </div>
                </>
              )}
            </Card>
          </div>

          {/* ── Retention / NPS ── */}
          <div className="grid md:grid-cols-2 gap-5">
            <Card>
              <SectionHead title="Subscription Retention" sub="Paid plans still active after…"/>
              {!health || health.retention.every(r => r.eligible === 0) ? (
                <NotCollected what="Retention" how={healthError ? `Not available: ${healthError}` : "No paid plan is a month old yet."}/>
              ) : (
                <div className="space-y-3">
                  {health.retention.map((r, i) => (
                    <HorizBar key={r.months} label={`Month ${r.months}`} pct={r.ratePct ?? 0}
                      value={r.ratePct == null ? "not enough history" : `${r.ratePct}% · ${r.retained}/${r.eligible}`}
                      color={PLAN_COLORS[i % PLAN_COLORS.length]}/>
                  ))}
                  <div style={{ color:"#6B7FA8", fontSize:13 }}>Live paid plans only (no comps or test payments). A month shows once a plan is that old.</div>
                </div>
              )}
            </Card>
            <Card>
              <SectionHead title="Net Promoter Score (NPS)"/>
              <NotCollected what="NPS" how="No satisfaction survey is sent to members, so there are no responses to score."/>
            </Card>
          </div>

          {/* ── Platform health tiles ── */}
          <Card>
            <SectionHead title="Platform Health Metrics"/>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              <StatChip label="Monthly Churn" value={pctVal(health?.churn.monthlyPct)} sub={health ? `${health.churn.churned} of ${health.churn.liveAtStart} paid plans, 30 days` : undefined} color="#FC8181"/>
              <StatChip label="Annual Churn" value={pctVal(health?.churn.annualPct)} sub="Monthly rate over 12 months" color="#FC8181"/>
              <StatChip label="ARPU" value={money(tiles?.arpu)} sub={tiles ? `${tiles.payingSubscribers} paying subscribers` : undefined} color="#D99A6B"/>
              <StatChip label="LTV" value={money(tiles?.ltv)} sub="ARPU ÷ monthly churn" color="#D99A6B"/>
              <StatChip label="$199 Fee Adoption" value={pctVal(tiles?.continuationFeePct)} sub="Members with a paid fee" color="#7E6BD8"/>
              <StatChip label="Support Tickets" value="—" sub="Not collected yet" color="#8A9AB8"/>
              <StatChip label="Avg Resolution Time" value="—" sub="Not collected yet" color="#8A9AB8"/>
              <StatChip label="White Glove Clients" value={tiles?.whiteGloveClients ?? "—"} sub="Intake + active" color="#6FAE8B"/>
              <StatChip label="Verified ID Contacts" value={tiles?.verifiedIdContacts ?? "—"} sub="Contacts with an approved ID" color="#6E90C9"/>
              <StatChip label="Avg Vault Docs" value={tiles?.avgVaultDocs ?? "—"} sub="Documents per member" color="#6E90C9"/>
              <StatChip label="Storage Overage Rate" value={pctVal(tiles?.storageOveragePct)} sub="Members over their plan, this month" color="#F6AD55"/>
              <StatChip label="2FA Enabled" value={pctVal(tiles?.twoFactorPct)} sub="Members with two-step sign-in" color="#6FAE8B"/>
            </div>
          </Card>

        </div>
        );
      })()}

      {/* OVERVIEW */}
      {tab === "overview" && (() => {
        const trend = revenueTrendData?.trend ?? [];
        const usersByPlan = overviewData?.usersByPlan ?? {};
        const planRows = PLANS
          .map((p, i) => ({ name:p.name, value:usersByPlan[p.id] ?? 0, color:PLAN_COLORS[i % PLAN_COLORS.length] }))
          .filter(p => p.value > 0);
        const planTotal = planRows.reduce((sum, p) => sum + p.value, 0);
        const pending = verificationData?.verifications ?? [];
        return (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 p-6 rounded-2xl" style={GLASS}>
              <h3 style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5", marginBottom:8 }}>Revenue — 6 Months (MRR + Overage)</h3>
              <div className="flex items-center gap-4 mb-4">
                {[{color:"#6E90C9",label:"MRR"},{color:"#6FAE8B",label:"Overage"}].map(l=>(
                  <div key={l.label} className="flex items-center gap-1.5"><div style={{width:10,height:10,borderRadius:2,background:l.color}}/><span style={{color:"#8A9AB8",fontSize:15}}>{l.label}</span></div>
                ))}
              </div>
              {trend.length === 0 ? (
                <div style={{ color:"#8A9AB8", fontSize:15, textAlign:"center", padding:"56px 0" }}>
                  {revenueTrendError ? `Revenue isn't available: ${revenueTrendError}` : "No succeeded payments in the last 6 months."}
                </div>
              ) : (
              <div style={{ display:"flex", alignItems:"flex-end", gap:6, height:180 }}>
                {trend.map(d => {
                  const maxMrr = Math.max(1, ...trend.map(x=>x.mrr));
                  const mrrH = Math.round((d.mrr/maxMrr)*140);
                  const ovH = Math.round((d.overage/maxMrr)*140);
                  return (
                    <div key={d.month} className="flex-1 flex flex-col items-center gap-1">
                      <div style={{display:"flex",alignItems:"flex-end",gap:2,height:140,width:"100%"}}>
                        <div style={{flex:1,background:"#5B6EE1",borderRadius:"3px 3px 0 0",height:mrrH,opacity:0.85}}/>
                        <div style={{flex:1,background:"#5BA7D6",borderRadius:"3px 3px 0 0",height:ovH,opacity:0.85}}/>
                      </div>
                      <span style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{d.month.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
            <div className="p-6 rounded-2xl" style={GLASS}>
              <h3 style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5", marginBottom:16 }}>Plan Distribution</h3>
              {planRows.length === 0 ? (
                <div style={{ color:"#8A9AB8", fontSize:15, textAlign:"center", padding:"32px 0" }}>No accounts on a plan yet.</div>
              ) : (
              <div className="space-y-3">
                {planRows.map(p => {
                  const pct = Math.round((p.value/planTotal)*100);
                  return (
                    <div key={p.name}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2"><div style={{width:8,height:8,borderRadius:2,background:p.color}}/><span style={{color:"#8A9AB8",fontSize:15}}>{p.name}</span></div>
                        <span style={{color:"#E8EDF5",fontSize:15,...MONO}}>{p.value.toLocaleString()} · {pct}%</span>
                      </div>
                      <div className="h-2 rounded-full" style={{background:"rgba(255,255,255,0.08)"}}>
                        <div className="h-2 rounded-full" style={{width:`${pct}%`,background:p.color}}/>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-5">
            <div className="p-6 rounded-2xl" style={GLASS}>
              <h3 style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5", marginBottom:8 }}>User Growth vs Churn</h3>
              {/* Signups from users.created_at; churn = paid plan subscriptions
                  that ended that month (subscriptions.ended_at / canceled_at). */}
              {!healthData ? (
                <NotCollected what="Signup and churn history" how={healthError ? `Not available: ${healthError}` : "Loading…"}/>
              ) : (() => {
                const max = Math.max(1, ...healthData.growth.flatMap(m => [m.signups, m.cancellations]));
                return (
                  <>
                    <div className="flex items-center gap-4 mb-4">
                      {[{color:"#6FAE8B",label:"New signups"},{color:"#FC8181",label:"Paid plans ended"}].map(l=>(
                        <div key={l.label} className="flex items-center gap-1.5"><div style={{width:10,height:10,borderRadius:2,background:l.color}}/><span style={{color:"#8A9AB8",fontSize:15}}>{l.label}</span></div>
                      ))}
                    </div>
                    <div style={{ display:"flex", alignItems:"flex-end", gap:6, height:160 }}>
                      {healthData.growth.map(m => (
                        <div key={m.month} className="flex-1 flex flex-col items-center gap-1" title={`${m.month}: ${m.signups} signups, ${m.cancellations} ended`}>
                          <div style={{display:"flex",alignItems:"flex-end",gap:2,height:130,width:"100%"}}>
                            <div style={{flex:1,background:"#6FAE8B",borderRadius:"3px 3px 0 0",height:Math.round((m.signups/max)*120),opacity:0.85}}/>
                            <div style={{flex:1,background:"#FC8181",borderRadius:"3px 3px 0 0",height:Math.round((m.cancellations/max)*120),opacity:0.85}}/>
                          </div>
                          <span style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{m.month.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="p-6 rounded-2xl" style={GLASS}>
              <div className="flex items-center justify-between gap-2 flex-wrap" style={{ marginBottom:16 }}>
                <h3 style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5" }}>ID Verification Queue</h3>
                {/* Didit analytics + switches live on their own page (client 12-16). */}
                <button onClick={()=>onNavigate?.("identity-checks")} className="px-3 py-1.5 rounded-xl" style={{background:"rgba(91,110,225,0.15)",color:"#AEB9F5",fontWeight:700,fontSize:13.5}}>
                  Identity Checks (Didit) analytics →
                </button>
              </div>
              {pending.length > 0 && (
                <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-2xl" style={{background:"rgba(246,173,85,0.08)",border:"1px solid rgba(246,173,85,0.25)"}}>
                  <Clock size={13} color="#F6AD55"/>
                  <span style={{color:"#F6AD55",fontSize:16}}>{pending.length} contact{pending.length===1?"":"s"} awaiting ID review</span>
                </div>
              )}
              {pending.length === 0 ? (
                <div style={{ color:"#8A9AB8", fontSize:15, textAlign:"center", padding:"32px 0" }}>{verificationError ? `The ID queue isn't available: ${verificationError}` : "No IDs are waiting for review."}</div>
              ) : (
              <div className="space-y-2">
                {pending.slice(0,5).map(v=>(
                  <div key={v.id} className="flex items-center justify-between p-3 rounded-2xl" style={{background:"rgba(91,110,225,0.04)",border:"1px solid rgba(91,110,225,0.1)"}}>
                    <div>
                      <div style={{color:"#E8EDF5",fontSize:16}}>{v.contacts?.full_name ?? "Unknown contact"}</div>
                      <div style={{color:"#8A9AB8",fontSize:14}}>For: {v.contacts?.owner?.full_name ?? "—"} · {v.id_type} · {shortDate(v.submitted_at)}</div>
                    </div>
                    <button onClick={()=>onNavigate?.("id-verification")} className="px-3 py-1 rounded-xl text-xs" style={{background:"rgba(91,110,225,0.15)",color:"#AEB9F5",fontWeight:700}}>Review</button>
                  </div>
                ))}
                {pending.length > 5 && (
                  <button onClick={()=>onNavigate?.("id-verification")} style={{color:"#6FAE8B",fontSize:14,fontWeight:600}}>
                    View all {pending.length} →
                  </button>
                )}
              </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* USER MANAGEMENT */}
      {tab === "users" && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl flex-1" style={GLASS}>
              <Search size={13} color="#8A9AB8"/>
              <input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Search by name, email, or user ID..." style={{background:"transparent",border:"none",outline:"none",color:"#E8EDF5",fontSize:16,width:"100%"}}/>
            </div>
            <div style={{ position:"relative" }}>
              <button onClick={()=>setShowUserFilters(v=>!v)} className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm" style={{...GLASS, background: (userPlanFilter||userStatusFilter) ? "rgba(91,110,225,0.18)" : GLASS.background}}>
                <Filter size={13} color="#8A9AB8"/><span style={{color:"#8A9AB8"}}>Filter{(userPlanFilter||userStatusFilter) ? " •" : ""}</span>
              </button>
              {showUserFilters && (
                <div className="p-3 rounded-2xl" style={{ position:"absolute", top:"calc(100% + 6px)", right:0, zIndex:20, minWidth:220, background:"#101728", border:"1px solid rgba(91,110,225,0.25)", boxShadow:"0 10px 30px rgba(0,0,0,0.4)" }}>
                  <label style={{ color:"#8A9AB8", fontSize:12.5, fontFamily:"var(--font-mono)", display:"block", marginBottom:4 }}>PLAN</label>
                  <select value={userPlanFilter} onChange={e=>setUserPlanFilter(e.target.value)} style={{ width:"100%", marginBottom:10, background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)", color:"#E8EDF5", borderRadius:8, padding:"6px 8px", fontSize:15 }}>
                    <option value="">All Plans</option>
                    {["none","starter","foundation","family_archive","legacy_pro","legacy_vault"].map(p=>(
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  <label style={{ color:"#8A9AB8", fontSize:12.5, fontFamily:"var(--font-mono)", display:"block", marginBottom:4 }}>STATUS</label>
                  <select value={userStatusFilter} onChange={e=>setUserStatusFilter(e.target.value)} style={{ width:"100%", marginBottom:10, background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)", color:"#E8EDF5", borderRadius:8, padding:"6px 8px", fontSize:15 }}>
                    <option value="">All Statuses</option>
                    {/* A suspended account is stored as plan_status "paused". */ ([["active","Active"],["paused","Suspended"],["cancelled","Cancelled"],["past_due","Past due"]] as const).map(([s,label])=>(
                      <option key={s} value={s}>{label}</option>
                    ))}
                  </select>
                  {(userPlanFilter||userStatusFilter) && (
                    <button onClick={()=>{ setUserPlanFilter(""); setUserStatusFilter(""); }} style={{ color:"#6E90C9", fontSize:14 }}>Clear filters</button>
                  )}
                </div>
              )}
            </div>
            <button onClick={refetchUsers} disabled={usersLoading} className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm" style={GLASS} title="Refresh now">
              <RefreshCw size={13} color="#8A9AB8" className={usersLoading ? "animate-spin" : undefined}/>
              <span style={{color:"#8A9AB8"}}>Refresh</span>
            </button>
            <button onClick={exportUsersCsv} disabled={exportingUsers} className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm disabled:opacity-50" style={{...GLASS}}>
              <Download size={13} color="#FFFFFF"/><span style={{color:"#6E90C9"}}>{exportingUsers ? "Exporting…" : "Export CSV"}</span>
            </button>
          </div>
          <LiveUpdatedBadge updatedAt={usersUpdatedAt} loading={usersLoading} />
          {usersError && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl" style={{ background:"rgba(252,129,129,0.1)", border:"1px solid rgba(252,129,129,0.25)" }}>
              <span style={{ color:"#FC8181", fontSize:16 }}>{usersError}</span>
            </div>
          )}
          <div className="rounded-2xl overflow-x-auto" style={{border:"1px solid rgba(91,110,225,0.14)"}}>
            <div className="grid px-5 py-3" style={{gridTemplateColumns:"auto auto 1fr auto auto auto auto auto",background:"rgba(10,10,15,0.9)",borderBottom:"1px solid rgba(91,110,225,0.1)",gap:12,alignItems:"center"}}>
              {["","ID","User","Plan","Storage","Contacts","Status","Actions"].map((h,hi)=>(
                <div key={hi} style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{h.toUpperCase()}</div>
              ))}
            </div>
            {usersLoading && (
              <div className="px-5 py-8 text-center" style={{color:"#8A9AB8"}}>Loading users…</div>
            )}
            {!usersLoading && filteredUsers.length === 0 && (
              <div className="px-5 py-8 text-center" style={{color:"#8A9AB8"}}>No users match this search.</div>
            )}
            {filteredUsers.map((user,i)=>{
              const usedGb = Math.round((user.used_bytes / 1024 ** 3) * 10) / 10;
              const isActive = user.plan_status === "active";
              return (
              <div key={user.id} className="grid px-5 py-3 items-center border-b" style={{gridTemplateColumns:"auto auto 1fr auto auto auto auto auto",background:i%2===0?"transparent":"rgba(255,255,255,0.025)",borderColor:"rgba(91,110,225,0.06)",gap:12}}>
                <UserAvatar name={user.full_name} photoUrl={user.avatar_url ?? undefined}/>
                <span style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{user.id.slice(0,8)}</span>
                <div>
                  <div style={{color:"#E8EDF5",fontSize:16}}>{user.full_name}</div>
                  <div style={{color:"#8A9AB8",fontSize:14}}>{user.email}</div>
                </div>
                <span className="px-2 py-0.5 rounded text-xs" style={{background:"rgba(91,110,225,0.1)",color:"#6E90C9",...MONO,fontSize:12.5}}>{user.plan}</span>
                <span style={{color:"#E8EDF5",fontSize:15,...MONO}}>{usedGb} GB</span>
                <span style={{color:"#E8EDF5",fontSize:15,...MONO}}>{user.contact_count}</span>
                <span className="px-2 py-0.5 rounded text-xs font-bold" style={{background:isActive?"rgba(72,187,120,0.12)":"rgba(252,129,129,0.12)",color:isActive?"#D99A6B":"#FC8181",...MONO,fontSize:11}}>{user.plan_status === "paused" ? "SUSPENDED" : user.plan_status.replace("_"," ").toUpperCase()}</span>
                <div className="flex items-center gap-2">
                  <button onClick={()=>setSelectedUserId(user.id)} style={{color:"#6E90C9"}}><Eye size={13}/></button>
                  <button onClick={()=>setSelectedUserId(user.id)} style={{color:"#8A9AB8"}}><Edit size={13}/></button>
                  {user.deceased_at ? (
                    <span style={{fontSize:11,...MONO,fontWeight:700,padding:"2px 7px",borderRadius:99,background:"rgba(252,129,129,0.12)",color:"#FC8181"}}>DECEASED</span>
                  ) : can("legacy_management", "edit") && (
                    <button onClick={()=>setDeceasedModal(user)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold" style={{background:"rgba(252,129,129,0.08)",color:"#FC8181",border:"1px solid rgba(252,129,129,0.2)"}}>
                      <Heart size={11}/> Deceased
                    </button>
                  )}
                  {!user.is_admin && can("users", "delete") && (
                    <button onClick={()=>setDeleteModal(user)} title="Delete account" style={{color:"#FC8181"}}><Trash2 size={13}/></button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 flex-wrap" style={{color:"#8A9AB8",fontSize:15,...MONO}}>
            <span>Showing {filteredUsers.length ? (usersPage - 1) * USERS_PAGE + 1 : 0}–{(usersPage - 1) * USERS_PAGE + filteredUsers.length} of {usersData?.total ?? 0} users</span>
            {usersPages > 1 && (
              <span className="flex items-center gap-2">
                <button disabled={usersPage <= 1} onClick={() => setUsersPage(p => Math.max(1, p - 1))} className="px-3 py-1 rounded-lg" style={{background:"rgba(255,255,255,0.06)",color:"#E8EDF5",opacity:usersPage<=1?0.4:1}}>‹ Prev</button>
                <span>Page {usersPage} of {usersPages}</span>
                <button disabled={usersPage >= usersPages} onClick={() => setUsersPage(p => Math.min(usersPages, p + 1))} className="px-3 py-1 rounded-lg" style={{background:"rgba(255,255,255,0.06)",color:"#E8EDF5",opacity:usersPage>=usersPages?0.4:1}}>Next ›</button>
              </span>
            )}
          </div>

          {/* User detail modal — Overview / Edit Account / Billing / Security */}
          {selectedUserId && (
            <UserDetailModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
          )}
          {deceasedModal && (
            <MarkDeceasedModal
              user={{ id: deceasedModal.id, name: deceasedModal.full_name, email: deceasedModal.email }}
              onClose={() => setDeceasedModal(null)}
              onConfirm={() => refetchUsers()}
            />
          )}
          {deleteModal && (
            <DeleteUserModal
              user={{ id: deleteModal.id, name: deleteModal.full_name, email: deleteModal.email }}
              onClose={() => setDeleteModal(null)}
              onDeleted={() => refetchUsers()}
            />
          )}
        </div>
      )}

      {/* REVENUE */}
      {tab === "revenue" && (() => {
        const trend = revenueTrendData?.trend ?? [];
        const thisMonth = trend[trend.length - 1];
        const revenueByType = overviewData?.revenueByType ?? {};
        return (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              {label:"This Month MRR",value:`$${(overviewData?.mrr ?? 0).toLocaleString()}`,sub:"Active subscriptions",color:"#6E90C9"},
              {label:"This Month Overage",value:`$${(thisMonth?.overage ?? 0).toLocaleString()}`,sub:"Billed overage this month",color:"#6FAE8B"},
              {label:"Affiliate Paid",value:`$${(thisMonth?.affiliates ?? 0).toLocaleString()}`,sub:"This month's payouts",color:"#D99A6B"},
              {label:"Continuation Fees",value:`$${(revenueByType["continuation_fee"] ?? 0).toLocaleString()}`,sub:"$199 fees, last 1,000 payments",color:"#F6AD55"},
            ].map(s=>(
              <div key={s.label} className="p-5 rounded-2xl" style={GLASS}>
                <div style={{fontFamily:"var(--font-display)",fontSize:32.5,color:s.color}}>{s.value}</div>
                <div style={{color:"#E8EDF5",fontSize:16,marginTop:4}}>{s.label}</div>
                <div style={{color:"#8A9AB8",fontSize:14,marginTop:2,...MONO}}>{s.sub}</div>
              </div>
            ))}
          </div>
          <div className="p-6 rounded-2xl" style={GLASS}>
            <h3 style={{fontFamily:"var(--font-display)",fontSize:19,color:"#E8EDF5",marginBottom:8}}>Revenue Breakdown — 6 Months</h3>
            <div className="flex items-center gap-4 mb-4">
              {[{color:"#6E90C9",label:"Subscriptions"},{color:"#6FAE8B",label:"Overage"},{color:"#D99A6B",label:"Affiliates"}].map(l=>(
                <div key={l.label} className="flex items-center gap-1.5"><div style={{width:10,height:10,borderRadius:2,background:l.color}}/><span style={{color:"#8A9AB8",fontSize:15}}>{l.label}</span></div>
              ))}
            </div>
            {trend.length === 0 ? (
              <div style={{color:"#8A9AB8",fontSize:15,textAlign:"center",padding:"40px 0"}}>No succeeded payments or paid payouts in the last 6 months.</div>
            ) : (
            <div style={{ display:"flex", alignItems:"flex-end", gap:8, height:200 }}>
              {trend.map(d => {
                const maxV = Math.max(1, ...trend.map(x=>x.mrr));
                return (
                  <div key={d.month} className="flex-1 flex flex-col items-center gap-1">
                    <div style={{display:"flex",alignItems:"flex-end",gap:2,height:170,width:"100%"}}>
                      <div style={{flex:2,background:"#5B6EE1",borderRadius:"3px 3px 0 0",height:Math.round((d.mrr/maxV)*160),opacity:0.85}}/>
                      <div style={{flex:1,background:"#5BA7D6",borderRadius:"3px 3px 0 0",height:Math.round((d.overage/maxV)*160),opacity:0.85}}/>
                      <div style={{flex:1,background:"#48BB78",borderRadius:"3px 3px 0 0",height:Math.round((d.affiliates/maxV)*160),opacity:0.85}}/>
                    </div>
                    <span style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{d.month.slice(5)}</span>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* STORAGE */}
      {tab === "storage" && (() => {
        const perPlan = storageData?.perPlan ?? [];
        const totals = storageData?.totals;
        return (
        <div className="space-y-5">
          <div className="grid md:grid-cols-3 gap-5">
            {perPlan.length === 0 && (
              <div className="p-6 rounded-2xl md:col-span-3 text-center" style={{...GLASS, color:"#8A9AB8"}}>No storage usage recorded for the current billing period yet.</div>
            )}
            {perPlan.map(s=>(
              <div key={s.plan} className="p-6 rounded-2xl" style={GLASS}>
                <div style={{color:"#6E90C9",fontSize:14,...MONO,letterSpacing:"0.1em",marginBottom:8}}>{s.planName.toUpperCase()} PLAN</div>
                <div style={{fontFamily:"var(--font-display)",fontSize:35.5,color:"#E8EDF5"}}>{s.avgUsedGb} GB</div>
                <div style={{color:"#8A9AB8",fontSize:16,marginBottom:12}}>avg. used of {s.limitGb} GB limit</div>
                <div className="h-2 rounded-full" style={{background:"rgba(91,110,225,0.1)"}}>
                  <div className="h-2 rounded-full" style={{width:`${s.limitGb ? Math.min(100,(s.avgUsedGb/s.limitGb)*100) : 0}%`,background:"linear-gradient(90deg,#5B6EE1,#5B6EE1)",boxShadow:"0 0 8px rgba(91,110,225,0.4)"}}/>
                </div>
                <div style={{color:"#8A9AB8",fontSize:14,marginTop:6,...MONO}}>{s.limitGb ? Math.round((s.avgUsedGb/s.limitGb)*100) : 0}% average utilization</div>
              </div>
            ))}
          </div>
          <div className="p-6 rounded-2xl" style={GLASS}>
            <h3 style={{fontFamily:"var(--font-display)",fontSize:19,color:"#E8EDF5",marginBottom:16}}>Platform Storage Totals — Current Billing Period</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                {label:"Total Data Stored",value:totals?.totalStorageBytes != null ? formatBytesShort(totals.totalStorageBytes) : `${(totals?.totalStorageGb ?? 0).toLocaleString()} GB`,color:"#6E90C9"},
                {label:"Total Overage",value:totals?.totalOverageBytes != null ? formatBytesShort(totals.totalOverageBytes) : `${(totals?.totalOverageGb ?? 0).toLocaleString()} GB`,color:"#6FAE8B"},
                {label:"Avg per User",value:`${totals?.avgPerUserGb ?? 0} GB`,color:"#D99A6B"},
                {label:"Overage Rate/GB",value:totals?.overageRatePerGb != null ? `$${totals.overageRatePerGb}` : "—",color:"#F6AD55"},
              ].map(s=>(
                <div key={s.label} className="p-4 rounded-2xl" style={{background:"rgba(91,110,225,0.04)",border:"1px solid rgba(91,110,225,0.1)"}}>
                  <div style={{fontFamily:"var(--font-display)",fontSize:27.5,color:s.color}}>{s.value}</div>
                  <div style={{color:"#8A9AB8",fontSize:15,marginTop:4}}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        );
      })()}

      {/* LEGACY CLAIMS — the death-claim review queue. ID review itself lives
          only on the sidebar's ID Verification page. */}
      {tab === "legacy_claims" && <LegacyClaims/>}

      {/* PAYOUTS — the wired PayoutManagement screen */}
      {tab === "payouts" && <PayoutManagement/>}

      {/* AUDIT LOG */}
      {tab === "audit" && (() => {
        const logs = auditData?.logs ?? [];
        return (
        <div className="rounded-2xl overflow-hidden" style={{border:"1px solid rgba(91,110,225,0.14)"}}>
          <div className="px-5 py-3 border-b flex items-center justify-between" style={{background:"rgba(10,10,15,0.9)",borderColor:"rgba(91,110,225,0.1)"}}>
            <h3 style={{fontFamily:"var(--font-display)",fontSize:19,color:"#E8EDF5"}}>System Audit Log</h3>
            <div className="flex items-center gap-3">
              <span style={{color:"#8A9AB8",fontSize:14,...MONO}}>{auditData?.total ?? 0} entries{auditPages > 1 ? ` · page ${auditPage} of ${auditPages}` : ""}</span>
              {auditPages > 1 && <>
                <button disabled={auditPage <= 1} onClick={() => setAuditPage(p => Math.max(1, p - 1))} className="px-2 py-1 rounded-lg text-xs" style={{background:"rgba(255,255,255,0.06)",color:"#E8EDF5",opacity:auditPage<=1?0.4:1}}>‹ Newer</button>
                <button disabled={auditPage >= auditPages} onClick={() => setAuditPage(p => Math.min(auditPages, p + 1))} className="px-2 py-1 rounded-lg text-xs" style={{background:"rgba(255,255,255,0.06)",color:"#E8EDF5",opacity:auditPage>=auditPages?0.4:1}}>Older ›</button>
              </>}
              {isSuper && (
                <button onClick={() => setClearChecksOpen(true)} title="Erase every member's Didit ID + face check"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0"
                  style={{background:"rgba(252,129,129,0.08)",color:"#FC8181",border:"1px solid rgba(252,129,129,0.2)",cursor:"pointer"}}>
                  <ShieldX size={12}/> Clear all Didit checks
                </button>
              )}
              {auditActions.clearMenu}
            </div>
          </div>
          {auditLoading && <div className="px-5 py-8 text-center" style={{color:"#8A9AB8"}}>Loading audit trail…</div>}
          {auditError && <div className="px-5 py-8 text-center" style={{color:"#FC8181"}}>{auditError}</div>}
          {!auditLoading && !auditError && logs.length === 0 && (
            <div className="px-5 py-8 text-center" style={{color:"#8A9AB8",fontSize:15}}>
              No admin actions recorded yet. Every mutating request to the admin backend writes an entry here.
            </div>
          )}
          {logs.map((log,i)=>{
            const sc = {info:"#8A9AB8",warning:"#F6AD55",critical:"#FC8181"}[log.severity ?? "info"] ?? "#8A9AB8";
            const target = [log.target_type, log.target_id && log.target_id.slice(0,8)].filter(Boolean).join(" · ");
            return (
              <div key={log.id} className="flex items-center gap-4 px-5 py-3.5 border-b" style={{background:i%2===0?"transparent":"rgba(255,255,255,0.025)",borderColor:"rgba(91,110,225,0.06)"}}>
                <div style={{width:7,height:7,borderRadius:"50%",background:sc,boxShadow:`0 0 6px ${sc}`,flexShrink:0}}/>
                <div style={{color:"#8A9AB8",fontSize:12.5,...MONO,flexShrink:0,minWidth:80}}>{log.id.slice(0,8)}</div>
                <div style={{color:"#8A9AB8",fontSize:15,flexShrink:0,minWidth:140,...MONO}}>{log.actor_email ?? "system"}</div>
                <div style={{color:"#E8EDF5",fontSize:16,flex:1,minWidth:0}}>
                  {log.action}
                  {deletedLabel(log.metadata) && <div style={{color:"#D9A55E",fontSize:13.5,marginTop:2}}>{deletedLabel(log.metadata)}</div>}
                </div>
                <div style={{color:"#8A9AB8",fontSize:15,...MONO,flexShrink:0}}>{target || "—"}</div>
                <div style={{flexShrink:0,textAlign:"right"}} title={new Date(log.created_at).toString()}>
                  <div style={{color:"#C4CCE0",fontSize:14,...MONO,whiteSpace:"nowrap"}}>{fmtWhen(log.created_at)}</div>
                  <div style={{color:"#8A9AB8",fontSize:12.5,...MONO}}>{relativeTime(log.created_at)}</div>
                </div>
                {canDeleteChecks && diditCheckId(log) ? (
                  <button onClick={() => setDeleteCheck({ id: diditCheckId(log)!, label: `${log.action} · ${log.actor_email ?? "system"} · ${fmtWhen(log.created_at)}` })}
                    title="Delete this Didit check (here and at Didit)" aria-label="Delete this Didit check"
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold flex-shrink-0"
                    style={{color:"#FC8181",background:"rgba(252,129,129,0.08)",border:"1px solid rgba(252,129,129,0.2)",cursor:"pointer"}}>
                    <ShieldX size={12}/> Delete check
                  </button>
                ) : null}
                {auditActions.deleteButton(log)}
              </div>
            );
          })}
        </div>
        );
      })()}

      {/* COMPLIANCE & CONSENTS — every clickwrap / terms / waiver acceptance */}
      {tab === "compliance" && <><ComplianceConsents/><AccountCleanup/></>}

      {/* $199 LEGACY CONTINUATION FEE — the wired ContinuationFeeAdmin screen */}
      {tab === "continuation" && <ContinuationFeeAdmin view="payments"/>}

      {/* PUSH NOTIFICATIONS TAB */}
      {tab === "notifications" && (
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Bell size={16} color="#FFFFFF"/>
              <span style={{ color:"#6E90C9", fontSize:14, fontFamily:"var(--font-mono)", letterSpacing:"0.1em" }}>COMMAND CENTER · PUSH NOTIFICATIONS</span>
            </div>
            <h2 style={{ fontFamily:"var(--font-display)", fontSize:27.5, color:"#E8EDF5" }}>Push Notification Center</h2>
            <p style={{ color:"#8A9AB8", fontSize:16, marginTop:4 }}>
              Send in-app, device push and email announcements to all users or specific plan segments — now or at a scheduled time. Delivery is tracked.
            </p>
          </div>
          <PushNotificationCenter
            usersByPlan={overviewData?.usersByPlan ?? {}}
            totalUsers={overviewData?.totalUsers ?? 0}
          />
        </div>
      )}

      {/* ADMIN TEAM & ROLES TAB */}
      {tab === "admin_roles" && <AdminRoles/>}
      {tab === "reports"     && <ReportsDownloads/>}
      {tab === "system_health" && <SystemHealth/>}
      {tab === "disaster_recovery" && <DisasterRecoveryAdmin/>}

      {/* Manually Onboarded Users — shown in Users tab */}
      {tab === "users" && manuallyOnboarded.length > 0 && (
        <div className="rounded-2xl overflow-hidden" style={{ border:"2px solid rgba(91,110,225,0.2)" }}>
          <div className="flex items-center justify-between px-5 py-4 border-b"
            style={{ background:"rgba(91,110,225,0.05)", borderColor:"rgba(91,110,225,0.12)" }}>
            <div className="flex items-center gap-2">
              <UserPlus size={15} color="#FFFFFF"/>
              <span style={{ fontFamily:"var(--font-display)", fontSize:17.5, color:"#E8EDF5" }}>Manually Onboarded Accounts</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold"
                style={{ background:"rgba(91,110,225,0.1)", color:"#6E90C9", fontFamily:"var(--font-mono)" }}>{manuallyOnboarded.length}</span>
            </div>
            <button onClick={() => setShowOnboard(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold"
              style={{ background:"rgba(91,110,225,0.08)", color:"#6E90C9" }}>
              <UserPlus size={11}/> Onboard Another
            </button>
          </div>
          {manuallyOnboarded.map((u, i) => {
            const plan = findAdminPlan(PLANS, u.plan);
            return (
              <div key={u.id} className="flex items-center gap-4 px-5 py-4 border-b"
                style={{ background:i%2===0?"transparent":"rgba(255,255,255,0.025)", borderColor:"rgba(91,110,225,0.06)" }}>
                <span style={{ color:"#6E90C9", fontSize:12.5, fontFamily:"var(--font-mono)", minWidth:70 }}>{u.id.slice(0,8)}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span style={{ color:"#E8EDF5", fontSize:16, fontWeight:500 }}>{u.full_name}</span>
                    {u.white_glove && <span className="px-2 py-0.5 rounded-full text-xs font-bold" style={{ background:"rgba(91,167,214,0.1)", color:"#6FAE8B", fontFamily:"var(--font-mono)" }}>⭐ WHITE GLOVE</span>}
                  </div>
                  <div style={{ color:"#8A9AB8", fontSize:14 }}>{u.email} · {new Date(u.created_at).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})} · by {u.onboarded_by}</div>
                </div>
                <div className="text-center">
                  <div style={{ color:plan.color, fontSize:15, fontWeight:700 }}>{plan.name}</div>
                  <div style={{ color:"#8A9AB8", fontSize:12.5 }}>{plan.storage}</div>
                </div>
                <div className="text-center">
                  {u.subscription_waived ? (
                    <div>
                      <div style={{ color:"#D99A6B", fontSize:15, fontWeight:700 }}>$0.00/mo</div>
                      <div style={{ color:"#D99A6B", fontSize:11, fontFamily:"var(--font-mono)" }}>WAIVED</div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ color:"#E8EDF5", fontSize:15, fontWeight:700 }}>${plan.price}/mo</div>
                      <div style={{ color:"#8A9AB8", fontSize:11, fontFamily:"var(--font-mono)" }}>BILLING</div>
                    </div>
                  )}
                </div>
                {u.subscription_waived && (
                  <span className="px-2 py-1 rounded-xl text-xs font-bold"
                    style={{ background:"rgba(72,187,120,0.1)", color:"#D99A6B", fontFamily:"var(--font-mono)" }}>
                    {WAIVE_REASONS.find(r=>r.id===u.waive_reason)?.label ?? "Waived"}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded text-xs font-bold"
                  style={{ background:"rgba(72,187,120,0.1)", color:"#D99A6B", fontFamily:"var(--font-mono)" }}>
                  {u.plan_status.toUpperCase()}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {showOnboard && (
        <OnboardUserModal
          onClose={() => setShowOnboard(false)}
          onCreated={refetchUsers}
        />
      )}
      {auditActions.confirmDialog}
      {deleteCheck && <DeleteCheckDialog checkId={deleteCheck.id} label={deleteCheck.label} onClose={() => setDeleteCheck(null)} onDone={refetchAudit}/>}
      {clearChecksOpen && <ClearAllChecksDialog onClose={() => setClearChecksOpen(false)} onDone={refetchAudit}/>}
    </div>
  );
}
