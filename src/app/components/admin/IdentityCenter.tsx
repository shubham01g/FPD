/* Operations → Identity Checks (Didit) — client 12-16, "Didit analytics like
   Vital Clone". One place for:
     • the switches: contacts must verify their ID after accepting (7 days),
       new members verify their ID after choosing a plan
     • Didit setup state (which secrets are set)
     • analytics: checks started, approval rate, time to decision, purposes,
       documents, countries, a per-day chart, contact invitations
     • every check, with approve / decline / delete, and Clear all in the
       page header (IdentityChecks.tsx, client 12-19 item 21)
   Server: routes/adminIdentity.ts /analytics and /settings. */
import React, { useState } from "react";
import { BarChart3, CheckCircle, Clock, Loader2, RefreshCw, ScanFace, ShieldCheck, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { adminIdentity, type IdentityAnalytics, type IdentitySettings } from "../../services/identityApi";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { useAdminMe } from "../../hooks/useAdminMe";
import { ClearAllButton, IdentityChecks, IdentityChecksIntro } from "./IdentityChecks";
import { ClearAllChecksDialog } from "./IdentityDeleteDialogs";

const CARD: React.CSSProperties = { background: "#101728", border: "1px solid rgba(91,110,225,0.16)", borderRadius: 16 };
const MUTED = "#8A9AB8";
const TEXT = "#EFF2F9";
const POS = "#48BB78";
const NEG = "#FC8181";
const WARN = "#F6AD55";
const ACCENT = "#8FA0F0";

const PURPOSE_LABEL: Record<string, string> = {
  settings: "Voluntary (Settings)", emergency_recovery: "Emergency Recovery",
  contact_invite: "Contact invitation", onboarding: "New member", periodic: "Monthly face check",
};
const WORKFLOW_LABEL: Record<string, string> = { kyc: "ID + face", biometric: "Face match", reuse: "ID on file" };
const DOC_LABEL: Record<string, string> = {
  P: "Passport", PASSPORT: "Passport", DL: "Driving licence", DRIVERS_LICENSE: "Driving licence", ID: "National ID",
  ID_CARD: "National ID", IDENTITY_CARD: "National ID", RP: "Residence permit", RESIDENCE_PERMIT: "Residence permit",
};
const docLabel = (k: string) => DOC_LABEL[k.toUpperCase()] ?? k.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const RANGES = [7, 30, 90, 365];

function fmtDuration(s: number | null): string {
  if (s === null) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 86400).toFixed(1)} days`;
}

function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      style={{ width: 46, height: 26, borderRadius: 99, border: "none", cursor: disabled ? "not-allowed" : "pointer", flexShrink: 0,
        background: on ? "linear-gradient(180deg,#7E6BD8,#5B6EE1)" : "rgba(255,255,255,0.12)", position: "relative", opacity: disabled ? 0.55 : 1 }}>
      <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .15s" }}/>
    </button>
  );
}

function Stat({ icon, label, value, sub, color = TEXT }: { icon: React.ReactNode; label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ ...CARD, padding: "16px 18px" }}>
      <div className="flex items-center gap-2" style={{ color: MUTED, fontSize: 13.5, fontWeight: 600 }}>{icon}{label}</div>
      <div style={{ fontSize: 28, fontWeight: 750, color, marginTop: 6, fontFamily: "var(--font-display)" }}>{value}</div>
      {sub && <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function Breakdown({ title, rows, label }: { title: string; rows: { key: string; count: number }[]; label: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div style={{ ...CARD, padding: 18 }}>
      <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5, marginBottom: 12 }}>{title}</div>
      {rows.length === 0 ? <div style={{ color: MUTED, fontSize: 14 }}>No checks in this period.</div> : rows.map((r) => (
        <div key={r.key} style={{ marginBottom: 10 }}>
          <div className="flex justify-between" style={{ fontSize: 14, color: "#BCC5DA", marginBottom: 4 }}>
            <span>{label(r.key)}</span><span style={{ fontFamily: "var(--font-mono)", color: MUTED }}>{r.count}</span>
          </div>
          <div style={{ height: 7, borderRadius: 99, background: "rgba(255,255,255,0.06)" }}>
            <div style={{ width: `${(r.count / max) * 100}%`, height: "100%", borderRadius: 99, background: "linear-gradient(90deg,#5B6EE1,#8FA0F0)" }}/>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Checks per day: started (bar) with approved / declined stacked inside. */
function PerDay({ data }: { data: IdentityAnalytics["perDay"] }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.started, d.approved + d.declined)));
  const [hover, setHover] = useState<number | null>(null);
  const h = hover !== null ? data[hover] : null;
  return (
    <div style={{ ...CARD, padding: 18 }}>
      <div className="flex items-center justify-between flex-wrap gap-2" style={{ marginBottom: 12 }}>
        <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5 }}>Checks per day</div>
        <div className="flex gap-3" data-i18n="id-checks" style={{ fontSize: 13, color: MUTED }}>
          <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: "rgba(143,160,240,0.45)", marginRight: 5 }}/>Started</span>
          <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: POS, marginRight: 5 }}/>Approved</span>
          <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: NEG, marginRight: 5 }}/>Declined</span>
        </div>
      </div>
      <div style={{ height: 150, display: "flex", alignItems: "flex-end", gap: data.length > 60 ? 1 : 3 }} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.date} onMouseEnter={() => setHover(i)} title={`${d.date}: ${d.started} started, ${d.approved} approved, ${d.declined} declined`}
            style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", position: "relative", cursor: "default" }}>
            <div style={{ width: "100%", height: `${(d.started / max) * 100}%`, background: hover === i ? "rgba(143,160,240,0.7)" : "rgba(143,160,240,0.45)", borderRadius: "3px 3px 0 0", minHeight: d.started ? 2 : 0 }}/>
            <div style={{ position: "absolute", bottom: 0, left: "25%", width: "50%", display: "flex", flexDirection: "column-reverse" }}>
              <div style={{ height: `${(d.approved / max) * 150}px`, background: POS }}/>
              <div style={{ height: `${(d.declined / max) * 150}px`, background: NEG }}/>
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between" style={{ fontSize: 12.5, color: MUTED, marginTop: 6, fontFamily: "var(--font-mono)" }}>
        <span>{data[0]?.date}</span>
        <span style={{ color: h ? "#BCC5DA" : MUTED }}>{h ? `${h.date} · ${h.started} started · ${h.approved} approved · ${h.declined} declined` : ""}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export function IdentityCenter() {
  const { can } = useAdminMe();
  const canEdit = can("verification", "edit") || can("legacy_management", "edit");
  const canDelete = can("verification", "delete") || can("legacy_management", "delete");
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [listKey, setListKey] = useState(0);
  const [days, setDays] = useState(30);
  const stats = useAdminFetch(() => adminIdentity.analytics(days), [days]);
  const settings = useAdminFetch(() => adminIdentity.settings(), []);
  const [saving, setSaving] = useState<string | null>(null);
  const [local, setLocal] = useState<IdentitySettings | null>(null);
  const sw = local ?? settings.data;

  const save = async (key: "contactsRequired" | "membersRequired", value: boolean) => {
    if (key === "membersRequired" && value && !window.confirm("New members who join from now on will verify their ID after choosing a plan. Members who already joined are not asked. Switch it on?")) return;
    setSaving(key);
    try {
      const r = await adminIdentity.saveSettings({ [key]: value });
      setLocal({ ...r, didit: sw?.didit });
      toast.success("Saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setSaving(null);
  };

  const t = stats.data?.totals;
  const ct = stats.data?.contacts;
  const didit = sw?.didit;

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="flex items-center gap-3" style={{ fontFamily: "var(--font-display)", fontSize: 32.5, color: "var(--foreground)" }}>
            <ScanFace size={30} color={ACCENT}/> Identity Checks (Didit)
          </h1>
          <div style={{ marginTop: 6 }}><IdentityChecksIntro/></div>
        </div>
        <div className="flex items-center gap-2">
          {RANGES.map((d) => (
            <button key={d} onClick={() => setDays(d)}
              style={{ fontSize: 13.5, fontWeight: 700, padding: "7px 13px", borderRadius: 99, cursor: "pointer",
                background: days === d ? "rgba(91,110,225,0.2)" : "rgba(255,255,255,0.04)",
                border: `1px solid ${days === d ? "rgba(91,110,225,0.5)" : "rgba(255,255,255,0.08)"}`, color: days === d ? "#AEB9F5" : MUTED }}>
              {d === 365 ? "1 year" : `${d} days`}
            </button>
          ))}
          {canDelete && <ClearAllButton onClick={() => setClearAllOpen(true)}/>}
          <button onClick={() => { stats.refetch(); settings.refetch(); }} title="Refresh"
            style={{ padding: 8, borderRadius: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: MUTED, cursor: "pointer" }}>
            <RefreshCw size={15}/>
          </button>
        </div>
      </div>

      {/* Switches + setup */}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
        <div style={{ ...CARD, padding: 18 }}>
          <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5, marginBottom: 12 }}>When an ID check is required</div>
          {!sw ? <div style={{ color: MUTED }}><Loader2 size={15} className="animate-spin" style={{ display: "inline", marginRight: 6 }}/>Loading…</div> : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div style={{ color: "#DDE3F2", fontWeight: 600, fontSize: 15 }}>Legacy & Guardian Contacts</div>
                  <div style={{ color: MUTED, fontSize: 13.5, lineHeight: 1.55 }}>After accepting an invitation, the contact verifies their ID right away. They have 7 days, or the invitation is cancelled and the member is told.</div>
                </div>
                <Switch on={sw.contactsRequired} disabled={!canEdit || saving !== null} label="Contacts must verify their ID" onChange={(v) => void save("contactsRequired", v)}/>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div style={{ color: "#DDE3F2", fontWeight: 600, fontSize: 15 }}>New members</div>
                  <div style={{ color: MUTED, fontSize: 13.5, lineHeight: 1.55 }}>
                    After choosing a plan and paying, a new member verifies their ID before the vault opens ("we put security first").
                    {sw.membersSince && <> Applies to members who joined on or after {new Date(sw.membersSince).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.</>}
                  </div>
                </div>
                <Switch on={sw.membersRequired} disabled={!canEdit || saving !== null} label="New members must verify their ID" onChange={(v) => void save("membersRequired", v)}/>
              </div>
              <div style={{ color: MUTED, fontSize: 13 }}>Emergency Recovery checks are always on when Disaster Protection asks for one.</div>
            </div>
          )}
        </div>
        <div style={{ ...CARD, padding: 18 }}>
          <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5, marginBottom: 12 }}>Didit setup</div>
          {!didit ? <div style={{ color: MUTED }}>—</div> : (
            <div className="space-y-2" style={{ fontSize: 14.5 }}>
              {([
                ["API key", didit.apiKey], ["ID + face workflow", didit.kycWorkflow], ["Face-match workflow (optional)", didit.biometricWorkflow],
                ["Webhook secret", didit.webhookSecret],
              ] as const).map(([label, ok]) => (
                <div key={label} className="flex items-center gap-2" style={{ color: ok ? "#BCC5DA" : WARN }}>
                  {ok ? <CheckCircle size={15} color={POS}/> : <XCircle size={15} color={WARN}/>} {label}{ok ? "" : ": not set"}
                </div>
              ))}
              <div style={{ color: didit.ready ? POS : WARN, fontWeight: 600, marginTop: 8 }}>
                {didit.ready ? "Ready: checks can start." : "Not ready: no check is asked for until the API key and ID workflow are set."}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Analytics */}
      {stats.error && <div style={{ ...CARD, padding: 14, color: NEG }}>{stats.error}</div>}
      <div className="grid gap-4" data-i18n="id-checks" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        <Stat icon={<BarChart3 size={14}/>} label="Checks started" value={t ? String(t.started) : "…"} sub={t ? `${t.allTime} all time` : undefined}/>
        <Stat icon={<CheckCircle size={14}/>} label="Approved" value={t ? String(t.approved) : "…"} color={POS} sub={t ? `${t.approvedAllTime} all time` : undefined}/>
        <Stat icon={<XCircle size={14}/>} label="Declined" value={t ? String(t.declined) : "…"} color={NEG}/>
        <Stat icon={<Clock size={14}/>} label="In review" value={t ? String(t.inReview) : "…"} color={WARN} sub="waiting for a person"/>
        <Stat icon={<ShieldCheck size={14}/>} label="Approval rate" value={t ? (t.approvalRate === null ? "—" : `${t.approvalRate}%`) : "…"} sub="of decided checks"/>
        <Stat icon={<Clock size={14}/>} label="Typical time to result" value={t ? fmtDuration(t.medianDecisionSeconds) : "…"} sub="median, automatic decisions"/>
        <Stat icon={<ScanFace size={14}/>} label="Didit sessions" value={t ? String(t.diditSessions) : "…"} sub={t ? `${t.unfinished} not finished · ${t.manualDecisions} decided by staff` : undefined}/>
      </div>

      {stats.data && <PerDay data={stats.data.perDay}/>}

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))" }}>
        <Breakdown title="Why the check was asked" rows={stats.data?.byPurpose ?? []} label={(k) => PURPOSE_LABEL[k] ?? k}/>
        <Breakdown title="Kind of check" rows={stats.data?.byWorkflow ?? []} label={(k) => WORKFLOW_LABEL[k] ?? k}/>
        <Breakdown title="Document used" rows={stats.data?.byDocument ?? []} label={docLabel}/>
        <Breakdown title="Document country" rows={stats.data?.byCountry ?? []} label={(k) => k}/>
      </div>

      <div style={{ ...CARD, padding: 18 }}>
        <div className="flex items-center gap-2" style={{ color: TEXT, fontWeight: 700, fontSize: 15.5, marginBottom: 12 }}><Users size={16} color={ACCENT}/> Contact invitations</div>
        <div className="grid gap-3" data-i18n="invitations" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))" }}>
          {([
            ["Sent", ct?.sent, TEXT], ["Accepted", ct?.accepted, POS], ["Declined", ct?.declined, NEG],
            ["ID verified", ct?.verified, POS], ["Cancelled (7 days)", ct?.expired, WARN], ["Waiting for ID now", ct?.waitingForId, ACCENT],
          ] as const).map(([label, n, color]) => (
            <div key={label}>
              <div style={{ color: MUTED, fontSize: 13 }}>{label}</div>
              <div style={{ color, fontSize: 22, fontWeight: 700 }}>{n ?? "…"}</div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--foreground)", marginBottom: 10 }}>All checks</h2>
        <IdentityChecks showClearAll={false} refreshKey={listKey}/>
      </div>
      {clearAllOpen && <ClearAllChecksDialog onClose={() => setClearAllOpen(false)} onDone={() => { setListKey((k) => k + 1); stats.refetch(); }}/>}
    </div>
  );
}
