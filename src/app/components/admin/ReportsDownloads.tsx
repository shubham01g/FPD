import React, { useEffect, useState } from "react";
import {
  Download, BarChart3, Users, DollarSign, HardDrive,
  TrendingUp, Star, Shield, AlertTriangle, Globe, Key, UserCheck, ChevronDown, X, Send, Ban, Trash2, Search, RefreshCw
} from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { useAdminMe } from "../../hooks/useAdminMe";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { useConfirmDelete } from "../ConfirmDelete";
import { buildXlsx } from "../../utils/xlsx";
import { fmtWhen } from "../../utils/formatDate";

/* The permission each report's data needs (the server gates the endpoint
   the same way); a role sees only the reports it can actually run. */
const REPORT_MODULES: Record<string, string[]> = {
  revenue_trend: ["analytics", "revenue"], overage_billing: ["analytics", "revenue"], white_glove_billing: ["white_glove", "analytics", "revenue"],
  payout_history: ["payouts"], continuation_fees: ["continuation"],
  user_roster: ["users"], new_signups: ["users"], manually_onboarded: ["users"], storage_usage: ["users"],
  churn_report: ["users", "analytics", "revenue"], storage_alerts: ["users", "analytics", "storage"],
  id_verification: ["verification", "legacy_management"], affiliate_performance: ["affiliates"], partner_activity: ["partners"],
  wg_client_status: ["white_glove"], audit_log_export: ["audit"], push_notification_stats: ["notifications"],
  consent_onboarding: ["audit"], consent_vital_clone: ["audit"], consent_billing: ["audit"], consent_waivers: ["audit"],
  gdpr_export: ["users"], email_delivery: ["users"],
};

const CARD: React.CSSProperties = { background:"#101728", border:"1px solid rgba(91,110,225,0.16)", borderRadius:20 };
const MONO: React.CSSProperties = { fontFamily:"var(--font-mono)" };
const INPUT: React.CSSProperties = { background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)", borderRadius:10, padding:"8px 12px", fontSize:16, color:"#FFFFFF", outline:"none" };

type Row = Record<string, unknown>;
type Format = "CSV" | "XLSX" | "JSON";
const ALL_FORMATS: Format[] = ["CSV", "XLSX", "JSON"];
type Range = "last_7" | "last_30" | "last_90" | "ytd" | "all_time";
const RANGE_LABEL: Record<Range, string> = { last_7:"Last 7 days", last_30:"Last 30 days", last_90:"Last 90 days", ytd:"Year to date", all_time:"All time" };

/* ── Data sources ────────────────────────────────────────────────────
   Every report pulls real rows from an admin endpoint at the moment you
   click. Nothing is estimated or simulated — row counts and sizes are real. */

async function fetchAllPages(path: string, key: string, pageSize: number): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; page <= 500; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await adminApi.get<Record<string, unknown>>(`${path}${sep}page=${page}&pageSize=${pageSize}`);
    const rows = (res[key] as Row[] | undefined) ?? [];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return out;
}

const listOf = (path: string, key: string) => async () =>
  ((await adminApi.get<Record<string, unknown>>(path))[key] as Row[] | undefined) ?? [];

/* Every payment record, narrowed by a test on each row. */
const paymentsWhere = (keep: (p: Row) => boolean) => async () =>
  ((await adminApi.get<{ payments: Row[] }>("/analytics/payments")).payments ?? []).filter(keep);

const users = async () => (await fetchAllPages("/users", "users", 100)).map((u): Row => ({
  ...u, used_gb: Math.round((Number(u.used_bytes ?? 0) / 1024 ** 3) * 100) / 100,
}));

/* One member's full data (GDPR request) as one JSON document. */
async function memberExport(userId: string): Promise<Row[]> {
  return [await adminApi.get<Row>(`/reports/user-export/${userId}`)];
}

/* ── Report catalog ──────────────────────────────────────────────── */
interface ReportDef {
  id: string;
  name: string;
  description: string;
  category: "financial" | "users" | "storage" | "operations" | "compliance" | "marketing";
  icon: React.ReactNode;
  color: string;
  source: (() => Promise<Row[]>) | null;
  /** Column used for the date-range filter; omit when rows carry no date. */
  dateField?: string;
  /** Curated columns, in order: data key (dotted for nested) → column title.
      Without it, every column the database returns is exported. */
  fields?: [key: string, label: string][];
  /** Formats offered; default all three. */
  formats?: Format[];
  /** The report is about one member, picked before generating. */
  perUser?: boolean;
  /** Super admins only, as the server enforces (routes/reports.ts). */
  superOnly?: boolean;
  /** Why a report with no source can't be generated. */
  unavailable?: string;
}

const REPORTS: ReportDef[] = [
  // Financial
  { id:"revenue_trend", name:"Revenue Trend (6 months)", category:"financial", icon:<DollarSign size={16}/>, color:"#D99A6B",
    description:"Monthly subscription revenue, overage revenue and affiliate payouts from succeeded payments and paid payouts.",
    source: listOf("/analytics/revenue-trend", "trend") },
  { id:"payout_history", name:"Payout History", category:"financial", icon:<TrendingUp size={16}/>, color:"#D99A6B",
    description:"All affiliate and partner commission payouts, with recipient, method, status and period.",
    source: listOf("/payouts", "payouts"), dateField:"created_at",
    fields:[["created_at","Date"],["users.full_name","Recipient"],["users.email","Email"],["payout_type","Type"],["amount","Amount"],["payment_method","Method"],["status","Status"],["billing_period","Period"],["paid_at","Paid At"],["id","Payout ID"]] },
  { id:"continuation_fees", name:"$199 Continuation Fee Log", category:"financial", icon:<Key size={16}/>, color:"#D99A6B",
    description:"Legacy Continuation Fee records: account, amount, status, activation and expiry.",
    source: listOf("/subscriptions", "fees"), dateField:"created_at" },
  { id:"overage_billing", name:"Overage Billing Report", category:"financial", icon:<HardDrive size={16}/>, color:"#D99A6B",
    description:"Storage overage charges by user, from recorded payments.",
    source: paymentsWhere(p => p.type === "overage"), dateField:"created_at" },
  { id:"white_glove_billing", name:"White Glove Billing Report", category:"financial", icon:<Star size={16}/>, color:"#D99A6B",
    description:"White Glove setup fees and session charges: client, specialist, minutes, 30-minute blocks billed, amount and status.",
    source: listOf("/reports/white-glove-billing", "rows"), dateField:"created_at",
    fields:[["created_at","Date"],["charge","Charge"],["client","Client"],["email","Email"],["specialist","Specialist"],["session_type","Session Type"],["minutes","Minutes"],["blocks","Blocks Billed"],["amount","Amount"],["status","Status"],["charged_by","Charged By"],["invoice","Invoice"]] },

  // Users
  { id:"user_roster", name:"Full User Roster", category:"users", icon:<Users size={16}/>, color:"#6FAE8B",
    description:"Every account with plan, plan status, contact count, storage used and join date.",
    source: users, dateField:"created_at",
    fields:[["id","User ID"],["full_name","Name"],["email","Email"],["plan","Plan"],["plan_status","Status"],["used_gb","Storage Used GB"],["contact_count","Contacts"],["white_glove","White Glove"],["created_at","Joined"],["last_login_at","Last Login"]] },
  { id:"new_signups", name:"New Signup Report", category:"users", icon:<Users size={16}/>, color:"#6FAE8B",
    description:"Accounts created within the selected date range, with how they found FPD.",
    source: users, dateField:"created_at",
    fields:[["created_at","Date"],["id","User ID"],["full_name","Name"],["email","Email"],["plan","Plan"],["plan_status","Status"],["referral_source","Referral Source"],["referred_by_code","Referral Code"],["white_glove","WG Enrolled"]] },
  { id:"churn_report", name:"Churn & Cancellation Report", category:"users", icon:<Users size={16}/>, color:"#6FAE8B",
    description:"Plan subscriptions that were cancelled, have ended or are set to end: plan, dates, days subscribed and the reason Stripe recorded.",
    source: listOf("/reports/churn", "rows"), dateField:"created_at",
    fields:[["member","Name"],["email","Email"],["plan","Plan"],["billing","Billing"],["kind","Paid / Comped"],["status","Status"],["started_at","Started"],["canceled_at","Cancelled"],["ended_at","Ended"],["cancel_at","Ends On"],["days_subscribed","Days Subscribed"],["reason","Cancellation Reason"],["mode","Mode"],["user_id","User ID"]] },
  { id:"manually_onboarded", name:"Manually Onboarded Accounts", category:"users", icon:<Users size={16}/>, color:"#6FAE8B",
    description:"Accounts an admin created from Users → Onboard, with who onboarded them.",
    source: async () => (await users()).filter(u => u.onboarded_by), dateField:"created_at",
    fields:[["id","Account ID"],["full_name","Name"],["email","Email"],["plan","Plan"],["subscription_waived","Waived"],["waive_reason","Waiver Reason"],["white_glove","White Glove"],["onboarded_by","Onboarded By"],["created_at","Onboarded At"]] },

  // Storage
  { id:"storage_usage", name:"Storage Usage by User", category:"storage", icon:<HardDrive size={16}/>, color:"#6FAE8B",
    description:"Latest recorded storage use per account.",
    source: users,
    fields:[["id","User ID"],["full_name","Name"],["email","Email"],["plan","Plan"],["used_gb","Used GB"]] },
  { id:"storage_alerts", name:"Storage Alert History", category:"storage", icon:<AlertTriangle size={16}/>, color:"#6FAE8B",
    description:"Every 80% / 90% / 95% storage alert email sent, with the member and month.",
    source: listOf("/reports/storage-alerts", "rows"), dateField:"sent_at",
    fields:[["sent_at","Date"],["member","Name"],["email","Email"],["threshold","Alert"],["month","Month"],["user_id","User ID"]] },

  // Operations
  { id:"id_verification", name:"Identity Checks Report (Didit)", category:"operations", icon:<UserCheck size={16}/>, color:"#ED8936",
    description:"Every Didit identity check: who, what it was for, the document, the result and any manual decision.",
    source: listOf("/identity?all=1", "rows"), dateField:"created_at",
    fields:[["created_at","Started"],["user_name","Name"],["user_email","Email"],["purpose","Purpose"],["workflow","Check"],["status","Status"],["doc_type","Document"],["doc_country","Country"],["review_reason","Review Reason"],["decided_at","Decided At"],["override_note","Manual Decision Note"],["didit_session_id","Didit Session"],["id","Check ID"]] },
  { id:"affiliate_performance", name:"Affiliate Performance Report", category:"operations", icon:<TrendingUp size={16}/>, color:"#ED8936",
    description:"Affiliates with tier, referral totals, earnings and status.",
    source: listOf("/affiliates", "affiliates"), dateField:"created_at",
    fields:[["id","Affiliate ID"],["users.full_name","Name"],["users.email","Email"],["referral_code","Code"],["tier","Tier"],["commission_rate","Rate"],["total_referrals","Referrals"],["active_referrals","Active"],["total_earned","Earned"],["pending_payout","Unpaid"],["status","Status"],["created_at","Joined"]] },
  { id:"partner_activity", name:"Partner Activity", category:"operations", icon:<Globe size={16}/>, color:"#ED8936",
    description:"Partners with organization, tier, accounts, monthly recurring and total earned.",
    source: listOf("/partnerships", "partners"), dateField:"joined_at",
    fields:[["id","Partner ID"],["organization_name","Org Name"],["organization_type","Type"],["contact_name","Contact"],["contact_email","Email"],["tier","Tier"],["total_accounts","Active Accounts"],["monthly_recurring","MRR"],["total_earned","Total Earned"],["status","Status"],["joined_at","Joined"]] },
  { id:"wg_client_status", name:"White Glove Client Status", category:"operations", icon:<Star size={16}/>, color:"#ED8936",
    description:"White Glove clients with their specialist, sessions and status.",
    source: async () => (((await adminApi.get<{ clients: Row[] }>("/white-glove/clients")).clients) ?? []).map(c => {
      const u = (c.users ?? {}) as Row; const s = (c.concierge_employees ?? {}) as Row;
      const sessions = Array.isArray(c.wg_sessions) ? c.wg_sessions as Row[] : [];
      return { id: c.id, client: u.full_name, email: u.email, specialist: s.name ?? "Unassigned",
        status: c.status, completion: c.completion_pct, sessions: sessions.length, next_session: c.next_session_at,
        plan: u.plan, waived: u.subscription_waived, reason: c.reason, created_at: c.created_at };
    }), dateField:"created_at",
    fields:[["id","Client ID"],["client","Name"],["email","Email"],["specialist","Specialist"],["status","Status"],["completion","Completion %"],["sessions","Sessions"],["next_session","Next Session"],["plan","Plan"],["waived","Waived"],["reason","Reason"],["created_at","Enrolled"]] },

  // Compliance
  { id:"audit_log_export", name:"Audit Log Export", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Admin action audit trail: actor, action, target, severity and timestamp.",
    source: () => fetchAllPages("/audit", "logs", 200), dateField:"created_at",
    fields:[["id","Log ID"],["created_at","Timestamp"],["actor_email","Actor"],["action","Action"],["target_type","Target Type"],["target_id","Target"],["ip_address","IP Address"],["severity","Severity"],["metadata.deleted.name","Deleted Item"],["metadata.deleted.email","Deleted Email"]] },
  // The same consent records as Master Admin › Compliance & Consents.
  { id:"consent_onboarding", name:"Onboarding Clickwrap Consent Log", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Every member's acceptance of the five-box onboarding clickwrap: version, time, IP, browser, boxes ticked and the exact text shown.",
    source: () => fetchAllPages("/compliance/onboarding", "rows", 200), dateField:"accepted_at" },
  { id:"consent_vital_clone", name:"Vital Clone Consent Log", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Consent to share name and email with Vital Clone before the one-click sign-in: version, time, IP, browser and the exact text shown.",
    source: () => fetchAllPages("/compliance/vital_clone", "rows", 200), dateField:"accepted_at" },
  { id:"consent_billing", name:"Billing Terms Consent Log", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Auto-renewal and card-on-file terms agreed before each Stripe Checkout: item, price, terms version, IP, browser and whether it was paid.",
    source: () => fetchAllPages("/compliance/billing", "rows", 200), dateField:"created_at" },
  { id:"consent_waivers", name:"White Glove Waiver Log", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Signed White Glove authorization waivers: client, specialist, signed name, scope, time and IP.",
    source: () => fetchAllPages("/compliance/waivers", "rows", 200), dateField:"signed_at" },
  { id:"gdpr_export", name:"GDPR / Data Request Export", category:"compliance", icon:<Shield size={16}/>, color:"#FC8181",
    description:"Everything stored for one member: profile, every vault section, contacts, document list, billing and consents (the PIN-locked Secret Vault is never included). Each export is written to the audit log.",
    source: async () => [], perUser: true, superOnly: true, formats: ["JSON"],
    fields:[["profile","Profile"],["vault","Vault sections"],["contacts","Contacts"],["documents","Documents (metadata)"],["billing","Subscriptions & payments"],["consents","Consents"]] },

  // Marketing
  { id:"push_notification_stats", name:"Push Notification Performance", category:"marketing", icon:<BarChart3 size={16}/>, color:"#6E90C9",
    description:"Every announcement from the Push Notification Center: channel, audience, status, delivered, opened and open rate.",
    source: listOf("/reports/push", "rows"), dateField:"sent_at",
    fields:[["id","Notification ID"],["title","Title"],["type","Type"],["audience","Target Segment"],["channel","Channel"],["status","Status"],["sent_at","Sent At"],["delivered","Delivered"],["opened","Opened"],["open_rate","Open Rate %"],["scheduled_for","Scheduled"],["sent_by","Sent By"]] },
  { id:"email_delivery", name:"Transactional Email Report", category:"marketing", icon:<Send size={16}/>, color:"#6E90C9",
    description:"Every email FPD recorded sending — billing notices, reminders and storage alerts — with member, type and status. Opens and bounces are tracked in SendGrid's Activity Feed, not in this app.",
    source: listOf("/reports/emails", "rows"), dateField:"sent_at",
    fields:[["sent_at","Date"],["category","Category"],["email_type","Email"],["status","Status"],["member","Name"],["email","Recipient"],["error","Error"]] },
];

const CATEGORY_META: Record<ReportDef["category"], { label: string; color: string; icon: React.ReactNode }> = {
  financial:   { label:"Financial",   color:"#D99A6B", icon:<DollarSign size={13}/> },
  users:       { label:"Users",       color:"#6FAE8B", icon:<Users size={13}/> },
  storage:     { label:"Storage",     color:"#6FAE8B", icon:<HardDrive size={13}/> },
  operations:  { label:"Operations",  color:"#ED8936", icon:<Star size={13}/> },
  compliance:  { label:"Compliance",  color:"#FC8181", icon:<Shield size={13}/> },
  marketing:   { label:"Marketing",   color:"#6E90C9", icon:<BarChart3 size={13}/> },
};

/* ── File building ───────────────────────────────────────────────── */
function flatten(row: Row, prefix = "", out: Row = {}): Row {
  for (const [k, v] of Object.entries(row)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v as Row, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

/* Rows → { headers, cells }. With curated fields, those columns in that
   order (a field no row has is left out); otherwise every column. */
function table(rows: Row[], fields?: ReportDef["fields"]): { headers: string[]; cells: unknown[][] } {
  const flat = rows.map(r => flatten(r));
  if (fields?.length) {
    const present = fields.filter(([key]) => flat.some(r => key in r));
    const use = present.length ? present : fields;
    return { headers: use.map(([, label]) => label), cells: flat.map(r => use.map(([key]) => r[key])) };
  }
  const headers = [...new Set(flat.flatMap(r => Object.keys(r)))];
  return { headers, cells: flat.map(r => headers.map(h => r[h])) };
}

function toCSV(headers: string[], cells: unknown[][]): string {
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(cell).join(","), ...cells.map(r => r.map(cell).join(","))].join("\r\n");
}

function inRange(value: unknown, range: Range): boolean {
  if (range === "all_time") return true;
  const t = typeof value === "string" ? Date.parse(value) : NaN;
  if (Number.isNaN(t)) return false;
  const now = new Date();
  const start = range === "ytd"
    ? new Date(now.getFullYear(), 0, 1).getTime()
    : now.getTime() - { last_7:7, last_30:30, last_90:90 }[range] * 86_400_000;
  return t >= start;
}

function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(n: number | null | undefined) {
  if (n == null) return "—";
  return n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/* ── Saved download history (routes/reports.ts, table report_downloads) ── */
interface DownloadRow {
  id: string; report_id: string; report_name: string; format: Format; date_range: string | null;
  row_count: number; size_bytes: number | null; admin_email: string | null; created_at: string;
}

interface GenerateRequest { report: ReportDef; fmt: Format; range: Range; member?: { id: string; label: string } }

/* ── Member picker (GDPR export) ─────────────────────────────────── */
function MemberPicker({ value, onChange }: { value: { id: string; label: string } | null; onChange: (m: { id: string; label: string } | null) => void }) {
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<{ id: string; full_name: string; email: string }[]>([]);
  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(() => {
      adminApi.get<{ users: { id: string; full_name: string; email: string }[] }>(`/users?search=${encodeURIComponent(q)}&pageSize=8`)
        .then(r => { if (live) setHits(r.users ?? []); }).catch(() => { if (live) setHits([]); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [term]);

  if (value) {
    return (
      <span className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm" style={{ background:"rgba(91,110,225,0.1)", color:"#E8EDF5" }}>
        {value.label}
        <button onClick={() => onChange(null)} aria-label="Choose another member" style={{ color:"#8A9AB8" }}><X size={13}/></button>
      </span>
    );
  }
  return (
    <div className="relative" style={{ minWidth: 240 }}>
      <div className="flex items-center gap-2" style={{ ...INPUT, padding:"5px 10px" }}>
        <Search size={13} color="#8A9AB8"/>
        <input value={term} onChange={e => setTerm(e.target.value)} placeholder="Find member by name or email…"
          className="bg-transparent outline-none flex-1" style={{ color:"#fff", fontSize:14, minWidth:0 }}/>
      </div>
      {hits.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-xl overflow-hidden" style={{ background:"#141B2E", border:"1px solid rgba(91,110,225,0.3)" }}>
          {hits.map(u => (
            <button key={u.id} onClick={() => { onChange({ id: u.id, label: `${u.full_name} (${u.email})` }); setTerm(""); setHits([]); }}
              className="w-full text-left px-3 py-2" style={{ color:"#E8EDF5", fontSize:14, borderBottom:"1px solid rgba(91,110,225,0.08)" }}>
              {u.full_name} <span style={{ color:"#8A9AB8" }}>· {u.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Report card ─────────────────────────────────────────────────── */
function ReportCard({ report, busy, onGenerate }: {
  report: ReportDef; busy: boolean; onGenerate: (req: GenerateRequest) => void;
}) {
  const formats = report.formats ?? ALL_FORMATS;
  const [expanded, setExpanded] = useState(false);
  const [fmt, setFmt] = useState<Format>(formats[0]);
  const [range, setRange] = useState<Range>("all_time");
  const [member, setMember] = useState<{ id: string; label: string } | null>(null);
  const cat = CATEGORY_META[report.category];
  const available = report.source !== null;

  return (
    <div className="rounded-2xl" style={{ ...CARD, opacity: available ? 1 : 0.75 }}>
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 flex-1">
            <div className="flex items-center justify-center rounded-2xl flex-shrink-0"
              style={{ width:40, height:40, background:`${report.color}15`, color:report.color }}>
              {report.icon}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span style={{ fontFamily:"var(--font-display)", fontSize:19, color:"#E8EDF5" }}>{report.name}</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold flex items-center gap-1"
                  style={{ background:`${cat.color}12`, color:cat.color, ...MONO }}>
                  {cat.icon}{cat.label}
                </span>
                {!available && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold flex items-center gap-1"
                    style={{ background:"rgba(138,154,184,0.12)", color:"#8A9AB8", ...MONO }}>
                    <Ban size={11}/> NO DATA SOURCE
                  </span>
                )}
              </div>
              <div style={{ color:"#8A9AB8", fontSize:15, lineHeight:1.5 }}>{report.description}</div>
              {!available && (
                <div style={{ color:"#F6AD55", fontSize:14, marginTop:4 }}>{report.unavailable}</div>
              )}
            </div>
          </div>
          {available && (
            <button onClick={() => setExpanded(!expanded)} aria-label={expanded ? "Hide included fields" : "Show included fields"} style={{ color:"#8A9AB8", flexShrink:0 }}>
              <ChevronDown size={15} style={{ transform: expanded ? "rotate(180deg)" : undefined }}/>
            </button>
          )}
        </div>

        {available && (
          <div className="flex items-center gap-2 mt-4 flex-wrap">
            <div className="flex gap-1">
              {formats.map(f => (
                <button key={f} onClick={() => setFmt(f)}
                  className="px-2.5 py-1 rounded-xl text-xs font-bold transition-all"
                  style={{ background:fmt===f?`${report.color}18`:"rgba(91,110,225,0.04)", color:fmt===f?report.color:"#8A9AB8", border:`1px solid ${fmt===f?report.color+"30":"rgba(91,110,225,0.1)"}` }}>
                  {f}
                </button>
              ))}
            </div>
            {report.perUser && <MemberPicker value={member} onChange={setMember}/>}
            {report.dateField && (
              <select value={range} onChange={e => setRange(e.target.value as Range)}
                style={{ ...INPUT, padding:"5px 10px", fontSize:14, width:"auto" }}>
                {(Object.keys(RANGE_LABEL) as Range[]).map(r => <option key={r} value={r}>{RANGE_LABEL[r]}</option>)}
              </select>
            )}
            <button onClick={() => onGenerate({ report, fmt, range: report.dateField ? range : "all_time", member: member ?? undefined })}
              disabled={busy || (report.perUser && !member)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-bold ml-auto"
              style={{ background:`linear-gradient(135deg,${report.color},${report.color}CC)`, color:"#fff", boxShadow:`0 2px 10px ${report.color}30`,
                opacity: busy || (report.perUser && !member) ? 0.5 : 1 }}>
              <Download size={12}/> {busy ? "Generating…" : "Generate & Download"}
            </button>
          </div>
        )}
      </div>

      {expanded && available && (
        <div className="px-5 pb-5 border-t pt-4" style={{ borderColor:"rgba(91,110,225,0.08)" }}>
          {report.fields ? (
            <>
              <div style={{ color:"#8A9AB8", fontSize:12.5, ...MONO, marginBottom:8 }}>INCLUDED FIELDS</div>
              <div className="flex flex-wrap gap-1.5">
                {report.fields.map(([key, label]) => (
                  <span key={key} className="px-2 py-0.5 rounded text-xs" style={{ background:`${report.color}10`, color:report.color, border:`1px solid ${report.color}25` }}>{label}</span>
                ))}
              </div>
            </>
          ) : (
            <div style={{ color:"#8A9AB8", fontSize:14 }}>
              Columns are exactly what the database returns for this report. Nested fields are flattened (for example <span style={MONO}>users.email</span>).
            </div>
          )}
          {report.dateField && <div style={{ color:"#8A9AB8", fontSize:13, marginTop:8 }}>The date range filters on {report.dateField.replace(/_/g, " ")}.</div>}
        </div>
      )}
    </div>
  );
}

/* ── Main component ──────────────────────────────────────────────── */
export function ReportsDownloads() {
  const [activeCategory, setActiveCategory] = useState<ReportDef["category"] | "all">("all");
  const [search, setSearch] = useState("");
  const [generating, setGenerating] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"reports" | "history">("reports");
  const { can, isSuper, loading: meLoading } = useAdminMe();
  const { requestDelete, confirmDialog } = useConfirmDelete();

  const { data: historyData, loading: historyLoading, error: historyError, refetch: refetchHistory } = useAdminFetch(
    () => adminApi.get<{ downloads: DownloadRow[] }>("/reports/history"), []);
  const history = historyData?.downloads ?? [];

  async function generateReport({ report, fmt, range, member }: GenerateRequest) {
    if (generating || !report.source) return;
    if (report.perUser && !member) { toast.error("Choose a member first"); return; }
    setGenerating(report.id);
    toast.loading(`Generating ${report.name}…`, { id:"gen" });
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      let blob: Blob; let rowCount: number; let fileName: string;
      if (report.perUser && member) {
        const [doc] = await memberExport(member.id);
        blob = new Blob([JSON.stringify(doc, null, 2)], { type:"application/json" });
        const vault = (doc.vault ?? {}) as Record<string, unknown[]>;
        rowCount = Object.values(vault).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
        fileName = `member-data_${member.id.slice(0, 8)}_${stamp}.json`;
      } else {
        const all = await report.source();
        const rows = report.dateField ? all.filter(r => inRange(r[report.dateField!], range)) : all;
        rowCount = rows.length;
        fileName = `${report.id}_${stamp}.${fmt.toLowerCase()}`;
        if (fmt === "JSON") {
          blob = new Blob([JSON.stringify(rows, null, 2)], { type:"application/json" });
        } else {
          const { headers, cells } = table(rows, report.fields);
          blob = fmt === "CSV"
            ? new Blob(["﻿" + toCSV(headers, cells)], { type:"text/csv;charset=utf-8" })
            : buildXlsx(headers, cells, report.name);
        }
      }
      saveBlob(fileName, blob);
      toast.success(rowCount === 0 && !report.perUser ? `${report.name}: no matching rows — downloaded an empty file` : `${fileName} downloaded${report.perUser ? "" : ` (${rowCount} rows)`}`, { id:"gen" });

      // Kept on the server so the history survives a refresh (no file is stored).
      adminApi.post("/reports/history", {
        reportId: report.id, // Every admin can read this list, so a member export shows an id, not a name.
        reportName: report.perUser && member ? `${report.name} — member ${member.id.slice(0, 8)}` : report.name,
        format: fmt, dateRange: report.dateField ? RANGE_LABEL[range] : null, rows: rowCount, sizeBytes: blob.size,
      }).then(() => refetchHistory()).catch(() => { /* the download itself succeeded */ });
    } catch (err) {
      toast.error(`Couldn't generate ${report.name}: ${err instanceof Error ? err.message : "request failed"}`, { id:"gen" });
    } finally {
      setGenerating(null);
    }
  }

  /* "Download again" rebuilds the file from today's data with the same settings. */
  function regenerate(dl: DownloadRow) {
    const report = REPORTS.find(r => r.id === dl.report_id);
    if (!report?.source) { toast.error("This report is no longer in the catalog"); return; }
    if (report.perUser) { toast.info("Pick the member again in the catalog to re-export their data"); setActiveTab("reports"); return; }
    const range = (Object.keys(RANGE_LABEL) as Range[]).find(k => RANGE_LABEL[k] === dl.date_range) ?? "all_time";
    void generateReport({ report, fmt: dl.format, range });
  }

  function clearHistory() {
    requestDelete({
      title: isSuper ? "Clear the download history?" : "Clear your download history?",
      label: "",
      confirmLabel: "Clear",
      message: isSuper
        ? "Every admin's download records are removed. Files already downloaded are not affected."
        : "Your download records are removed. Other admins' records stay.",
      onConfirm: async () => {
        try {
          const { cleared } = await adminApi.del<{ cleared: number }>("/reports/history");
          toast.success(`${cleared} download record${cleared === 1 ? "" : "s"} cleared`);
          refetchHistory();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not clear the history");
        }
      },
    });
  }

  function deleteHistoryRow(dl: DownloadRow) {
    requestDelete({
      noun: "download record",
      label: `${dl.report_name} (${dl.format}, ${fmtWhen(dl.created_at)})`,
      onConfirm: async () => {
        try {
          await adminApi.del(`/reports/history/${dl.id}`);
          refetchHistory();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not delete this record");
        }
      },
    });
  }

  const allowed = (r: ReportDef) => (!r.superOnly || isSuper) && (!r.source || !REPORT_MODULES[r.id] || REPORT_MODULES[r.id].some(m => can(m)));
  const filtered = REPORTS.filter(r =>
    !meLoading && allowed(r) &&
    (activeCategory === "all" || r.category === activeCategory) &&
    (search === "" || r.name.toLowerCase().includes(search.toLowerCase()) || r.description.toLowerCase().includes(search.toLowerCase()))
  );

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const stats = [
    { label:"Available Reports",       value:REPORTS.filter(r => r.source && allowed(r)).length, color:"#6E90C9" },
    { label:"Generated This Month",    value:history.filter(d => Date.parse(d.created_at) >= monthStart).length, color:"#D99A6B" },
    { label:"Categories",              value:Object.keys(CATEGORY_META).length, color:"#6FAE8B" },
    { label:"Export Formats",          value:ALL_FORMATS.length, color:"#ED8936" },
  ];

  return (
    <div className="p-6 space-y-6">

      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Download size={15} color="#FFFFFF"/>
          <span style={{ color:"#6E90C9", fontSize:14, ...MONO, letterSpacing:"0.1em" }}>COMMAND CENTER · REPORTS & DOWNLOADS</span>
        </div>
        <h1 style={{ fontFamily:"var(--font-display)", fontSize:32.5, color:"#E8EDF5" }}>Reports & Downloads</h1>
        <p style={{ color:"#8A9AB8", fontSize:16, marginTop:4 }}>
          Export live platform data as CSV, Excel (XLSX) or JSON. Every file is built from the database at the moment you click.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {stats.map(s => (
          <div key={s.label} className="p-4 rounded-2xl text-center" style={CARD}>
            <div style={{ fontFamily:"var(--font-display)", fontSize:35.5, color:s.color, fontWeight:700 }}>{s.value}</div>
            <div style={{ color:"#8A9AB8", fontSize:14, ...MONO }}>{s.label.toUpperCase()}</div>
          </div>
        ))}
      </div>

      {/* Tab switcher */}
      <div className="flex gap-1 p-1 rounded-2xl w-fit" style={{ background:"rgba(91,110,225,0.05)", border:"1px solid rgba(91,110,225,0.1)" }}>
        {([["reports","📋 Report Catalog"],["history","📥 Download History"]] as const).map(([id, label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className="px-5 py-2 rounded-xl text-sm font-semibold"
            style={{ background:activeTab===id?"#5B6EE1":"transparent", color:activeTab===id?"#fff":"#8A9AB8" }}>
            {label}
          </button>
        ))}
      </div>

      {/* REPORT CATALOG */}
      {activeTab === "reports" && (
        <div className="space-y-5">
          <div className="flex gap-3 flex-wrap items-center">
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search reports…" style={{ ...INPUT, width:220, maxWidth:"100%", padding:"8px 12px" }}/>
            <div className="flex gap-1 flex-wrap">
              <button onClick={() => setActiveCategory("all")}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold"
                style={{ background:activeCategory==="all"?"#5B6EE1":"rgba(91,110,225,0.04)", color:activeCategory==="all"?"#fff":"#8A9AB8", border:"1px solid rgba(91,110,225,0.1)" }}>
                All
              </button>
              {(Object.entries(CATEGORY_META) as [ReportDef["category"], typeof CATEGORY_META[ReportDef["category"]]][]).map(([key, meta]) => (
                <button key={key} onClick={() => setActiveCategory(key)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold"
                  style={{ background:activeCategory===key?`${meta.color}18`:"rgba(91,110,225,0.04)", color:activeCategory===key?meta.color:"#8A9AB8", border:`1px solid ${activeCategory===key?meta.color+"30":"rgba(91,110,225,0.1)"}` }}>
                  {meta.icon} {meta.label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 && (
            <div className="text-center py-12" style={{ color:"#8A9AB8" }}>No reports match your search.</div>
          )}
          <div className="space-y-3">
            {filtered.map(r => (
              <ReportCard key={r.id} report={r} busy={generating === r.id} onGenerate={req => void generateReport(req)}/>
            ))}
          </div>
        </div>
      )}

      {/* DOWNLOAD HISTORY (saved on the server) */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div style={{ color:"#8A9AB8", fontSize:16 }}>{history.length} download{history.length === 1 ? "" : "s"} recorded</div>
            <div className="flex items-center gap-2">
              <button onClick={refetchHistory} className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs"
                style={{ background:"rgba(91,110,225,0.06)", color:"#8A9AB8", border:"1px solid rgba(91,110,225,0.15)" }}>
                <RefreshCw size={11} className={historyLoading ? "animate-spin" : undefined}/> Refresh
              </button>
              {history.length > 0 && (
                <button onClick={clearHistory}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs"
                  style={{ background:"rgba(252,129,129,0.08)", color:"#FC8181", border:"1px solid rgba(252,129,129,0.2)" }}>
                  <X size={11}/> Clear History
                </button>
              )}
            </div>
          </div>

          {historyError ? (
            <div className="p-8 rounded-2xl text-center" style={{ ...CARD, color:"#FC8181", fontSize:15 }}>{historyError}</div>
          ) : history.length === 0 ? (
            <div className="p-8 rounded-2xl text-center" style={{ ...CARD, color:"#8A9AB8", fontSize:15 }}>
              {historyLoading ? "Loading download history…" : "No downloads yet. Generate a report from the catalog and it will be listed here."}
            </div>
          ) : (
            <div className="rounded-2xl overflow-x-auto" style={CARD}>
              <table className="w-full text-sm" style={{ borderCollapse:"collapse" }}>
                <thead>
                  <tr style={{ background:"rgba(91,110,225,0.04)", borderBottom:"1px solid rgba(91,110,225,0.08)" }}>
                    {["Report","Format","Generated","By","Size","Rows","Action"].map(h => (
                      <th key={h} style={{ padding:"12px 16px", textAlign:"left", color:"#8A9AB8", fontSize:12.5, ...MONO, fontWeight:600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.map((dl, i) => {
                    const color = dl.format === "CSV" ? "#48BB78" : dl.format === "XLSX" ? "#6FAE8B" : "#F6AD55";
                    return (
                      <tr key={dl.id} style={{ borderBottom: i < history.length-1 ? "1px solid rgba(91,110,225,0.06)" : "none" }}>
                        <td style={{ padding:"12px 16px" }}>
                          <div style={{ color:"#E8EDF5", fontWeight:500, fontSize:16 }}>{dl.report_name}</div>
                          <div style={{ color:"#8A9AB8", fontSize:14, ...MONO }}>{dl.report_id}{dl.date_range ? ` · ${dl.date_range}` : ""}</div>
                        </td>
                        <td style={{ padding:"12px 16px" }}>
                          <span className="px-2 py-0.5 rounded font-bold text-xs" style={{ background:`${color}15`, color, ...MONO }}>{dl.format}</span>
                        </td>
                        <td style={{ padding:"12px 16px", color:"#8A9AB8", fontSize:15, whiteSpace:"nowrap" }}>{fmtWhen(dl.created_at)}</td>
                        <td style={{ padding:"12px 16px", color:"#8A9AB8", fontSize:15 }}>{dl.admin_email ?? "—"}</td>
                        <td style={{ padding:"12px 16px", color:"#8A9AB8", fontSize:15, ...MONO }}>{formatBytes(dl.size_bytes)}</td>
                        <td style={{ padding:"12px 16px", color:"#8A9AB8", fontSize:15, ...MONO }}>{dl.row_count.toLocaleString()}</td>
                        <td style={{ padding:"12px 16px" }}>
                          <div className="flex items-center gap-2">
                            <button onClick={() => regenerate(dl)} disabled={!!generating}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-semibold"
                              style={{ background:"rgba(91,110,225,0.06)", color:"#6E90C9", opacity: generating ? 0.5 : 1 }}>
                              <Download size={11}/> Download again
                            </button>
                            <button onClick={() => deleteHistoryRow(dl)} title="Delete this record" aria-label="Delete this download record" style={{ color:"#FC8181", padding:4 }}>
                              <Trash2 size={13}/>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-start gap-3 px-4 py-3 rounded-2xl" style={{ background:"rgba(91,110,225,0.04)", border:"1px solid rgba(91,110,225,0.1)" }}>
            <Shield size={14} color="#FFFFFF" style={{ marginTop:1, flexShrink:0 }}/>
            <div style={{ color:"#8A9AB8", fontSize:15, lineHeight:1.6 }}>
              Files are built in your browser from live data and are never stored on the server; this list records who downloaded what and when.
              "Download again" rebuilds the file from today's data with the same settings. Every member-data (GDPR) export is also written to the audit log.
            </div>
          </div>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
