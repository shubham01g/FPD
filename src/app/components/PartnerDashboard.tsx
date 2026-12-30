/* Partner Portal dashboard (finalpassdown.com/partner), laid out like the
   client's Figma "Partner Dashboard": a sidebar with Overview / Referrals /
   Payouts / Resources / Company Profile / Password & Security. Every number
   is real (GET /account/partner);
   nothing here is demo data. The referral link lives here — the welcome email
   only links to this page. */
import React, { useMemo, useState } from "react";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { useNavigate } from "react-router";
import {
  LayoutDashboard, Users, Wallet, BookOpen, LogOut, ArrowLeft, Copy, Download,
  Package, TrendingUp, Award, Calendar, Loader2, Save, Mail, Gift, CircleDollarSign, Lock, Building2, ShieldCheck, KeyRound,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { changePassword } from "../services/auth";
import { isPartnerOnly } from "../services/partnerApi";
import { TwoFactorSettingsCard } from "./twofa/TwoFactorSettingsCard";
import { PayoutAccountCard } from "./PayoutAccountCard";
import { AdBanner } from "./ads/AdBanner";
import { toast } from "sonner";
import { FpdLogo } from "./FpdLogo";
import { copyWithToast } from "../utils/clipboard";
import { publicOrigin } from "../utils/publicOrigin";
import { FPD_EMAIL } from "../utils/fpdEmails";
import { partnerApi, type PartnerData, type PartnerProfile } from "../services/partnerApi";

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const DISPLAY: React.CSSProperties = { fontFamily: "var(--font-display)" };
const CARD: React.CSSProperties = { background: "#101728", border: "1px solid rgba(255,255,255,0.06)", boxShadow: "0 10px 34px -18px rgba(0,0,0,0.6)", borderRadius: 20 };
const MUTED = "#8A9AB8";
const TEXT = "#E8EDF5";
const BAR = "#7E90E8"; // validated against #101728 (dataviz validator, dark mode)

/* Tier thresholds as the database applies them (apply_partner_volume_tier):
   every referred account counts; 51+ → Tier 2, 101+ → Tier 3. */
const TIERS = [
  { tier: 1, rate: 10, min: 0, range: "1–50 accounts" },
  { tier: 2, rate: 15, min: 51, range: "51–100 accounts" },
  { tier: 3, rate: 20, min: 101, range: "101+ accounts" },
] as const;

type Tab = "overview" | "referrals" | "payouts" | "resources" | "settings" | "security";
const NAV: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={16}/> },
  { id: "referrals", label: "Referrals", icon: <Users size={16}/> },
  { id: "payouts", label: "Payouts", icon: <Wallet size={16}/> },
  { id: "resources", label: "Resources", icon: <BookOpen size={16}/> },
  { id: "settings", label: "Company Profile", icon: <Building2 size={16}/> },
  { id: "security", label: "Password & Security", icon: <ShieldCheck size={16}/> },
];

const usd = (n: number) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
const monthLabel = (ym: string) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
const planLabel = (p: string) => (p === "none" || !p ? "No plan yet" : p.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="p-5" style={CARD}>
      <div style={{ ...MONO, color: MUTED, fontSize: 12.5, letterSpacing: "0.06em" }}>{label}</div>
      <div style={{ ...DISPLAY, fontSize: 30, color: TEXT, marginTop: 6, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ color: MUTED, fontSize: 13.5, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
      <div>
        <h2 style={{ ...DISPLAY, fontSize: 24, color: TEXT }}>{title}</h2>
        {sub && <p style={{ color: MUTED, fontSize: 15, marginTop: 2 }}>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function PartnerDashboard({ data, onSignOut, onReload }: { data: PartnerData; onSignOut: () => void; onReload: () => void }) {
  const p = data.partner!;
  const navigate = useNavigate();
  // Back from Stripe's bank setup (?payouts=…): open the Payouts tab, where the card reads it.
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(window.location.search).has("payouts") ? "payouts" : "overview"));
  // A partner-only sign-in (lib/partners.ts) has no member dashboard to go back to.
  const { session } = useAuth();
  const partnerOnly = isPartnerOnly(session?.user);
  const link = `${publicOrigin()}/signup?ref=${encodeURIComponent(p.partner_code)}`;
  const rate = Math.round(Number(p.commission_rate) * 100);
  const accounts = data.stats.totalAccounts;
  const initials = p.organization_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "P";
  const copyLink = () => { void copyWithToast(link, "Referral link copied"); };

  const downloadReport = () => {
    const rows: (string | number)[][] = [
      ["Final Pass Down — partner payout report"],
      ["Organization", p.organization_name], ["Partner code", p.partner_code], ["Generated", new Date().toISOString().slice(0, 10)],
      [],
      ["Total earned", data.stats.totalEarned.toFixed(2)], ["Earned, not yet paid out", data.stats.unpaid.toFixed(2)], ["Paid out", data.stats.paidOut.toFixed(2)],
      [],
      ["Month", "Commission (USD)"], ...data.monthly.map((m) => [m.month, m.amount.toFixed(2)]),
      [],
      ["Payout created", "Period", "Amount (USD)", "Status", "Paid on"],
      ...data.payouts.map((po) => [po.created_at.slice(0, 10), po.billing_period ?? "", Number(po.amount).toFixed(2), po.status, po.processed_at?.slice(0, 10) ?? ""]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `fpd-partner-payouts-${p.partner_code}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-h-screen md:flex" style={{ background: "#070A12", fontFamily: "var(--font-body)" }}>
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex md:flex-col w-64 flex-shrink-0 border-r sticky top-0 h-screen" style={{ background: "#0B1020", borderColor: "rgba(91,110,225,0.14)" }}>
        <div className="px-5 pt-6 pb-4">
          <FpdLogo variant="inline" height={44}/>
          <div style={{ ...MONO, color: "#5E6E8C", fontSize: 11, marginTop: 6, letterSpacing: "0.1em" }}>PARTNER PORTAL</div>
        </div>
        <div className="mx-4 mb-4 p-3.5 rounded-2xl" style={{ background: "rgba(91,110,225,0.08)", border: "1px solid rgba(91,110,225,0.18)" }}>
          <div style={{ color: TEXT, fontSize: 15, fontWeight: 600 }} className="truncate">{p.organization_name}</div>
          <div style={{ ...MONO, color: "#AEB9F5", fontSize: 11.5, marginTop: 2 }}>TIER {p.tier} · {rate}% COMMISSION</div>
          <div style={{ color: MUTED, fontSize: 12.5, marginTop: 2 }}>{accounts} referred account{accounts === 1 ? "" : "s"}</div>
        </div>
        <nav className="flex-1 px-3 space-y-1" aria-label="Partner portal">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setTab(n.id)} aria-current={tab === n.id ? "page" : undefined}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left"
              style={{ background: tab === n.id ? "rgba(91,110,225,0.16)" : "transparent", color: tab === n.id ? TEXT : MUTED, fontSize: 15, fontWeight: tab === n.id ? 600 : 400 }}>
              {n.icon}{n.label}
            </button>
          ))}
        </nav>
        <div className="px-3 pb-5 space-y-1">
          {!partnerOnly && (
            <button onClick={() => navigate("/dashboard")} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl" style={{ color: MUTED, fontSize: 14.5 }}>
              <ArrowLeft size={15}/> Exit Portal
            </button>
          )}
          <button onClick={onSignOut} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl" style={{ color: MUTED, fontSize: 14.5 }}>
            <LogOut size={15}/> Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        {/* Header */}
        <header className="sticky top-0 z-20 border-b px-4 md:px-8 py-4" style={{ background: "rgba(7,10,18,0.96)", borderColor: "rgba(91,110,225,0.14)", backdropFilter: "blur(14px)" }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="md:hidden mb-1"><FpdLogo variant="inline" height={34}/></div>
              <h1 style={{ ...DISPLAY, fontSize: 26, color: TEXT }}>Partner Dashboard</h1>
              <div style={{ ...MONO, color: MUTED, fontSize: 12.5 }} className="truncate">{p.organization_name} · Tier {p.tier} · {rate}% commission</div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <LanguageSwitcher/>
              <button onClick={onSignOut} className="md:hidden p-2 rounded-xl" aria-label="Sign out" style={{ color: MUTED }}><LogOut size={17}/></button>
              <div className="flex items-center justify-center rounded-full" aria-hidden
                style={{ width: 38, height: 38, background: "rgba(91,110,225,0.2)", color: "#AEB9F5", fontSize: 14, fontWeight: 700 }}>{initials}</div>
            </div>
          </div>
          {/* Tabs (mobile) */}
          <div className="md:hidden flex gap-2 overflow-x-auto mt-3 -mx-1 px-1 pb-1" role="tablist">
            {NAV.map((n) => (
              <button key={n.id} role="tab" aria-selected={tab === n.id} onClick={() => setTab(n.id)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl flex-shrink-0"
                style={{ background: tab === n.id ? "rgba(91,110,225,0.18)" : "rgba(255,255,255,0.04)", color: tab === n.id ? TEXT : MUTED, fontSize: 14 }}>
                {n.icon}{n.label}
              </button>
            ))}
          </div>
        </header>

        <main className="px-4 md:px-8 py-6 md:py-8 max-w-6xl space-y-6">
          {p.status !== "active" && (
            <div className="p-4 rounded-2xl" style={{ background: "rgba(246,173,85,0.08)", color: "#F6AD55", fontSize: 15 }}>
              Your partner account is {p.status}. New signups aren't credited until it's active again. Contact {FPD_EMAIL.partnerships}.
            </div>
          )}
          <AdBanner placement="partner-top"/>
          {tab === "overview" && <Overview data={data} rate={rate} onCopy={copyLink} onReport={downloadReport} onTab={setTab}/>}
          {tab === "referrals" && <Referrals data={data} link={link} onCopy={copyLink}/>}
          {tab === "payouts" && <Payouts data={data} onReport={downloadReport}/>}
          {tab === "resources" && <Resources/>}
          {tab === "settings" && <SettingsTab partner={p} onSaved={onReload}/>}
          {tab === "security" && <SecurityTab email={session?.user?.email ?? p.contact_email}/>}
        </main>
      </div>
    </div>
  );
}

/* ── Overview ─────────────────────────────────────────────────────── */
function Overview({ data, rate, onCopy, onReport, onTab }: {
  data: PartnerData; rate: number; onCopy: () => void; onReport: () => void; onTab: (t: Tab) => void;
}) {
  const p = data.partner!;
  const accounts = data.stats.totalAccounts;
  const next = TIERS.find((t) => t.tier === p.tier + 1);
  const current = TIERS.find((t) => t.tier === p.tier) ?? TIERS[0];
  const toGo = next ? Math.max(0, next.min - accounts) : 0;
  const progress = next ? Math.min(100, Math.round((accounts / next.min) * 100)) : 100;
  const max = Math.max(0, ...data.monthly.map((m) => m.amount));
  const empty = max <= 0;
  const nextPayout = data.stats.pendingPayout > 0 ? data.stats.pendingPayout : data.stats.unpaid;

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="REFERRED ACCOUNTS" value={String(accounts)} sub={`${data.stats.activePaid} on a paid plan`}/>
        <Kpi label="CURRENT TIER" value={`${rate}%`} sub={`Tier ${p.tier} commission`}/>
        <Kpi label="MONTHLY EARNED" value={usd(data.stats.monthlyEarned)} sub="Last 30 days"/>
        <Kpi label="TOTAL EARNED" value={usd(data.stats.totalEarned)} sub="All time"/>
      </div>

      {/* Next tier */}
      <div className="p-5" style={CARD}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ ...MONO, color: "#8FD0AA", fontSize: 12.5, letterSpacing: "0.06em" }}>{next ? "NEXT TIER UNLOCK" : "TOP TIER"}</div>
            <div style={{ color: TEXT, fontSize: 17, marginTop: 4 }}>
              {next ? `Tier ${next.tier} (${next.rate}% commission) — ${next.range}` : `Tier ${current.tier} (${current.rate}% commission) — you're on the highest tier`}
            </div>
          </div>
          {next && <div style={{ ...MONO, color: "#8FD0AA", fontSize: 14 }}>{toGo} more account{toGo === 1 ? "" : "s"}</div>}
        </div>
        <div className="mt-4 rounded-full overflow-hidden" style={{ height: 10, background: "rgba(255,255,255,0.06)" }}
          role="progressbar" aria-valuemin={0} aria-valuemax={next?.min ?? accounts} aria-valuenow={accounts} aria-label="Progress to next tier">
          <div style={{ width: `${progress}%`, height: "100%", background: "#6FAE8B", borderRadius: 999, transition: "width 0.4s" }}/>
        </div>
        <div style={{ color: MUTED, fontSize: 13, marginTop: 6 }}>
          {next ? `${accounts} / ${next.min} accounts to unlock ${next.rate}% commission. Tiers rise automatically and never go down.` : `${accounts} referred accounts.`}
        </div>
      </div>

      {/* Monthly commission chart — single series, so no legend; the title names it */}
      <div className="p-5" style={CARD}>
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <div>
            <h3 style={{ ...DISPLAY, fontSize: 20, color: TEXT }}>Monthly Commission Earnings</h3>
            <div style={{ color: MUTED, fontSize: 13.5 }}>Last 6 months · net of refunds</div>
          </div>
        </div>
        {empty ? (
          <div className="text-center py-10" style={{ color: MUTED, fontSize: 15 }}>
            No commission yet. You earn {rate}% of every plan payment from members who sign up through your link.
          </div>
        ) : (
          <div className="flex items-end gap-2 sm:gap-3" style={{ height: 190 }} role="img"
            aria-label={`Monthly commission: ${data.monthly.map((m) => `${monthLabel(m.month)} ${usd(m.amount)}`).join(", ")}`}>
            {data.monthly.map((m, i) => {
              const h = max > 0 ? Math.max(m.amount > 0 ? 4 : 0, Math.round((Math.max(0, m.amount) / max) * 140)) : 0;
              const isLast = i === data.monthly.length - 1;
              return (
                <div key={m.month} className="group flex-1 flex flex-col items-center gap-1.5 relative" title={`${monthLabel(m.month)}: ${usd(m.amount)}`}>
                  <span style={{ ...MONO, color: isLast || m.amount === max ? TEXT : MUTED, fontSize: 11.5 }}>{m.amount > 0 ? usd(m.amount) : ""}</span>
                  <div className="w-full flex items-end" style={{ height: 140 }}>
                    <div className="w-full transition-opacity group-hover:opacity-100"
                      style={{ height: h, background: BAR, opacity: isLast ? 1 : 0.75, borderRadius: "4px 4px 0 0" }}/>
                  </div>
                  <span style={{ ...MONO, color: MUTED, fontSize: 11.5 }}>{monthLabel(m.month)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5" style={CARD}>
          <div style={{ ...MONO, color: MUTED, fontSize: 12.5, letterSpacing: "0.06em" }}>NEXT PAYOUT</div>
          <div style={{ ...DISPLAY, fontSize: 32, color: TEXT, marginTop: 6 }}>{usd(nextPayout)}</div>
          <div style={{ color: MUTED, fontSize: 14, marginTop: 4, lineHeight: 1.6 }}>
            {data.stats.pendingPayout > 0
              ? "Approved and being sent by the Final Pass Down partnerships team."
              : "Earned so far and not yet paid out. The partnerships team reviews and sends payouts monthly."}
          </div>
          <button onClick={() => onTab("payouts")} className="mt-3 text-sm" style={{ color: "#AEB9F5" }}>See payout history →</button>
        </div>
        <div className="p-5" style={CARD}>
          <div style={{ ...MONO, color: MUTED, fontSize: 12.5, letterSpacing: "0.06em", marginBottom: 10 }}>QUICK ACTIONS</div>
          <div className="space-y-2">
            <QuickAction icon={<Copy size={15}/>} label="Copy Referral Link" onClick={onCopy}/>
            <QuickAction icon={<Download size={15}/>} label="Download Payout Report" onClick={onReport}/>
            <QuickAction icon={<Package size={15}/>} label="Marketing Kit" note="Coming soon" disabled/>
          </div>
        </div>
      </div>
    </>
  );
}

function QuickAction({ icon, label, onClick, note, disabled }: { icon: React.ReactNode; label: string; onClick?: () => void; note?: string; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-left disabled:cursor-not-allowed"
      style={{ background: "rgba(91,110,225,0.07)", border: "1px solid rgba(91,110,225,0.15)", color: disabled ? "#5E6E8C" : "#C9D2F5", fontSize: 15 }}>
      <span className="flex items-center gap-2.5">{icon}{label}</span>
      <span style={{ fontSize: 12.5, color: "#5E6E8C" }}>{note ?? "→"}</span>
    </button>
  );
}

/* ── Referrals ────────────────────────────────────────────────────── */
function Referrals({ data, link, onCopy }: { data: PartnerData; link: string; onCopy: () => void }) {
  const p = data.partner!;
  return (
    <>
      <SectionTitle title="Your Referrals" sub="Members who signed up through your link. Names are shown as initials for their privacy."
        action={<button onClick={onCopy} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold" style={{ background: "rgba(91,110,225,0.18)", color: "#C9D2F5" }}><Copy size={14}/> Copy Referral Link</button>}/>
      <div className="p-5" style={CARD}>
        <div style={{ ...MONO, color: MUTED, fontSize: 12.5, marginBottom: 8 }}>YOUR REFERRAL LINK</div>
        <div className="flex gap-2 flex-wrap items-center">
          <code style={{ color: "#9CC7E6", fontSize: 15, wordBreak: "break-all", flex: 1 }}>{link}</code>
          <button onClick={onCopy} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm" style={{ background: "rgba(91,110,225,0.12)", color: "#AEB9F5" }}><Copy size={13}/> Copy</button>
        </div>
        <div style={{ color: MUTED, fontSize: 13.5, marginTop: 8 }}>
          Partner code <strong style={{ color: TEXT }}>{p.partner_code}</strong>. Anyone who signs up within 60 days of opening this link is credited to you.
        </div>
      </div>
      <div style={CARD} className="overflow-x-auto">
        {data.referrals.length === 0 ? (
          <div className="p-8 text-center" style={{ color: MUTED }}>No signups through your link yet. Share it with your clients to get started.</div>
        ) : (
          <table className="w-full text-left" style={{ minWidth: 560 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                {["#", "Client", "Plan", "Joined", "Commission earned", "Status"].map((h) => (
                  <th key={h} className="px-5 py-3" style={{ ...MONO, color: MUTED, fontSize: 12.5, fontWeight: 500 }}>{h.toUpperCase()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.referrals.map((r, i) => (
                <tr key={i} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  <td className="px-5 py-3" style={{ ...MONO, color: MUTED, fontSize: 13 }}>{String(data.referrals.length - i).padStart(3, "0")}</td>
                  <td translate="no" className="px-5 py-3" style={{ color: TEXT, fontSize: 15 }}>{r.name}</td>
                  <td className="px-5 py-3" style={{ color: MUTED, fontSize: 14.5 }}>{planLabel(r.plan)}</td>
                  <td className="px-5 py-3" style={{ color: MUTED, fontSize: 14.5 }}>{fmtDate(r.referredAt)}</td>
                  <td className="px-5 py-3" style={{ ...MONO, color: TEXT, fontSize: 14 }}>{usd(r.commission)}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-0.5 rounded" style={{ ...MONO, fontSize: 12, color: r.status === "active" && r.plan !== "none" ? "#8FD0AA" : MUTED, background: "rgba(255,255,255,0.05)" }}>
                      {(r.plan === "none" ? "no plan" : r.status).toUpperCase()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/* ── Payouts ──────────────────────────────────────────────────────── */
function Payouts({ data, onReport }: { data: PartnerData; onReport: () => void }) {
  return (
    <>
      <PayoutAccountCard returnPath="/partner" cardStyle={CARD} text={TEXT} muted={MUTED}/>
      <SectionTitle title="Payout History" sub="Payouts are reviewed and sent monthly by the Final Pass Down partnerships team, to the bank account you connect above."
        action={<button onClick={onReport} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold" style={{ background: "rgba(91,110,225,0.18)", color: "#C9D2F5" }}><Download size={14}/> Download report (CSV)</button>}/>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Kpi label="TOTAL EARNED" value={usd(data.stats.totalEarned)} sub="All time, net of refunds"/>
        <Kpi label="PENDING" value={usd(data.stats.unpaid + data.stats.pendingPayout)} sub="Earned, not yet paid"/>
        <Kpi label="PAID OUT" value={usd(data.stats.paidOut)} sub={`${data.payouts.filter((x) => x.status === "paid").length} payout(s)`}/>
      </div>
      <div style={CARD} className="overflow-x-auto">
        {data.payouts.length === 0 ? (
          <div className="p-8 text-center" style={{ color: MUTED }}>No payouts yet.</div>
        ) : (
          <table className="w-full text-left" style={{ minWidth: 520 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                {["Period", "Created", "Amount", "Status", "Paid on"].map((h) => (
                  <th key={h} className="px-5 py-3" style={{ ...MONO, color: MUTED, fontSize: 12.5, fontWeight: 500 }}>{h.toUpperCase()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.payouts.map((po, i) => (
                <tr key={i} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  <td className="px-5 py-3" style={{ ...MONO, color: TEXT, fontSize: 13.5 }}>{po.billing_period ?? "—"}</td>
                  <td className="px-5 py-3" style={{ color: MUTED, fontSize: 14.5 }}>{fmtDate(po.created_at)}</td>
                  <td className="px-5 py-3" style={{ ...MONO, color: TEXT, fontSize: 14 }}>{usd(Number(po.amount))}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-0.5 rounded" style={{ ...MONO, fontSize: 12, color: po.status === "paid" ? "#8FD0AA" : po.status === "failed" ? "#FC8181" : "#D9B36B", background: "rgba(255,255,255,0.05)" }}>
                      {po.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-5 py-3" style={{ color: MUTED, fontSize: 14.5 }}>{fmtDate(po.processed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/* ── Resources ────────────────────────────────────────────────────── */
function Resources() {
  const soon = [
    { icon: <Package size={18}/>, title: "Marketing Kit", text: "Logos, brochures and email copy to share Final Pass Down with your clients." },
    { icon: <BookOpen size={18}/>, title: "Client Onboarding Guide", text: "How to walk a client through signing up and setting up their vault." },
    { icon: <TrendingUp size={18}/>, title: "Commission Calculator", text: "Estimate your monthly earnings by number of referred accounts." },
  ];
  return (
    <>
      <SectionTitle title="Partner Resources" sub="Materials for working with your clients."/>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {soon.map((r) => (
          <div key={r.title} className="p-5" style={CARD}>
            <div className="flex items-center justify-between">
              <span style={{ color: "#AEB9F5" }}>{r.icon}</span>
              <span className="px-2 py-0.5 rounded" style={{ ...MONO, fontSize: 11.5, color: MUTED, background: "rgba(255,255,255,0.05)" }}>COMING SOON</span>
            </div>
            <div style={{ color: TEXT, fontSize: 16.5, fontWeight: 600, marginTop: 10 }}>{r.title}</div>
            <div style={{ color: MUTED, fontSize: 14, marginTop: 4, lineHeight: 1.55 }}>{r.text}</div>
          </div>
        ))}
        <div className="p-5" style={CARD}>
          <span style={{ color: "#8FD0AA" }}><Award size={18}/></span>
          <div style={{ color: TEXT, fontSize: 16.5, fontWeight: 600, marginTop: 10 }}>How tiers work</div>
          <div className="space-y-1 mt-2">
            {TIERS.map((t) => (
              <div key={t.tier} className="flex justify-between" style={{ fontSize: 14 }}>
                <span style={{ color: MUTED }}>Tier {t.tier} · {t.range}</span><span style={{ ...MONO, color: TEXT }}>{t.rate}%</span>
              </div>
            ))}
          </div>
          <div style={{ color: MUTED, fontSize: 13, marginTop: 8, lineHeight: 1.5 }}>Lifetime recurring: you earn for as long as each referred member stays subscribed.</div>
        </div>
        <div className="p-5" style={CARD}>
          <span style={{ color: "#AEB9F5" }}><Mail size={18}/></span>
          <div style={{ color: TEXT, fontSize: 16.5, fontWeight: 600, marginTop: 10 }}>Partnerships team</div>
          <div style={{ color: MUTED, fontSize: 14, marginTop: 4, lineHeight: 1.55 }}>
            Questions about referrals, payouts or materials? Email <a href={`mailto:${FPD_EMAIL.partnerships}`} style={{ color: "#AEB9F5" }}>{FPD_EMAIL.partnerships}</a>.
          </div>
        </div>
      </div>
    </>
  );
}

/* ── Settings ─────────────────────────────────────────────────────── */
const SETTINGS_FIELDS: { key: keyof PartnerProfile; label: string; type?: string; span?: 2 }[] = [
  { key: "organization_name", label: "ORGANIZATION NAME" },
  { key: "legal_name", label: "LEGAL BUSINESS NAME" },
  { key: "general_email", label: "GENERAL EMAIL", type: "email" },
  { key: "main_phone", label: "MAIN PHONE", type: "tel" },
  { key: "website", label: "WEBSITE" },
  { key: "street_address", label: "STREET ADDRESS" },
  { key: "city", label: "CITY" },
  { key: "state", label: "STATE" },
  { key: "zip", label: "ZIP" },
  { key: "contact_name", label: "PRIMARY CONTACT" },
  { key: "contact_title", label: "TITLE" },
  { key: "contact_phone", label: "DIRECT PHONE", type: "tel" },
];

function SettingsTab({ partner, onSaved }: { partner: PartnerProfile; onSaved: () => void }) {
  const initial = useMemo(() => Object.fromEntries(SETTINGS_FIELDS.map((f) => [f.key, String(partner[f.key] ?? "")])), [partner]);
  const [form, setForm] = useState<Record<string, string>>(initial);
  const [saving, setSaving] = useState(false);
  const dirty = SETTINGS_FIELDS.some((f) => form[f.key] !== initial[f.key]);

  const save = async () => {
    setSaving(true);
    try {
      const patch = Object.fromEntries(SETTINGS_FIELDS.filter((f) => form[f.key] !== initial[f.key]).map((f) => [f.key, form[f.key]]));
      await partnerApi.update(patch);
      toast.success("Details saved");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const fee = partner.setup_fee_paid
    ? { icon: <CircleDollarSign size={15}/>, text: `Paid · ${fmtDate(partner.joined_at)}` }
    : partner.setup_fee_waived
      ? { icon: <Gift size={15}/>, text: `Waived by Final Pass Down · ${fmtDate(partner.setup_fee_waived_at)}` }
      : { icon: <CircleDollarSign size={15}/>, text: "—" };

  return (
    <>
      <SectionTitle title="Company Profile" sub="Your organization and contact details. Final Pass Down uses these to reach you about referrals and payouts."/>
      <div className="p-5 sm:p-6" style={CARD}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SETTINGS_FIELDS.map((f) => (
            <div key={f.key}>
              <label htmlFor={`ps-${f.key}`} style={{ ...MONO, color: MUTED, fontSize: 12.5, display: "block", marginBottom: 6 }}>{f.label}</label>
              <input id={`ps-${f.key}`} type={f.type ?? "text"} value={form[f.key]} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                className="w-full px-4 py-2.5 rounded-xl" style={{ background: "#141B2E", border: "1px solid rgba(91,110,225,0.25)", color: "#FFFFFF", fontSize: 16, outline: "none" }}/>
            </div>
          ))}
        </div>
        <div className="flex justify-end mt-5">
          <button onClick={save} disabled={!dirty || saving} className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm disabled:opacity-50"
            style={{ background: "linear-gradient(135deg,#5B6EE1,#4A5BCB)", color: "#F0F4FA" }}>
            {saving ? <Loader2 size={14} className="animate-spin"/> : <Save size={14}/>} Save changes
          </button>
        </div>
      </div>
      <div className="p-5 sm:p-6 space-y-3" style={CARD}>
        {[
          { label: "Sign-in / contact email", value: partner.contact_email, note: `To change it, email ${FPD_EMAIL.partnerships}.` },
          { label: "Partner code", value: partner.partner_code },
          { label: "Current tier", value: `Tier ${partner.tier} · ${Math.round(Number(partner.commission_rate) * 100)}% commission` },
          { label: "Partner since", value: fmtDate(partner.joined_at) },
        ].map((r) => (
          <div key={r.label} className="flex items-start justify-between gap-4 py-1.5 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
            <span style={{ color: MUTED, fontSize: 14.5 }} className="flex items-center gap-1.5"><Lock size={12}/>{r.label}</span>
            <span className="text-right" style={{ color: TEXT, fontSize: 14.5 }}>{r.value}{r.note && <span style={{ display: "block", color: "#5E6E8C", fontSize: 12.5 }}>{r.note}</span>}</span>
          </div>
        ))}
        <div className="flex items-start justify-between gap-4 py-1.5 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
          <span style={{ color: MUTED, fontSize: 14.5 }} className="flex items-center gap-1.5"><Lock size={12}/>Setup fee</span>
          <span className="flex items-center gap-1.5" style={{ color: TEXT, fontSize: 14.5 }}>{fee.icon}{fee.text}</span>
        </div>
        <div className="flex items-start justify-between gap-4 py-1.5">
          <span style={{ color: MUTED, fontSize: 14.5 }} className="flex items-center gap-1.5"><Calendar size={12}/>Payout method</span>
          <span className="text-right" style={{ color: TEXT, fontSize: 14.5 }}>
            Bank transfer (ACH) through Stripe
            <span style={{ display: "block", color: "#5E6E8C", fontSize: 12.5 }}>Connect or change your bank in the Payouts tab.</span>
          </span>
        </div>
      </div>
    </>
  );
}

/* ── Password & Security ──────────────────────────────────────────── */
/* Client fix list 2026-12-16, item 4: the partner changes their password and
   turns on two-step verification here. Same server routes as a member's
   Account page (routes/password.ts, the 2FA routes). */
function SecurityTab({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const field: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,110,225,0.25)", color: "#FFFFFF", fontSize: 16, outline: "none" };

  const save = async () => {
    if (next.length < 8) { toast.error("The new password must be at least 8 characters"); return; }
    if (next !== confirm) { toast.error("The new passwords don't match"); return; }
    setBusy(true);
    try {
      await changePassword(current, next);
      toast.success("Password changed");
      setCurrent(""); setNext(""); setConfirm("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't change the password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SectionTitle title="Password & Security" sub="How you sign in to the Partner Portal."/>
      <div className="p-5 sm:p-6" style={CARD}>
        <div className="flex items-center gap-2 mb-1"><KeyRound size={16} color="#AEB9F5"/><span style={{ color: TEXT, fontSize: 17, fontWeight: 600 }}>Change password</span></div>
        <p style={{ color: MUTED, fontSize: 14.5, marginBottom: 14 }}>You sign in as <strong style={{ color: TEXT }}>{email}</strong>. Forgot it? Use "Forgot password?" on the sign-in page.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { id: "pw-current", label: "CURRENT PASSWORD", value: current, set: setCurrent, auto: "current-password" },
            { id: "pw-next", label: "NEW PASSWORD (8+)", value: next, set: setNext, auto: "new-password" },
            { id: "pw-confirm", label: "CONFIRM NEW PASSWORD", value: confirm, set: setConfirm, auto: "new-password" },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} style={{ ...MONO, color: MUTED, fontSize: 12.5, display: "block", marginBottom: 6 }}>{f.label}</label>
              <input id={f.id} type="password" autoComplete={f.auto} value={f.value} onChange={(e) => f.set(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl" style={field}/>
            </div>
          ))}
        </div>
        <div className="flex justify-end mt-5">
          <button onClick={() => void save()} disabled={busy || !current || !next || !confirm} className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm disabled:opacity-50"
            style={{ background: "linear-gradient(135deg,#5B6EE1,#4A5BCB)", color: "#F0F4FA" }}>
            {busy ? <Loader2 size={14} className="animate-spin"/> : <Save size={14}/>} Save new password
          </button>
        </div>
      </div>
      <TwoFactorSettingsCard eyebrow="YOUR PARTNER ACCOUNT" portalName="Partner Portal"
        rationale="Your dashboard shows your referrals and your payouts. Add a second step so a password on its own can't open it."
        downloadName="final-pass-down-partner-backup-codes.txt"/>
    </>
  );
}
