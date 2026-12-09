// Master Admin → Compliance & Consents → 60-day cleanup.
//
// The Privacy Policy's promise (§6): a vault whose plan isn't renewed is
// permanently deleted after a 60-day grace period. This lists every account
// on that clock with the date it would be deleted, and holds the on/off
// switch (super admins only). Off by default: the clock still runs, but no
// email is sent and nothing is deleted. Server: lib/lapsedCleanup.ts and
// GET/PUT /admin/compliance/retention/cleanup.
import React, { useState } from "react";
import { toast } from "sonner";
import { Clock, RefreshCw, ShieldAlert } from "lucide-react";
import { adminApi } from "../../services/adminApi";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { useAdminMe } from "../../hooks/useAdminMe";

interface LapseRow {
  user_id: string;
  reason: "cancelled" | "starter_ended";
  lapsed_at: string;
  delete_after: string;
  warned_30_at: string | null;
  warned_7_at: string | null;
  warned_1_at: string | null;
  last_error: string | null;
  member_name: string | null;
  member_email: string | null;
  plan: string | null;
}

interface CleanupResponse {
  autoDelete: boolean;
  changedAt: string | null;
  changedBy: string | null;
  emailConfigured: boolean;
  maxDeletionsPerRun: number;
  rows: LapseRow[];
  purges: { id: number; reason: string; lapsed_at: string | null; deleted_at: string }[];
  purgeTotal: number;
}

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const MUTED = "#8A9AB8";
const TEXT = "#E8EDF5";
const REASON: Record<string, string> = { cancelled: "Paid plan ended", starter_ended: "Starter ended, no plan bought" };

function day(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function Tick({ on, label }: { on: string | null; label: string }) {
  return (
    <span title={on ? `Sent ${day(on)}` : "Not sent yet"} className="inline-flex items-center px-1.5 py-0.5 rounded-md"
      style={{ ...MONO, fontSize: 11.5, fontWeight: 700, background: on ? "rgba(111,174,139,0.16)" : "rgba(255,255,255,0.05)", color: on ? "#6FAE8B" : MUTED }}>
      {label}
    </span>
  );
}

export function AccountCleanup() {
  const { isSuper } = useAdminMe();
  const [saving, setSaving] = useState(false);
  const { data, loading, error, refetch } = useAdminFetch(
    () => adminApi.get<CleanupResponse>("/compliance/retention/cleanup"), [],
  );
  const btn: React.CSSProperties = { background: "rgba(255,255,255,0.06)", color: TEXT, border: "1px solid rgba(91,110,225,0.18)" };
  const on = data?.autoDelete === true;

  async function toggle() {
    if (!data) return;
    const next = !on;
    const msg = next
      ? `Turn ON automatic deletion?\n\n${data.rows.length} account(s) are on the 60-day clock. Each gets warning emails 30, 7 and 1 day before deletion, and is then PERMANENTLY deleted (files, records and login). This cannot be undone.`
      : "Turn OFF automatic deletion? The clock keeps running, but no more warnings are sent and nothing is deleted.";
    if (!window.confirm(msg)) return;
    setSaving(true);
    try {
      await adminApi.put("/compliance/retention/cleanup", { autoDelete: next });
      toast.success(next ? "Automatic deletion is on" : "Automatic deletion is off");
      refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 mt-8">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div style={{ minWidth: 0 }}>
          <div style={{ color: "#AEB9F5", fontSize: 12.5, fontWeight: 700, letterSpacing: "0.1em", ...MONO }}>COMPLIANCE · DATA RETENTION</div>
          <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "#EFF2F9", marginTop: 4 }}>60-day cleanup</h3>
          <p style={{ color: MUTED, fontSize: 14.5, marginTop: 4, maxWidth: 760 }}>
            When a paid plan ends (or a 14-day Starter ends with no plan bought), the account is permanently deleted 60 days later, as the
            Privacy Policy says. Members get warning emails 30, 7 and 1 day before. Never included: accounts that never paid, deceased members,
            admins, partners, White Glove clients, paused accounts, and anyone who is a linked legacy contact for another member.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={refetch} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm" style={btn}>
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Refresh
          </button>
          {isSuper && data && (
            <button onClick={() => void toggle()} disabled={saving} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
              style={on
                ? { background: "rgba(252,129,129,0.1)", color: "#FC8181", border: "1px solid rgba(252,129,129,0.25)", opacity: saving ? 0.6 : 1 }
                : { background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", opacity: saving ? 0.6 : 1 }}>
              <ShieldAlert size={14} /> {saving ? "Saving…" : on ? "Turn off automatic deletion" : "Turn on automatic deletion"}
            </button>
          )}
        </div>
      </div>

      {data && (
        <div className="px-4 py-3 rounded-2xl" style={{
          background: on ? "rgba(252,129,129,0.07)" : "rgba(91,110,225,0.08)",
          border: `1px solid ${on ? "rgba(252,129,129,0.22)" : "rgba(91,110,225,0.2)"}`, color: TEXT, fontSize: 14.5,
        }}>
          {on
            ? <><b>On.</b> Warnings are sent and accounts are deleted once all three warnings have gone out (at most {data.maxDeletionsPerRun} a day).</>
            : <><b>Off (dry run).</b> The clock is running, but no emails are sent and nothing is deleted. The dates below show what would happen.
              Turning it on late is safe: every member still gets the full 30-day notice first.</>}
          {data.changedAt && <span style={{ color: MUTED }}> Last changed {day(data.changedAt)}{data.changedBy ? ` by ${data.changedBy}` : ""}.</span>}
          {!data.emailConfigured && <div style={{ color: "#F6AD55", marginTop: 4 }}>Email isn't configured, so no warnings can be sent and nothing will be deleted.</div>}
        </div>
      )}

      <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(91,110,225,0.14)" }}>
        <div className="px-5 py-3 border-b flex items-center justify-between flex-wrap gap-2" style={{ background: "rgba(10,10,15,0.9)", borderColor: "rgba(91,110,225,0.1)" }}>
          <div className="flex items-center gap-2" style={{ color: TEXT, fontSize: 16, fontWeight: 600 }}><Clock size={15} /> On the clock</div>
          <span style={{ color: MUTED, fontSize: 13.5, ...MONO }}>{data?.rows.length ?? 0} accounts · {data?.purgeTotal ?? 0} deleted so far</span>
        </div>
        {loading && !data && <div className="px-5 py-8 text-center" style={{ color: MUTED }}>Loading…</div>}
        {error && <div className="px-5 py-8 text-center" style={{ color: "#FC8181" }}>{error}</div>}
        {data && data.rows.length === 0 && <div className="px-5 py-8 text-center" style={{ color: MUTED, fontSize: 15 }}>No lapsed accounts right now.</div>}
        {data?.rows.map((r, i) => {
          const left = daysUntil(r.delete_after);
          return (
            <div key={r.user_id} className="px-4 sm:px-5 py-3 border-b flex items-center gap-3 flex-wrap"
              style={{ borderColor: "rgba(91,110,225,0.06)", background: i % 2 ? "rgba(255,255,255,0.025)" : "transparent" }}>
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                <div style={{ color: TEXT, fontSize: 15.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.member_name || r.member_email || "—"}</div>
                <div style={{ color: MUTED, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.member_email ?? "—"}</div>
              </div>
              <div style={{ flex: "1 1 180px", color: MUTED, fontSize: 13.5 }}>
                <div style={{ color: TEXT }}>{REASON[r.reason] ?? r.reason}</div>
                <div>Locked since {day(r.lapsed_at)}</div>
              </div>
              <div style={{ flex: "1 1 170px", fontSize: 13.5 }}>
                <div style={{ color: left <= 7 ? "#FC8181" : TEXT, fontWeight: 600 }}>{on ? "Deletes" : "Would delete"} {day(r.delete_after)}</div>
                <div style={{ color: MUTED }}>{left > 0 ? `in ${left} day${left === 1 ? "" : "s"}` : "after the last warning"}</div>
              </div>
              <div className="flex items-center gap-1" style={{ flex: "0 0 auto" }}>
                <Tick on={r.warned_30_at} label="30d" /><Tick on={r.warned_7_at} label="7d" /><Tick on={r.warned_1_at} label="1d" />
              </div>
              {r.last_error && <div style={{ flexBasis: "100%", color: "#F6AD55", fontSize: 13 }}>Stopped: {r.last_error}</div>}
            </div>
          );
        })}
      </div>

      {data && data.purges.length > 0 && (
        <div className="rounded-2xl px-5 py-3" style={{ border: "1px solid rgba(91,110,225,0.14)", color: MUTED, fontSize: 13.5 }}>
          <div style={{ color: TEXT, fontWeight: 600, marginBottom: 6 }}>Recent automatic deletions</div>
          {data.purges.map((p) => (
            <div key={p.id} style={MONO}>{day(p.deleted_at)} · {REASON[p.reason] ?? p.reason} · locked since {day(p.lapsed_at)}</div>
          ))}
        </div>
      )}
    </div>
  );
}
