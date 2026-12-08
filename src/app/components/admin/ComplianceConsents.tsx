// Master Admin → Compliance & Consents.
//
// Every consent members have given, with the time, IP address, browser and
// the exact words shown — the onboarding clickwrap, the Vital Clone
// data-sharing consent, billing terms ticked before checkout and signed White
// Glove waivers. A super admin can delete one record or clear a log; every
// delete is written to the audit log (routes/adminCompliance.ts). Modelled on
// Vital Clone's Admin › Compliance & Consents page.
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Download, FileSignature, RefreshCw, Search, Trash2 } from "lucide-react";
import { adminApi, fetchAllAdminPages } from "../../services/adminApi";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { downloadCSV } from "../../utils/exportCsv";
import { useAdminMe } from "../../hooks/useAdminMe";
import { useConfirmDelete } from "../ConfirmDelete";

type LogId = "onboarding" | "vital_clone" | "plaid" | "billing" | "waivers";
type Row = Record<string, any> & { id: string; member_name: string | null; member_email: string | null };

interface LogResponse {
  log: LogId;
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<LogId, number>;
  currentVersion: string | null;
  checkboxTitles?: Record<string, string>;
}

const LOGS: { id: LogId; label: string; blurb: string }[] = [
  { id: "onboarding", label: "Onboarding clickwrap", blurb: "The five boxes every member ticks before their vault opens." },
  { id: "vital_clone", label: "Vital Clone", blurb: "Agreeing to share name and email with Vital Clone before the one-click sign-in." },
  { id: "plaid", label: "Bank connections (Plaid)", blurb: "Agreeing to connect a bank through Plaid and show the saved accounts to legacy contacts." },
  { id: "billing", label: "Billing terms", blurb: "Auto-renewal and card-on-file terms ticked before each Stripe Checkout." },
  { id: "waivers", label: "White Glove waivers", blurb: "Authorization waivers clients signed for a White Glove specialist." },
];

/* What else happens when a record of this log is deleted. */
const DELETE_EFFECT: Record<LogId, string> = {
  onboarding: "The member will be asked to tick the five onboarding boxes again on their next visit.",
  vital_clone: "The member will be asked for Vital Clone consent again the next time they open Vital Clone.",
  plaid: "The member will be asked to agree again before connecting another bank. Connected banks stay connected.",
  billing: "A White Glove card saved under these terms stays saved, but is no longer linked to them.",
  waivers: "The signed waiver is removed from White Glove › Waivers too.",
};

const CLEAR_CHOICES = [
  { value: "all", label: "Clear this log", days: null as number | null },
  { value: "30", label: "Clear older than 30 days", days: 30 },
  { value: "90", label: "Clear older than 90 days", days: 90 },
];

const PAGE = 100;
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const MUTED = "#8A9AB8";
const TEXT = "#E8EDF5";

function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function money(cents: number | null | undefined, currency: string | null | undefined): string {
  if (cents == null) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency: (currency || "usd").toUpperCase() }).format(cents / 100);
}

const PURPOSE: Record<string, string> = {
  plan: "Plan",
  dr_addon: "Disaster Recovery add-on",
  wg_card_on_file: "White Glove card on file",
};

function billingItem(r: Row): string {
  const base = PURPOSE[r.purpose] ?? r.purpose ?? "—";
  const what = r.plan_id || r.product_slug;
  return what && r.purpose === "plan" ? `${base} · ${what}` : base;
}

function versionOf(log: LogId, r: Row): string | null {
  if (log === "billing") return r.consent_version ?? null;
  if (log === "waivers") return null;
  return r.version ?? null;
}

function timeOf(log: LogId, r: Row): string | null {
  return log === "billing" ? r.created_at : log === "waivers" ? r.signed_at : r.accepted_at;
}

function ipOf(log: LogId, r: Row): string | null {
  return log === "billing" ? r.ip : log === "waivers" ? r.signer_ip : r.ip_address;
}

/** The flat columns a CSV of one log carries. */
function csvRow(log: LogId, r: Row, titles?: Record<string, string>): Record<string, unknown> {
  const who = { member: r.member_name ?? "", email: r.member_email ?? "" };
  if (log === "onboarding") {
    return {
      ...who, version: r.version, accepted_at: r.accepted_at, ip: r.ip_address, browser: r.user_agent,
      boxes_ticked: (r.accepted_items ?? []).map((id: string) => titles?.[id] ?? id).join(" | "),
      agreement_text: r.agreement_text, record_id: r.id, user_id: r.user_id,
    };
  }
  if (log === "vital_clone" || log === "plaid") {
    return { ...who, version: r.version, accepted_at: r.accepted_at, ip: r.ip_address, browser: r.user_agent, agreement_text: r.agreement_text, record_id: r.id, user_id: r.user_id };
  }
  if (log === "billing") {
    return {
      ...who, item: billingItem(r), interval: r.interval ?? "", price: money(r.amount_cents, r.currency),
      version: r.consent_version, agreed_at: r.created_at, paid_at: r.completed_at ?? "", mode: r.livemode ? "live" : "test",
      ip: r.ip ?? "", browser: r.user_agent ?? "", stripe_session: r.checkout_session_id, consent_text: r.consent_text,
      record_id: r.id, user_id: r.user_id,
    };
  }
  return {
    client: r.member_name ?? "", email: r.member_email ?? "", specialist: r.specialist_name ?? "", signed_as: r.signed_name ?? "",
    signed_at: r.signed_at, ip: r.signer_ip ?? "", scope: (r.authorized_scope ?? []).join(" | "), sent_at: r.sent_at,
    waiver_id: r.id, user_id: r.client_user_id,
  };
}

function Pill({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "warn" | "ok" | "info" }) {
  const c = { muted: ["rgba(255,255,255,0.06)", MUTED], warn: ["rgba(246,173,85,0.12)", "#F6AD55"], ok: ["rgba(111,174,139,0.14)", "#6FAE8B"], info: ["rgba(91,110,225,0.14)", "#AEB9F5"] }[tone];
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full" style={{ background: c[0], color: c[1], fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{children}</span>;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
      <div style={{ color: TEXT, fontSize: 14, wordBreak: "break-word" }}>{children}</div>
    </div>
  );
}

function FullText({ text }: { text: string | null | undefined }) {
  if (!text) return <span style={{ color: MUTED }}>Not stored</span>;
  return (
    <pre className="rounded-xl p-3 overflow-auto" style={{ maxHeight: 320, whiteSpace: "pre-wrap", background: "rgba(0,0,0,0.3)", border: "1px solid rgba(91,110,225,0.12)", color: "#C9D2E3", fontSize: 13, lineHeight: 1.55, ...MONO }}>
      {text}
    </pre>
  );
}

export function ComplianceConsents() {
  const [log, setLog] = useState<LogId>("onboarding");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Search on the server, a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setQ(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);
  useEffect(() => { setPage(1); setOpen(null); }, [log, q]);

  const query = `q=${encodeURIComponent(q)}`;
  const { data, loading, error, refetch } = useAdminFetch(
    () => adminApi.get<LogResponse>(`/compliance/${log}?${query}&pageSize=${PAGE}&page=${page}`),
    [log, q, page],
  );
  // A response for the tab just left can still be on screen for a moment.
  const current = data && data.log === log ? data : null;
  const rows = current?.rows ?? [];
  const pages = Math.max(1, Math.ceil((current?.total ?? 0) / PAGE));
  const counts = data?.counts;
  const meta = LOGS.find((l) => l.id === log)!;

  async function exportCsv() {
    setExporting(true);
    try {
      const all = await fetchAllAdminPages<Row>(`/compliance/${log}?${query}`, "rows");
      const n = downloadCSV(`fpd-consents-${log}-${new Date().toISOString().slice(0, 10)}.csv`, all.map((r) => csvRow(log, r, current?.checkboxTitles)));
      toast.success(n === 0 ? "No records — downloaded an empty file" : `Exported ${n} records`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export the records");
    } finally {
      setExporting(false);
    }
  }

  const { isSuper: canDelete } = useAdminMe();
  const { requestDelete, confirmDialog } = useConfirmDelete();
  function deleteRecord(r: Row) {
    requestDelete({
      noun: "consent record",
      label: `${meta.label} — ${r.member_name || r.member_email || "deleted account"}, ${when(timeOf(log, r))}`,
      message: `${DELETE_EFFECT[log]} The delete is recorded in the audit log.`,
      onConfirm: async () => {
        try {
          await adminApi.del(`/compliance/${log}/${r.id}`);
          toast.success("Consent record deleted");
          setOpen(null);
          refetch();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not delete this record");
        }
      },
    });
  }
  function clearLog(choice: string) {
    const c = CLEAR_CHOICES.find((x) => x.value === choice);
    if (!c) return;
    const before = c.days ? new Date(Date.now() - c.days * 86_400_000).toISOString() : null;
    requestDelete({
      title: c.days ? `Clear ${meta.label} records older than ${c.days} days?` : `Clear the ${meta.label} log?`,
      label: "",
      confirmLabel: "Clear",
      message: `${c.days ? "Every record from before " + new Date(before!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Every record in this log"} is permanently deleted. Download the CSV first if you need a copy. ${DELETE_EFFECT[log]}`,
      onConfirm: async () => {
        try {
          const { cleared } = await adminApi.del<{ cleared: number }>(`/compliance/${log}${before ? `?before=${encodeURIComponent(before)}` : ""}`);
          toast.success(`${meta.label}: ${cleared} record${cleared === 1 ? "" : "s"} cleared`);
          setOpen(null);
          setPage(1);
          refetch();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not clear this log");
        }
      },
    });
  }

  const btn: React.CSSProperties = { background: "rgba(255,255,255,0.06)", color: TEXT, border: "1px solid rgba(91,110,225,0.18)" };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div style={{ minWidth: 0 }}>
          <div style={{ color: "#AEB9F5", fontSize: 12.5, fontWeight: 700, letterSpacing: "0.1em", ...MONO }}>COMPLIANCE · AUDIT TRAIL</div>
          <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "#EFF2F9", marginTop: 4 }}>Consent Records</h3>
          <p style={{ color: MUTED, fontSize: 14.5, marginTop: 4, maxWidth: 720 }}>
            Every consent members have given, with the time, IP address, browser and the exact words shown.{canDelete ? " A super admin can delete records; each delete is recorded in the audit log." : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={refetch} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm" style={btn}>
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> Refresh
          </button>
          <button onClick={() => void exportCsv()} disabled={exporting} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
            style={{ background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", opacity: exporting ? 0.6 : 1 }}>
            <Download size={14} /> {exporting ? "Exporting…" : "Download CSV"}
          </button>
          {canDelete && (
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
              style={{ background: "rgba(252,129,129,0.08)", color: "#FC8181", border: "1px solid rgba(252,129,129,0.2)",
                cursor: (current?.total ?? 0) === 0 ? "not-allowed" : "pointer", opacity: (current?.total ?? 0) === 0 ? 0.5 : 1 }}>
              <Trash2 size={14} />
              <select value="" disabled={(current?.total ?? 0) === 0} aria-label={`Clear the ${meta.label} log`}
                onChange={(e) => { clearLog(e.target.value); e.currentTarget.value = ""; }}
                style={{ background: "transparent", color: "#FC8181", border: "none", outline: "none", fontSize: 14, fontWeight: 600, cursor: "inherit", appearance: "none" }}>
                <option value="" disabled hidden>Clear…</option>
                {CLEAR_CHOICES.map((c) => <option key={c.value} value={c.value} style={{ color: "#141B2D" }}>{c.label}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Log tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-2xl" style={{ background: "#0F1624", border: "1px solid rgba(91,110,225,0.18)" }}>
        {LOGS.map((l) => (
          <button key={l.id} onClick={() => setLog(l.id)} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm"
            style={{ background: log === l.id ? "rgba(91,110,225,0.22)" : "transparent", color: log === l.id ? "#fff" : MUTED, fontWeight: log === l.id ? 700 : 500, whiteSpace: "nowrap" }}>
            {l.label}{counts ? <span style={{ ...MONO, fontSize: 12, opacity: 0.8 }}>{counts[l.id]}</span> : null}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(91,110,225,0.16)" }}>
        <Search size={15} color={MUTED} />
        <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search member, email, IP…"
          className="flex-1 bg-transparent outline-none" style={{ color: TEXT, fontSize: 15, minWidth: 0 }} />
      </div>

      {/* List */}
      <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(91,110,225,0.14)" }}>
        <div className="px-5 py-3 border-b flex items-center justify-between flex-wrap gap-2" style={{ background: "rgba(10,10,15,0.9)", borderColor: "rgba(91,110,225,0.1)" }}>
          <div style={{ minWidth: 0 }}>
            <div className="flex items-center gap-2" style={{ color: TEXT, fontSize: 16, fontWeight: 600 }}><FileSignature size={15} /> {meta.label}</div>
            <div style={{ color: MUTED, fontSize: 13 }}>
              {meta.blurb}{current?.currentVersion ? <> Current version <span style={MONO}>{current.currentVersion}</span>.</> : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span style={{ color: MUTED, fontSize: 13.5, ...MONO }}>{current?.total ?? 0} records{pages > 1 ? ` · page ${page} of ${pages}` : ""}</span>
            {pages > 1 && <>
              <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-2 py-1 rounded-lg text-xs" style={{ ...btn, opacity: page <= 1 ? 0.4 : 1 }}>‹ Newer</button>
              <button disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))} className="px-2 py-1 rounded-lg text-xs" style={{ ...btn, opacity: page >= pages ? 0.4 : 1 }}>Older ›</button>
            </>}
          </div>
        </div>

        {loading && !current && <div className="px-5 py-8 text-center" style={{ color: MUTED }}>Loading consent records…</div>}
        {error && <div className="px-5 py-8 text-center" style={{ color: "#FC8181" }}>{error}</div>}
        {!error && current && rows.length === 0 && (
          <div className="px-5 py-8 text-center" style={{ color: MUTED, fontSize: 15 }}>{q ? "No records match that search." : "No records yet."}</div>
        )}

        {rows.map((r, i) => {
          const isOpen = open === r.id;
          const version = versionOf(log, r);
          const old = version && current?.currentVersion && version !== current.currentVersion;
          return (
            <div key={r.id} className="border-b" style={{ borderColor: "rgba(91,110,225,0.06)", background: i % 2 ? "rgba(255,255,255,0.025)" : "transparent" }}>
              <div className="flex items-center">
              <button onClick={() => setOpen(isOpen ? null : r.id)} className="flex-1 min-w-0 text-left flex items-center gap-3 px-4 sm:px-5 py-3 flex-wrap">
                {isOpen ? <ChevronDown size={15} color={MUTED} /> : <ChevronRight size={15} color={MUTED} />}
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div style={{ color: TEXT, fontSize: 15.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.member_name || r.member_email || "Deleted account"}
                  </div>
                  <div style={{ color: MUTED, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.member_email ?? "—"}</div>
                </div>
                <div className="flex items-center gap-2 flex-wrap" style={{ flex: "2 1 300px", justifyContent: "flex-end" }}>
                  {log === "billing" && <>
                    <span style={{ color: TEXT, fontSize: 14 }}>{billingItem(r)}</span>
                    <span style={{ color: MUTED, fontSize: 14, ...MONO }}>{money(r.amount_cents, r.currency)}{r.interval ? `/${r.interval === "year" ? "yr" : r.interval === "month" ? "mo" : r.interval}` : ""}</span>
                    {r.completed_at ? <Pill tone="ok">Paid</Pill> : <Pill>Not paid</Pill>}
                    {!r.livemode && <Pill tone="info">Test</Pill>}
                  </>}
                  {log === "waivers" && <>
                    <span style={{ color: TEXT, fontSize: 14 }}>{r.specialist_name ?? "—"}</span>
                    <span style={{ color: MUTED, fontSize: 14 }}>signed as “{r.signed_name ?? "—"}”</span>
                  </>}
                  {version && <span style={{ color: MUTED, fontSize: 13, ...MONO }}>v {version}</span>}
                  {old && <Pill tone="warn">Older version</Pill>}
                  <span style={{ color: TEXT, fontSize: 13.5, ...MONO, whiteSpace: "nowrap" }}>{when(timeOf(log, r))}</span>
                  <span style={{ color: MUTED, fontSize: 13.5, ...MONO, whiteSpace: "nowrap" }}>{ipOf(log, r) || "no IP"}</span>
                </div>
              </button>
              {canDelete && (
                <button onClick={() => deleteRecord(r)} title="Delete this record" aria-label="Delete this consent record"
                  className="flex-shrink-0 flex items-center justify-center" style={{ color: "#FC8181", width: 44, height: 44, marginRight: 8 }}>
                  <Trash2 size={15} />
                </button>
              )}
              </div>

              {isOpen && (
                <div className="px-4 sm:px-12 pb-4 grid gap-4">
                  <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    {log !== "waivers" && <Detail label="Browser"><span style={{ ...MONO, fontSize: 12.5 }}>{r.user_agent || "—"}</span></Detail>}
                    {log === "billing" && <>
                      <Detail label="Kind / cycle">{PURPOSE[r.purpose] ?? r.purpose}{r.interval ? ` · ${r.interval}` : ""} · terms v {r.consent_version}</Detail>
                      <Detail label="Stripe session"><span style={{ ...MONO, fontSize: 12.5 }}>{r.checkout_session_id}</span></Detail>
                      <Detail label="Paid">{when(r.completed_at)}</Detail>
                    </>}
                    {log === "waivers" && <>
                      <Detail label="Sent">{when(r.sent_at)}</Detail>
                      <Detail label="Specialist">{r.specialist_name ?? "—"}</Detail>
                    </>}
                    <Detail label="Record id"><span style={{ ...MONO, fontSize: 12.5 }}>{r.id}</span></Detail>
                  </div>
                  {log === "onboarding" && (
                    <Detail label="Boxes ticked">
                      <ul className="grid gap-1" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                        {(r.accepted_items ?? []).map((id: string) => (
                          <li key={id} style={{ fontSize: 14 }}>☑ {current?.checkboxTitles?.[id] ?? id}</li>
                        ))}
                      </ul>
                    </Detail>
                  )}
                  {log === "waivers" && (
                    <Detail label="Authorized scope">{(r.authorized_scope ?? []).join(", ") || "—"}</Detail>
                  )}
                  {log === "billing" && <Detail label="Terms shown"><FullText text={r.consent_text} /></Detail>}
                  {(log === "onboarding" || log === "vital_clone" || log === "plaid") && <Detail label="Agreement text shown"><FullText text={r.agreement_text} /></Detail>}
                  {log === "waivers" && <div style={{ color: MUTED, fontSize: 13 }}>The signed waiver and signature are under White Glove › Waivers.</div>}
                </div>
              )}
            </div>
          );
        })}

        <div className="px-5 py-3 flex justify-end" style={{ background: "rgba(10,10,15,0.6)" }}>
          <Pill>{current?.total ?? 0} total</Pill>
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
