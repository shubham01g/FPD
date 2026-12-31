/* ─────────────────────────────────────────────────────────────────────
   MASTER ADMIN → SYSTEM HEALTH & INFRASTRUCTURE (client 12-16, fix 2)

   The six sections of the original design, on real data:
     Infrastructure Status  every service, checked by the server every
                            5 minutes: status, latency, 24h / 30d / 90d
                            uptime and 90 daily uptime bars
     Incidents              opened by the monitor (two failed checks in a
                            row) or by hand; timeline of updates; resolve
     Performance            p50 / p95 / p99 latency and error rate over time
     API Monitor            any public https endpoint, checked with the rest
     Maintenance Team       who looks after the platform; email them
     Alert Recipients       who is emailed when an incident opens / changes
   Server: supabase/functions/server/routes/adminSystemHealth.ts and
   lib/systemHealth.ts (the monitor), migration 20261216120001.
   ───────────────────────────────────────────────────────────────────── */
import React, { useMemo, useState } from "react";
import {
  AlertTriangle, Bell, CheckCircle, ChevronDown, ChevronRight, Clock, Database, Globe, Loader2,
  Mail, Pause, Pencil, Play, Plus, RefreshCw, Send, Server, Trash2, Users, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { useAdminFetch } from "../../hooks/useAdminFetch";

const T = {
  card: "#101728", inner: "#0C1322", text: "#E8EDF5", sub: "#8A9AB8", border: "rgba(91,110,225,0.16)",
  primary: "#5B6EE1", accent: "#8FA0F0", green: "#48BB78", amber: "#F6AD55", red: "#FC8181", muted: "#5D6B86",
};
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const DISPLAY: React.CSSProperties = { fontFamily: "var(--font-display)" };
const CARD: React.CSSProperties = { background: T.card, border: `1px solid ${T.border}`, borderRadius: 20, padding: 22 };
const INPUT: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,110,225,0.3)", color: "#fff", fontSize: 14.5, outline: "none", borderRadius: 10, padding: "8px 11px", width: "100%" };
const LABEL: React.CSSProperties = { color: T.sub, fontSize: 12.5, ...MONO, display: "block", marginBottom: 5, letterSpacing: ".04em" };

type SvcStatus = "operational" | "degraded" | "outage" | "unconfigured";
type Severity = "critical" | "major" | "minor";
type IncStatus = "investigating" | "identified" | "monitoring" | "resolved";

interface Service {
  id: string; name: string; description: string; severity: string; kind: "core" | "endpoint";
  latest: { status: SvcStatus; latency_ms: number | null; http_status: number | null; detail: string | null; checked_at: string } | null;
  uptime24h: number | null; uptime30d: number | null; uptime90d: number | null; avgLatency24h: number | null;
  recent: { at: string; status: SvcStatus; ms: number | null }[];
  daily: { date: string; uptime: number | null; checks: number }[];
}
interface Overview {
  services: Service[]; lastRun: string | null; monitorRunning: boolean;
  summary: { operational: number; degraded: number; outage: number; total: number; uptime30d: number | null; p50Latency24h: number | null; openIncidents: number };
  database: { connections: number; active_queries: number; max_connections: number; db_size_bytes: number } | null;
}
interface Incident {
  id: string; title: string; description: string; severity: Severity; status: IncStatus; service_ids: string[]; source: "auto" | "manual";
  updates: { at: string; status: IncStatus; text: string; by: string }[]; started_at: string; resolved_at: string | null;
  notified_at: string | null; notify_result: string | null; created_by: string | null;
}
interface Recipient { id: string; name: string; email: string; role: string | null; notify_on: Severity[]; active: boolean }
interface TeamMember { id: string; name: string; email: string; role: string | null; phone: string | null; on_call: boolean }
interface EndpointCheck { status: SvcStatus; latency_ms: number | null; http_status: number | null; detail: string | null; checked_at: string; source?: string }
interface Endpoint {
  id: string; name: string; url: string; method: string; expected_status: number; warn_ms: number; down_ms: number | null; enabled: boolean;
  last: EndpointCheck | null; uptime24h: number | null; avgLatency24h: number | null; spark: number[];
}

const STATUS_META: Record<SvcStatus | "none", { label: string; color: string }> = {
  operational: { label: "Operational", color: T.green },
  degraded: { label: "Degraded", color: T.amber },
  outage: { label: "Outage", color: T.red },
  unconfigured: { label: "Not set up", color: T.muted },
  none: { label: "No data yet", color: T.muted },
};
const SEV_COLOR: Record<Severity, string> = { critical: T.red, major: T.amber, minor: T.accent };
const INC_META: Record<IncStatus, { label: string; color: string }> = {
  investigating: { label: "Investigating", color: T.red },
  identified: { label: "Identified", color: T.amber },
  monitoring: { label: "Monitoring", color: T.accent },
  resolved: { label: "Resolved", color: T.green },
};

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const pctText = (n: number | null) => (n === null ? "—" : `${n}%`);
const msText = (n: number | null) => (n === null ? "—" : `${n} ms`);
const bytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${Math.round(n / 1e6)} MB`);
const uptimeColor = (u: number | null) => (u === null ? "rgba(255,255,255,0.08)" : u >= 99.5 ? T.green : u >= 95 ? T.amber : T.red);

function Pill({ color, children }: { color: string; children: React.ReactNode }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 99, fontSize: 12.5, fontWeight: 700, color, background: `${color}1C`, border: `1px solid ${color}40`, whiteSpace: "nowrap" }}>{children}</span>;
}
function Btn({ children, onClick, disabled, tone = "neutral", title }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: "neutral" | "primary" | "danger"; title?: string }) {
  const s = tone === "primary" ? { background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", border: "none" }
    : tone === "danger" ? { background: "rgba(252,129,129,0.1)", color: T.red, border: "1px solid rgba(252,129,129,0.3)" }
    : { background: "rgba(255,255,255,0.04)", color: "#C9D3E6", border: "1px solid rgba(255,255,255,0.1)" };
  return <button title={title} disabled={disabled} onClick={onClick} className="inline-flex items-center gap-1.5" style={{ ...s, padding: "7px 13px", borderRadius: 10, fontSize: 13.5, fontWeight: 650, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.55 : 1 }}>{children}</button>;
}
function Stat({ label, value, sub, color = T.text }: { label: string; value: React.ReactNode; sub?: string; color?: string }) {
  return (
    <div style={{ ...CARD, padding: 18 }}>
      <div style={{ color: T.sub, fontSize: 12.5, ...MONO, letterSpacing: ".05em" }}>{label.toUpperCase()}</div>
      <div style={{ ...DISPLAY, fontSize: 28, color, marginTop: 6, fontWeight: 700 }}>{value}</div>
      {sub && <div style={{ color: T.sub, fontSize: 13, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
function Sparkline({ data, color, width = 96, height = 28 }: { data: number[]; color: string; width?: number; height?: number }) {
  if (data.length < 2) return <span style={{ color: T.muted, fontSize: 12, minWidth: width, display: "inline-block", textAlign: "center" }}>—</span>;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * width},${height - (v / max) * (height - 3) - 1.5}`).join(" ");
  return <svg width={width} height={height} aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"/></svg>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div style={{ color: T.sub, fontSize: 14.5, textAlign: "center", padding: "26px 0" }}>{children}</div>;
}
function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, ok?: string, after?: () => void) => {
    setBusy(key);
    try { await fn(); if (ok) toast.success(ok); after?.(); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  };
  return { busy, run };
}

type Tab = "status" | "incidents" | "performance" | "api_monitor" | "maintenance" | "alerts";

export function SystemHealth() {
  const [tab, setTab] = useState<Tab>("status");
  const overview = useAdminFetch(() => adminApi.get<Overview>("/system-health/overview"), [], 60_000);
  const incidents = useAdminFetch(() => adminApi.get<{ incidents: Incident[] }>("/system-health/incidents"), [], 60_000);
  const { busy, run } = useAction();
  const o = overview.data;
  const open = (incidents.data?.incidents ?? []).filter((i) => i.status !== "resolved");
  const problems = o ? o.summary.degraded + o.summary.outage : 0;

  const tabs: { id: Tab; label: string; badge?: string }[] = [
    { id: "status", label: "Infrastructure Status", badge: problems > 0 ? String(problems) : undefined },
    { id: "incidents", label: "Incidents", badge: open.length > 0 ? String(open.length) : undefined },
    { id: "performance", label: "Performance" },
    { id: "api_monitor", label: "API Monitor", badge: "LIVE" },
    { id: "maintenance", label: "Maintenance Team" },
    { id: "alerts", label: "Alert Recipients" },
  ];

  const overall: SvcStatus | "none" = !o ? "none" : o.summary.outage > 0 ? "outage" : o.summary.degraded > 0 ? "degraded" : o.lastRun ? "operational" : "none";

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 style={{ ...DISPLAY, fontSize: 22, color: T.text }}>System Health &amp; Infrastructure</h2>
          <div className="flex items-center gap-2 flex-wrap" style={{ marginTop: 6, color: T.sub, fontSize: 14 }}>
            <Pill color={STATUS_META[overall].color}>
              {overall === "operational" ? <CheckCircle size={12}/> : overall === "none" ? <Clock size={12}/> : <AlertTriangle size={12}/>}
              {overall === "operational" ? "All systems operational" : overall === "outage" ? "Service outage" : overall === "degraded" ? "Degraded performance" : !o && overview.loading ? "Loading…" : "Waiting for the first check"}
            </Pill>
            {o && <span>Last check {ago(o.lastRun ?? null)}</span>}
            {o && !o.monitorRunning && (
              <span style={{ color: T.amber }}>· The 5-minute monitor hasn&apos;t run recently. Checks still run when you press &quot;Run checks now&quot;.</span>
            )}
          </div>
        </div>
        <Btn tone="primary" disabled={busy !== null} onClick={() => void run("run", () => adminApi.post("/system-health/run"), "Checks finished", () => { overview.refetch(); incidents.refetch(); })}>
          {busy === "run" ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>} Run checks now
        </Btn>
      </div>

      <div className="flex gap-2 flex-wrap">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className="inline-flex items-center gap-2"
            style={{ fontSize: 14, fontWeight: 700, padding: "8px 15px", borderRadius: 99, cursor: "pointer",
              background: tab === t.id ? "rgba(91,110,225,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${tab === t.id ? "rgba(91,110,225,0.5)" : "rgba(255,255,255,0.08)"}`, color: tab === t.id ? "#AEB9F5" : T.sub }}>
            {t.label}
            {t.badge && <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 99, background: t.badge === "LIVE" ? "rgba(72,187,120,0.18)" : "rgba(252,129,129,0.18)", color: t.badge === "LIVE" ? T.green : T.red }}>{t.badge}</span>}
          </button>
        ))}
      </div>

      {overview.error && tab === "status" && <div style={{ ...CARD, color: T.red }}>System Health isn&apos;t available: {overview.error}</div>}
      {tab === "status" && <StatusPanel o={o} loading={overview.loading}/>}
      {tab === "incidents" && <IncidentsPanel list={incidents.data?.incidents ?? null} error={incidents.error} services={o?.services ?? []} refetch={incidents.refetch}/>}
      {tab === "performance" && <PerformancePanel/>}
      {tab === "api_monitor" && <ApiMonitorPanel onChanged={overview.refetch}/>}
      {tab === "maintenance" && <MaintenancePanel incidents={open}/>}
      {tab === "alerts" && <AlertRecipientsPanel/>}
    </div>
  );
}

/* ── Infrastructure Status ─────────────────────────────────────────── */
function StatusPanel({ o, loading }: { o: Overview | null; loading: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!o) return loading ? <div style={CARD}><Loader2 size={16} className="animate-spin" style={{ display: "inline", marginRight: 8 }}/>Loading…</div> : null;
  const s = o.summary;
  return (
    <div className="space-y-4">
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }}>
        <Stat label="System uptime" value={pctText(s.uptime30d)} sub="30 days, core services" color={s.uptime30d === null ? T.text : uptimeColor(s.uptime30d)}/>
        <Stat label="Active services" value={`${s.operational + s.degraded}/${s.total}`} sub={s.outage ? `${s.outage} down` : s.degraded ? `${s.degraded} slow` : "All responding"} color={T.accent}/>
        <Stat label="Median response" value={msText(s.p50Latency24h)} sub="p50 · last 24 hours" color={T.accent}/>
        <Stat label="Open incidents" value={s.openIncidents} sub={s.openIncidents ? "Requires attention" : "No active incidents"} color={s.openIncidents ? T.red : T.green}/>
      </div>

      {o.database && (
        <div style={{ ...CARD, padding: 18 }} className="flex items-center gap-6 flex-wrap">
          <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 700 }}><Database size={16} color={T.accent}/> Database</div>
          <span style={{ color: T.sub, fontSize: 14 }}>Connections <strong style={{ color: T.text }}>{o.database.connections}</strong> / {o.database.max_connections}</span>
          <span style={{ color: T.sub, fontSize: 14 }}>Active queries <strong style={{ color: T.text }}>{o.database.active_queries}</strong></span>
          <span style={{ color: T.sub, fontSize: 14 }}>Size <strong style={{ color: T.text }}>{bytes(o.database.db_size_bytes)}</strong></span>
        </div>
      )}

      <div className="space-y-3">
        {o.services.map((svc) => {
          const st = svc.latest?.status ?? "none";
          const meta = STATUS_META[st];
          const isOpen = open === svc.id;
          return (
            <div key={svc.id} style={{ ...CARD, padding: 18 }}>
              <div className="flex items-center gap-3 flex-wrap cursor-pointer" onClick={() => setOpen(isOpen ? null : svc.id)}>
                {isOpen ? <ChevronDown size={15} color={T.sub}/> : <ChevronRight size={15} color={T.sub}/>}
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: meta.color, boxShadow: `0 0 8px ${meta.color}` }}/>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 650, fontSize: 15.5 }}>
                    {svc.kind === "endpoint" ? <Globe size={14} color={T.sub}/> : <Server size={14} color={T.sub}/>}{svc.name}
                  </div>
                  <div style={{ color: T.sub, fontSize: 13.5, wordBreak: "break-all" }}>{svc.description}</div>
                </div>
                <Sparkline data={svc.recent.map((r) => r.ms ?? 0)} color={meta.color}/>
                <div style={{ minWidth: 70, textAlign: "right", color: T.text, ...MONO, fontSize: 13.5 }}>{msText(svc.latest?.latency_ms ?? null)}</div>
                <div style={{ minWidth: 80, textAlign: "right", color: T.sub, fontSize: 13 }}>24h <strong style={{ color: T.text }}>{pctText(svc.uptime24h)}</strong></div>
                <Pill color={meta.color}>{meta.label}</Pill>
              </div>
              <div className="flex items-end" style={{ gap: 2, marginTop: 12, height: 26 }} title="Daily uptime, last 90 days">
                {svc.daily.map((d) => (
                  <div key={d.date} title={`${d.date}: ${d.uptime === null ? "no checks" : `${d.uptime}% up (${d.checks} checks)`}`}
                    style={{ flex: 1, height: "100%", borderRadius: 2, background: uptimeColor(d.uptime), opacity: d.uptime === null ? 1 : 0.85 }}/>
                ))}
              </div>
              <div className="flex justify-between" style={{ color: T.muted, fontSize: 12, marginTop: 4, ...MONO }}><span>90 days ago</span><span>today</span></div>
              {isOpen && (
                <div className="grid gap-3" style={{ marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", fontSize: 13.5, color: T.sub }}>
                  <div>Last check<br/><strong style={{ color: T.text }}>{when(svc.latest?.checked_at ?? null)}</strong></div>
                  <div>Result<br/><strong style={{ color: T.text }}>{svc.latest?.detail ?? "—"}</strong></div>
                  <div>Uptime 30d / 90d<br/><strong style={{ color: T.text }}>{pctText(svc.uptime30d)} / {pctText(svc.uptime90d)}</strong></div>
                  <div>Avg response 24h<br/><strong style={{ color: T.text }}>{msText(svc.avgLatency24h)}</strong></div>
                  {svc.latest?.http_status ? <div>HTTP<br/><strong style={{ color: T.text }}>{svc.latest.http_status}</strong></div> : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ color: T.muted, fontSize: 13 }}>Checked by the server every 5 minutes; 90 days of results are kept. &quot;Not set up&quot; means that service&apos;s key isn&apos;t configured, so it isn&apos;t counted.</div>
    </div>
  );
}

/* ── Incidents ─────────────────────────────────────────────────────── */
function IncidentsPanel({ list, error, services, refetch }: { list: Incident[] | null; error: string | null; services: Service[]; refetch: () => void }) {
  const [filter, setFilter] = useState<"active" | "resolved" | "all">("active");
  const [creating, setCreating] = useState(false);
  const blank = { title: "", description: "", severity: "major" as Severity, serviceIds: [] as string[], notify: true };
  const [form, setForm] = useState(blank);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [upd, setUpd] = useState<{ status: IncStatus; text: string; notify: boolean }>({ status: "identified", text: "", notify: true });
  const { busy, run } = useAction();
  const shown = (list ?? []).filter((i) => filter === "all" || (filter === "active" ? i.status !== "resolved" : i.status === "resolved"));
  const svcName = (id: string) => services.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-2" data-i18n="incidents">
          {(["active", "resolved", "all"] as const).map((f) => (
            <Btn key={f} tone={filter === f ? "primary" : "neutral"} onClick={() => setFilter(f)}>{f === "active" ? "Active" : f === "resolved" ? "Resolved" : "All"}</Btn>
          ))}
        </div>
        <Btn tone="primary" onClick={() => setCreating((v) => !v)}><Plus size={14}/> New incident</Btn>
      </div>

      {creating && (
        <div style={CARD} className="space-y-3">
          <div style={{ color: T.text, fontWeight: 700 }}>Open an incident</div>
          <div><label style={LABEL}>TITLE *</label><input style={INPUT} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Slow document uploads"/></div>
          <div className="flex gap-3 flex-wrap">
            <div style={{ minWidth: 160 }}>
              <label style={LABEL}>SEVERITY</label>
              <select style={INPUT} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as Severity })}>
                <option value="critical">Critical</option><option value="major">Major</option><option value="minor">Minor</option>
              </select>
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <label style={LABEL}>AFFECTED SERVICES</label>
              <div className="flex gap-1.5 flex-wrap">
                {services.map((s) => {
                  const on = form.serviceIds.includes(s.id);
                  return <button key={s.id} onClick={() => setForm({ ...form, serviceIds: on ? form.serviceIds.filter((x) => x !== s.id) : [...form.serviceIds, s.id] })}
                    style={{ fontSize: 12.5, padding: "4px 10px", borderRadius: 99, cursor: "pointer", background: on ? "rgba(91,110,225,0.22)" : "rgba(255,255,255,0.04)", border: `1px solid ${on ? "rgba(91,110,225,0.55)" : "rgba(255,255,255,0.1)"}`, color: on ? "#C9D2F7" : T.sub }}>{s.name}</button>;
                })}
              </div>
            </div>
          </div>
          <div><label style={LABEL}>WHAT&apos;S HAPPENING</label><textarea style={{ ...INPUT, minHeight: 80 }} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/></div>
          <label className="flex items-center gap-2" style={{ color: T.sub, fontSize: 14 }}><input type="checkbox" checked={form.notify} onChange={(e) => setForm({ ...form, notify: e.target.checked })}/> Email the alert recipients</label>
          <div className="flex gap-2">
            <Btn tone="primary" disabled={!form.title.trim() || busy !== null} onClick={() => void run("create", () => adminApi.post("/system-health/incidents", form), "Incident opened", () => { setCreating(false); setForm(blank); refetch(); })}>
              {busy === "create" ? "Opening…" : "Open incident"}
            </Btn>
            <Btn onClick={() => setCreating(false)}>Cancel</Btn>
          </div>
        </div>
      )}

      {error && <div style={{ ...CARD, color: T.red }}>{error}</div>}
      {list === null && !error && <div style={CARD}><Loader2 size={16} className="animate-spin" style={{ display: "inline" }}/></div>}
      {list !== null && shown.length === 0 && <div style={CARD}><Empty>{filter === "active" ? "No active incidents. Everything is running normally." : "No incidents here."}</Empty></div>}

      {shown.map((inc) => {
        const isOpen = expanded === inc.id;
        const meta = INC_META[inc.status];
        return (
          <div key={inc.id} style={{ ...CARD, padding: 18, borderColor: inc.status !== "resolved" ? `${SEV_COLOR[inc.severity]}55` : T.border }}>
            <div className="flex items-center gap-3 flex-wrap cursor-pointer" onClick={() => { setExpanded(isOpen ? null : inc.id); setUpd({ status: inc.status === "investigating" ? "identified" : inc.status, text: "", notify: true }); }}>
              {isOpen ? <ChevronDown size={15} color={T.sub}/> : <ChevronRight size={15} color={T.sub}/>}
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ color: T.text, fontWeight: 650, fontSize: 15.5 }}>{inc.title}</div>
                <div style={{ color: T.sub, fontSize: 13 }}>
                  {inc.source === "auto" ? "Opened by the monitor" : `Opened by ${inc.created_by ?? "an admin"}`} · {when(inc.started_at)}
                  {inc.resolved_at ? ` · resolved ${when(inc.resolved_at)}` : ""}
                  {inc.service_ids.length ? ` · ${inc.service_ids.map(svcName).join(", ")}` : ""}
                </div>
              </div>
              <Pill color={SEV_COLOR[inc.severity]}>{inc.severity.toUpperCase()}</Pill>
              <Pill color={meta.color}>{meta.label}</Pill>
            </div>
            {isOpen && (
              <div className="space-y-3" style={{ marginTop: 14 }}>
                {inc.description && <div style={{ color: "#C9D3E6", fontSize: 14.5, whiteSpace: "pre-wrap" }}>{inc.description}</div>}
                <div style={{ borderLeft: `2px solid ${T.border}`, paddingLeft: 14 }} className="space-y-2">
                  {[...inc.updates].reverse().map((u, i) => (
                    <div key={i}>
                      <div className="flex items-center gap-2" style={{ fontSize: 12.5 }}>
                        <Pill color={INC_META[u.status]?.color ?? T.sub}>{INC_META[u.status]?.label ?? u.status}</Pill>
                        <span style={{ color: T.muted, ...MONO }}>{when(u.at)} · {u.by}</span>
                      </div>
                      <div style={{ color: "#C9D3E6", fontSize: 14, marginTop: 3, whiteSpace: "pre-wrap" }}>{u.text}</div>
                    </div>
                  ))}
                </div>
                {inc.notified_at && <div style={{ color: T.muted, fontSize: 13 }}><Bell size={12} style={{ display: "inline", marginRight: 4 }}/>Recipients last emailed {when(inc.notified_at)}: {inc.notify_result}</div>}
                <div style={{ background: T.inner, borderRadius: 14, padding: 14 }} className="space-y-2">
                  <div style={{ color: T.text, fontWeight: 650, fontSize: 14 }}>Post an update</div>
                  <div className="flex gap-2 flex-wrap">
                    {(Object.keys(INC_META) as IncStatus[]).map((s) => (
                      <button key={s} onClick={() => setUpd({ ...upd, status: s })} style={{ fontSize: 12.5, padding: "4px 11px", borderRadius: 99, cursor: "pointer", background: upd.status === s ? `${INC_META[s].color}22` : "rgba(255,255,255,0.04)", border: `1px solid ${upd.status === s ? INC_META[s].color : "rgba(255,255,255,0.1)"}`, color: upd.status === s ? INC_META[s].color : T.sub }}>{INC_META[s].label}</button>
                    ))}
                  </div>
                  <textarea style={{ ...INPUT, minHeight: 64 }} placeholder="What changed?" value={upd.text} onChange={(e) => setUpd({ ...upd, text: e.target.value })}/>
                  <label className="flex items-center gap-2" style={{ color: T.sub, fontSize: 13.5 }}><input type="checkbox" checked={upd.notify} onChange={(e) => setUpd({ ...upd, notify: e.target.checked })}/> Email the alert recipients</label>
                  <div className="flex gap-2 flex-wrap">
                    <Btn tone="primary" disabled={!upd.text.trim() || busy !== null} onClick={() => void run("upd", () => adminApi.post(`/system-health/incidents/${inc.id}/updates`, upd), "Update posted", () => { setUpd({ ...upd, text: "" }); refetch(); })}>{busy === "upd" ? "Posting…" : "Post update"}</Btn>
                    <Btn disabled={busy !== null} onClick={() => void run("notify", () => adminApi.post<{ note: string }>(`/system-health/incidents/${inc.id}/notify`).then((r) => { toast.info(`Alert recipients: ${r.note}`); }), undefined, refetch)}><Mail size={13}/> Email recipients now</Btn>
                    <Btn tone="danger" disabled={busy !== null} onClick={() => { if (window.confirm(`Delete the incident "${inc.title}" and its timeline?`)) void run("del", () => adminApi.del(`/system-health/incidents/${inc.id}`), "Incident deleted", refetch); }}><Trash2 size={13}/> Delete</Btn>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── Performance ───────────────────────────────────────────────────── */
interface Perf {
  hours: number;
  series: { at: string; p50: number | null; p95: number | null; p99: number | null; checks: number; errors: number }[];
  perService: { id: string; name: string; checks: number; p50: number | null; p95: number | null; p99: number | null; errorRate: number }[];
  totals: { checks: number; p50: number | null; p95: number | null; p99: number | null; errorRate: number; slow: number };
}
function PerformancePanel() {
  const [hours, setHours] = useState(24);
  const perf = useAdminFetch(() => adminApi.get<Perf>(`/system-health/performance?hours=${hours}`), [hours], 120_000);
  const p = perf.data;
  const W = 760, H = 200;
  const lines = useMemo(() => {
    if (!p || p.series.length < 2) return null;
    const max = Math.max(1, ...p.series.map((s) => s.p99 ?? 0));
    const x = (i: number) => (i / (p.series.length - 1)) * W;
    const y = (v: number | null) => H - ((v ?? 0) / max) * (H - 10) - 5;
    const path = (k: "p50" | "p95" | "p99") => p.series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s[k]).toFixed(1)}`).join(" ");
    return { p50: path("p50"), p95: path("p95"), p99: path("p99"), max };
  }, [p]);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {([[24, "24 hours"], [168, "7 days"], [720, "30 days"]] as const).map(([h, l]) => <Btn key={h} tone={hours === h ? "primary" : "neutral"} onClick={() => setHours(h)}>{l}</Btn>)}
      </div>
      {perf.error && <div style={{ ...CARD, color: T.red }}>{perf.error}</div>}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
        <Stat label="p50 latency" value={msText(p?.totals.p50 ?? null)} color={T.green}/>
        <Stat label="p95 latency" value={msText(p?.totals.p95 ?? null)} color={T.accent}/>
        <Stat label="p99 latency" value={msText(p?.totals.p99 ?? null)} color={T.amber}/>
        <Stat label="Error rate" value={p ? `${p.totals.errorRate}%` : "—"} color={p && p.totals.errorRate > 1 ? T.red : T.green} sub="failed checks"/>
        <Stat label="Checks" value={p ? p.totals.checks.toLocaleString() : "—"} sub={p ? `${p.totals.slow} slow` : undefined}/>
      </div>
      <div style={CARD}>
        <div className="flex items-center justify-between flex-wrap gap-2" style={{ marginBottom: 10 }}>
          <div style={{ color: T.text, fontWeight: 700 }}>Response time</div>
          <div className="flex gap-3" style={{ fontSize: 13, color: T.sub }}>
            {([["p50", T.green], ["p95", T.accent], ["p99", T.amber]] as const).map(([l, c]) => <span key={l}><span style={{ display: "inline-block", width: 10, height: 3, background: c, marginRight: 5, verticalAlign: 3 }}/>{l}</span>)}
          </div>
        </div>
        {!lines || !p ? <Empty>{perf.loading ? "Loading…" : "Not enough checks yet. The chart fills in as the monitor runs."}</Empty> : (
          <>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: 220 }} preserveAspectRatio="none" role="img" aria-label="Response time p50, p95 and p99 over time">
              {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(255,255,255,0.06)"/>)}
              <path d={lines.p99} fill="none" stroke={T.amber} strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
              <path d={lines.p95} fill="none" stroke={T.accent} strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
              <path d={lines.p50} fill="none" stroke={T.green} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
            </svg>
            <div className="flex justify-between" style={{ color: T.muted, fontSize: 12, ...MONO }}>
              <span>{when(p.series[0].at)}</span><span>top of chart {lines.max} ms</span><span>{when(p.series[p.series.length - 1].at)}</span>
            </div>
          </>
        )}
      </div>
      <div style={CARD}>
        <div style={{ color: T.text, fontWeight: 700, marginBottom: 10 }}>By service</div>
        {!p || p.perService.length === 0 ? <Empty>No checks in this period.</Empty> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ color: T.sub, ...MONO, fontSize: 12 }}>{["SERVICE", "CHECKS", "P50", "P95", "P99", "ERRORS"].map((h) => <th key={h} style={{ textAlign: h === "SERVICE" ? "left" : "right", padding: "6px 8px" }}>{h}</th>)}</tr></thead>
              <tbody>
                {p.perService.map((s) => (
                  <tr key={s.id} style={{ borderTop: "1px solid rgba(255,255,255,0.05)", color: "#C9D3E6" }}>
                    <td style={{ padding: "8px" }}>{s.name}</td>
                    <td style={{ padding: "8px", textAlign: "right", ...MONO }}>{s.checks}</td>
                    <td style={{ padding: "8px", textAlign: "right", ...MONO }}>{msText(s.p50)}</td>
                    <td style={{ padding: "8px", textAlign: "right", ...MONO }}>{msText(s.p95)}</td>
                    <td style={{ padding: "8px", textAlign: "right", ...MONO }}>{msText(s.p99)}</td>
                    <td style={{ padding: "8px", textAlign: "right", ...MONO, color: s.errorRate > 1 ? T.red : T.green }}>{s.errorRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── API Monitor ───────────────────────────────────────────────────── */
function ApiMonitorPanel({ onChanged }: { onChanged: () => void }) {
  const eps = useAdminFetch(() => adminApi.get<{ endpoints: Endpoint[] }>("/system-health/endpoints"), [], 60_000);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const blank = { name: "", url: "https://", method: "GET", expectedStatus: "200", warnMs: "1500", downMs: "" };
  const [form, setForm] = useState(blank);
  const [history, setHistory] = useState<{ id: string; rows: EndpointCheck[] } | null>(null);
  // Thresholds of one endpoint, being changed in place.
  const [editing, setEditing] = useState<{ id: string; expectedStatus: string; warnMs: string; downMs: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "up" | "slow" | "down" | "paused">("all");
  const list = eps.data?.endpoints ?? [];
  const stateOf = (e: Endpoint) => !e.enabled ? "paused" : e.last?.status === "operational" ? "up" : e.last?.status === "degraded" ? "slow" : e.last?.status === "outage" ? "down" : "none";
  const shown = filter === "all" ? list : list.filter((e) => stateOf(e) === filter);
  const enabled = list.filter((e) => e.enabled);
  const upN = enabled.filter((e) => e.last?.status === "operational").length;
  const slowN = enabled.filter((e) => e.last?.status === "degraded").length;
  const downN = enabled.filter((e) => e.last?.status === "outage").length;
  const lat = enabled.map((e) => e.avgLatency24h).filter((n): n is number => n !== null);
  const ups = enabled.map((e) => e.uptime24h).filter((n): n is number => n !== null);
  const refresh = () => { eps.refetch(); onChanged(); };
  const showHistory = async (id: string) => {
    if (history?.id === id) { setHistory(null); return; }
    try { const r = await adminApi.get<{ checks: EndpointCheck[] }>(`/system-health/endpoints/${id}/history`); setHistory({ id, rows: r.checks }); }
    catch (err) { toast.error((err as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
        <Stat label="Endpoints up" value={upN} sub="Healthy" color={T.green}/>
        <Stat label="Slow" value={slowN} sub="Above the slow threshold" color={T.amber}/>
        <Stat label="Down" value={downN} sub="Failed checks" color={downN ? T.red : T.muted}/>
        <Stat label="Avg latency" value={lat.length ? `${Math.round(lat.reduce((a, b) => a + b, 0) / lat.length)} ms` : "—"} sub="24 hours" color={T.accent}/>
        <Stat label="24h uptime" value={ups.length ? `${Math.round((ups.reduce((a, b) => a + b, 0) / ups.length) * 100) / 100}%` : "—"} sub="All endpoints" color={T.green}/>
      </div>

      <div className="flex justify-end"><Btn tone="primary" onClick={() => setAdding((v) => !v)}><Plus size={14}/> Add endpoint</Btn></div>
      {adding && (
        <div style={CARD} className="space-y-3">
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
            <div><label style={LABEL}>NAME *</label><input style={INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Pricing page"/></div>
            <div style={{ gridColumn: "span 2" }}><label style={LABEL}>URL * (https)</label><input style={INPUT} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })}/></div>
            <div><label style={LABEL}>METHOD</label><select style={INPUT} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}><option>GET</option><option>HEAD</option><option>POST</option></select></div>
            <div><label style={LABEL}>EXPECTED STATUS</label><input style={INPUT} inputMode="numeric" value={form.expectedStatus} onChange={(e) => setForm({ ...form, expectedStatus: e.target.value })}/></div>
            <div><label style={LABEL}>SLOW ABOVE (ms)</label><input style={INPUT} inputMode="numeric" value={form.warnMs} onChange={(e) => setForm({ ...form, warnMs: e.target.value })}/></div>
            <div><label style={LABEL}>DOWN ABOVE (ms, optional)</label><input style={INPUT} inputMode="numeric" value={form.downMs} placeholder="e.g. 5000" onChange={(e) => setForm({ ...form, downMs: e.target.value })}/></div>
          </div>
          <div className="flex gap-2">
            <Btn tone="primary" disabled={!form.name.trim() || busy !== null} onClick={() => void run("add", () => adminApi.post("/system-health/endpoints", { ...form, expectedStatus: Number(form.expectedStatus), warnMs: Number(form.warnMs), downMs: form.downMs.trim() === "" ? null : Number(form.downMs) }), "Endpoint added", () => { setAdding(false); setForm(blank); refresh(); })}>{busy === "add" ? "Adding…" : "Add endpoint"}</Btn>
            <Btn onClick={() => setAdding(false)}>Cancel</Btn>
          </div>
        </div>
      )}

      {eps.error && <div style={{ ...CARD, color: T.red }}>{eps.error}</div>}
      <div className="flex items-center gap-2 flex-wrap">
        <span style={{ color: T.sub, fontSize: 13.5 }}>Filter:</span>
        {(["all", "up", "slow", "down", "paused"] as const).map((f) => (
          <Btn key={f} tone={filter === f ? "primary" : "neutral"} onClick={() => setFilter(f)}>
            {f === "all" ? `All (${list.length})` : `${f[0].toUpperCase()}${f.slice(1)} (${list.filter((e) => stateOf(e) === f).length})`}
          </Btn>
        ))}
        <span style={{ marginLeft: "auto", color: T.muted, fontSize: 12.5, ...MONO }}>Checked by the server every 5 minutes</span>
      </div>
      <div style={CARD}>
        {list.length === 0 ? <Empty>{eps.loading ? "Loading…" : "No endpoints yet. Add any public https address to check it every 5 minutes."}</Empty>
          : shown.length === 0 ? <Empty>No endpoints match this filter.</Empty> : (
          <div className="space-y-2">
            {shown.map((e) => {
              const st = e.last?.status ?? "none";
              const meta = e.enabled ? STATUS_META[st] : { label: "Paused", color: T.muted };
              return (
                <div key={e.id} style={{ background: T.inner, borderRadius: 14, padding: 14 }}>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: meta.color }}/>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ color: T.text, fontWeight: 650 }}>{e.name}</div>
                      <div style={{ color: T.sub, fontSize: 12.5, ...MONO, wordBreak: "break-all" }}>{e.method} {e.url}</div>
                    </div>
                    <Sparkline data={e.spark} color={meta.color}/>
                    <span style={{ ...MONO, fontSize: 13, color: T.text, minWidth: 60, textAlign: "right" }}>{msText(e.last?.latency_ms ?? null)}</span>
                    <span style={{ ...MONO, fontSize: 13, color: e.last?.http_status === e.expected_status ? T.green : e.last ? T.red : T.muted, minWidth: 34 }}>{e.last?.http_status ?? "—"}</span>
                    <span style={{ fontSize: 13, color: T.sub, minWidth: 72 }}>24h {pctText(e.uptime24h)}</span>
                    <Pill color={meta.color}>{meta.label}</Pill>
                  </div>
                  <div className="flex gap-2 flex-wrap" style={{ marginTop: 10 }}>
                    <Btn disabled={busy !== null} onClick={() => void run(`chk-${e.id}`, () => adminApi.post(`/system-health/endpoints/${e.id}/check`), "Checked", refresh)}>{busy === `chk-${e.id}` ? <Loader2 size={13} className="animate-spin"/> : <Zap size={13}/>} Check now</Btn>
                    <Btn disabled={busy !== null} onClick={() => void run(`tog-${e.id}`, () => adminApi.patch(`/system-health/endpoints/${e.id}`, { enabled: !e.enabled }), e.enabled ? "Paused" : "Resumed", refresh)}>{e.enabled ? <><Pause size={13}/> Pause</> : <><Play size={13}/> Resume</>}</Btn>
                    <Btn disabled={busy !== null} onClick={() => void showHistory(e.id)}><Clock size={13}/> {history?.id === e.id ? "Hide history" : "History"}</Btn>
                    <Btn disabled={busy !== null} onClick={() => setEditing(editing?.id === e.id ? null : { id: e.id, expectedStatus: String(e.expected_status), warnMs: String(e.warn_ms), downMs: e.down_ms ? String(e.down_ms) : "" })}><Pencil size={13}/> Thresholds</Btn>
                    <Btn tone="danger" disabled={busy !== null} onClick={() => { if (window.confirm(`Stop monitoring ${e.name} and delete its history?`)) void run(`del-${e.id}`, () => adminApi.del(`/system-health/endpoints/${e.id}`), "Endpoint removed", refresh); }}><Trash2 size={13}/> Remove</Btn>
                  </div>
                  {e.last?.detail && <div style={{ color: T.muted, fontSize: 12.5, marginTop: 6 }}>Last: {e.last.detail} · {ago(e.last.checked_at)} · expects {e.expected_status}, slow above {e.warn_ms} ms{e.down_ms ? `, down above ${e.down_ms} ms` : ""}</div>}
                  {editing?.id === e.id && (
                    <div className="grid gap-3 items-end" style={{ marginTop: 10, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
                      <div><label style={LABEL}>EXPECTED STATUS</label><input style={INPUT} inputMode="numeric" value={editing.expectedStatus} onChange={(ev) => setEditing({ ...editing, expectedStatus: ev.target.value })}/></div>
                      <div><label style={LABEL}>SLOW ABOVE (ms)</label><input style={INPUT} inputMode="numeric" value={editing.warnMs} onChange={(ev) => setEditing({ ...editing, warnMs: ev.target.value })}/></div>
                      <div><label style={LABEL}>DOWN ABOVE (ms, optional)</label><input style={INPUT} inputMode="numeric" value={editing.downMs} onChange={(ev) => setEditing({ ...editing, downMs: ev.target.value })}/></div>
                      <div className="flex gap-2">
                        <Btn tone="primary" disabled={busy !== null} onClick={() => void run(`thr-${e.id}`, () => adminApi.patch(`/system-health/endpoints/${e.id}`, { expectedStatus: Number(editing.expectedStatus), warnMs: Number(editing.warnMs), downMs: editing.downMs.trim() === "" ? null : Number(editing.downMs) }), "Thresholds saved", () => { setEditing(null); refresh(); })}>Save</Btn>
                        <Btn onClick={() => setEditing(null)}>Cancel</Btn>
                      </div>
                    </div>
                  )}
                  {history?.id === e.id && (
                    <div style={{ marginTop: 10, maxHeight: 260, overflowY: "auto" }}>
                      {history.rows.length === 0 ? <Empty>No checks yet.</Empty> : history.rows.map((h, i) => (
                        <div key={i} className="flex gap-3" style={{ fontSize: 12.5, ...MONO, color: T.sub, padding: "3px 0", borderTop: i ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
                          <span style={{ minWidth: 130 }}>{when(h.checked_at)}</span>
                          <span style={{ color: STATUS_META[h.status]?.color ?? T.sub, minWidth: 90 }}>{STATUS_META[h.status]?.label ?? h.status}</span>
                          <span style={{ minWidth: 60 }}>{msText(h.latency_ms)}</span>
                          <span style={{ minWidth: 40 }}>{h.http_status ?? "—"}</span>
                          <span>{h.source}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="flex items-center gap-4 flex-wrap" style={{ ...CARD, padding: "12px 18px", fontSize: 13 }}>
        <span style={{ color: T.sub }}>Status key:</span>
        {([["Up", T.green, "answered as expected, within the slow threshold"], ["Slow", T.amber, "answered, but above the slow threshold"],
          ["Down", T.red, "wrong status, no answer in 8 s, or above the down threshold"], ["Paused", T.muted, "not being checked"]] as const).map(([l, c, d]) => (
          <span key={l} className="inline-flex items-center gap-1.5" style={{ color: T.sub }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: c }}/><strong style={{ color: c }}>{l}</strong> {d}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── Maintenance Team ──────────────────────────────────────────────── */
function MaintenancePanel({ incidents }: { incidents: Incident[] }) {
  const team = useAdminFetch(() => adminApi.get<{ team: TeamMember[] }>("/system-health/team"), []);
  const { busy, run } = useAction();
  const blank = { name: "", email: "", role: "", phone: "", onCall: false };
  const [form, setForm] = useState(blank);
  const [picked, setPicked] = useState<string[]>([]);
  const [mail, setMail] = useState({ subject: "", message: "" });
  const list = team.data?.team ?? [];
  const prefill = () => {
    const i = incidents[0];
    if (!i) { setMail({ subject: "Scheduled maintenance", message: "Hi team,\n\nWe have planned maintenance on Final Pass Down. Details:\n\n• When:\n• What:\n• Expected impact:\n\nThanks." }); return; }
    setMail({ subject: `Incident: ${i.title}`, message: `Hi team,\n\nThere is an open ${i.severity} incident: "${i.title}" (status: ${INC_META[i.status].label}, since ${when(i.started_at)}).\n\n${i.updates.slice(-1)[0]?.text ?? i.description}\n\nPlease take a look and post updates in System Health → Incidents.` });
  };
  return (
    <div className="space-y-4">
      <div style={CARD}>
        <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 700, marginBottom: 12 }}><Users size={16} color={T.accent}/> Maintenance team</div>
        {team.error && <div style={{ color: T.red }}>{team.error}</div>}
        {list.length === 0 ? <Empty>{team.loading ? "Loading…" : "No one added yet. Add the people who look after the platform."}</Empty> : (
          <div className="space-y-2">
            {list.map((m) => (
              <div key={m.id} className="flex items-center gap-3 flex-wrap" style={{ background: T.inner, borderRadius: 12, padding: "10px 12px" }}>
                <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} aria-label={`Email ${m.name}`}/>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 650 }}>{m.name} {m.on_call && <Pill color={T.green}>ON CALL</Pill>}</div>
                  <div style={{ color: T.sub, fontSize: 13 }}>{[m.role, m.email, m.phone].filter(Boolean).join(" · ")}</div>
                </div>
                <Btn disabled={busy !== null} onClick={() => void run(`oc-${m.id}`, () => adminApi.patch(`/system-health/team/${m.id}`, { onCall: !m.on_call }), undefined, team.refetch)}>{m.on_call ? "Off call" : "Set on call"}</Btn>
                <Btn tone="danger" disabled={busy !== null} title={`Remove ${m.name}`} onClick={() => { if (window.confirm(`Remove ${m.name} from the team?`)) void run(`rm-${m.id}`, () => adminApi.del(`/system-health/team/${m.id}`), "Removed", team.refetch); }}><Trash2 size={13}/></Btn>
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-3" style={{ marginTop: 14, gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
          <div><label style={LABEL}>FULL NAME *</label><input style={INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Alex Rivera"/></div>
          <div><label style={LABEL}>EMAIL *</label><input style={INPUT} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="alex@example.com"/></div>
          <div><label style={LABEL}>ROLE</label><input style={INPUT} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="e.g. Backend engineer"/></div>
          <div><label style={LABEL}>PHONE</label><input style={INPUT} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}/></div>
        </div>
        <div className="flex items-center gap-3" style={{ marginTop: 10 }}>
          <label className="flex items-center gap-2" style={{ color: T.sub, fontSize: 14 }}><input type="checkbox" checked={form.onCall} onChange={(e) => setForm({ ...form, onCall: e.target.checked })}/> On call</label>
          <Btn tone="primary" disabled={!form.name.trim() || !form.email.trim() || busy !== null} onClick={() => void run("add", () => adminApi.post("/system-health/team", form), "Added to the team", () => { setForm(blank); team.refetch(); })}><Plus size={13}/> Add member</Btn>
        </div>
      </div>

      <div style={CARD} className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 700 }}><Mail size={16} color={T.accent}/> Email the team</div>
          <div className="flex gap-2 flex-wrap">
            <Btn onClick={() => setPicked(list.map((m) => m.id))}>Select all</Btn>
            <Btn onClick={() => setPicked(list.filter((m) => m.on_call).map((m) => m.id))}>On call only</Btn>
            <Btn onClick={prefill}>{incidents.length ? "Fill in from the open incident" : "Maintenance template"}</Btn>
          </div>
        </div>
        <div style={{ color: T.sub, fontSize: 13.5 }}>{picked.length ? `${picked.length} selected` : "Tick the people to email in the list above."}</div>
        <input style={INPUT} placeholder="Subject" value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })}/>
        <textarea style={{ ...INPUT, minHeight: 140 }} placeholder="Message" value={mail.message} onChange={(e) => setMail({ ...mail, message: e.target.value })}/>
        <Btn tone="primary" disabled={!picked.length || !mail.subject.trim() || !mail.message.trim() || busy !== null} onClick={() => void run("send", async () => {
          const r = await adminApi.post<{ sent: number; failed: string[] }>("/system-health/team/email", { ids: picked, ...mail });
          if (r.failed.length) toast.error(`Sent ${r.sent}; not sent to ${r.failed.join(", ")}`); else toast.success(`Sent to ${r.sent}`);
        })}><Send size={13}/> {busy === "send" ? "Sending…" : "Send email"}</Btn>
      </div>
    </div>
  );
}

/* ── Alert Recipients ──────────────────────────────────────────────── */
function AlertRecipientsPanel() {
  const rec = useAdminFetch(() => adminApi.get<{ recipients: Recipient[] }>("/system-health/recipients"), []);
  const { busy, run } = useAction();
  const blank = { name: "", email: "", role: "", notifyOn: ["critical", "major"] as Severity[] };
  const [form, setForm] = useState(blank);
  const list = rec.data?.recipients ?? [];
  const toggleSev = (r: Recipient, s: Severity) => {
    const next = r.notify_on.includes(s) ? r.notify_on.filter((x) => x !== s) : [...r.notify_on, s];
    void run(`sev-${r.id}`, () => adminApi.patch(`/system-health/recipients/${r.id}`, { notifyOn: next }), undefined, rec.refetch);
  };
  const sevChip = (s: Severity, on: boolean, onClick: () => void) => (
    <button key={s} disabled={busy !== null} onClick={onClick} style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 99, cursor: "pointer", background: on ? `${SEV_COLOR[s]}22` : "transparent", border: `1px solid ${on ? SEV_COLOR[s] : "rgba(255,255,255,0.12)"}`, color: on ? SEV_COLOR[s] : T.muted }}>{s}</button>
  );
  return (
    <div className="space-y-4">
      <div style={CARD}>
        <div className="flex items-center gap-2" style={{ color: T.text, fontWeight: 700, marginBottom: 6 }}><Bell size={16} color={T.accent}/> Who is emailed about incidents</div>
        <div style={{ color: T.sub, fontSize: 13.5, marginBottom: 12 }}>Each person is emailed when an incident of a severity they chose opens, is resolved, or gets an update you choose to send.</div>
        {rec.error && <div style={{ color: T.red }}>{rec.error}</div>}
        {list.length === 0 ? <Empty>{rec.loading ? "Loading…" : "No recipients yet. Add at least one person, or nobody hears about an outage."}</Empty> : (
          <div className="space-y-2">
            {list.map((r) => (
              <div key={r.id} className="flex items-center gap-3 flex-wrap" style={{ background: T.inner, borderRadius: 12, padding: "10px 12px", opacity: r.active ? 1 : 0.6 }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ color: T.text, fontWeight: 650 }}>{r.name}{!r.active && <span style={{ color: T.muted, fontWeight: 500 }}> · paused</span>}</div>
                  <div style={{ color: T.sub, fontSize: 13 }}>{[r.role, r.email].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="flex gap-1.5">{(["critical", "major", "minor"] as Severity[]).map((s) => sevChip(s, r.notify_on.includes(s), () => toggleSev(r, s)))}</div>
                <Btn disabled={busy !== null} onClick={() => void run(`act-${r.id}`, () => adminApi.patch(`/system-health/recipients/${r.id}`, { active: !r.active }), undefined, rec.refetch)}>{r.active ? "Pause" : "Resume"}</Btn>
                <Btn tone="danger" disabled={busy !== null} title={`Remove ${r.name}`} onClick={() => { if (window.confirm(`Stop emailing ${r.name}?`)) void run(`rm-${r.id}`, () => adminApi.del(`/system-health/recipients/${r.id}`), "Removed", rec.refetch); }}><Trash2 size={13}/></Btn>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={CARD} className="space-y-3">
        <div style={{ color: T.text, fontWeight: 700 }}>Add a recipient</div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))" }}>
          <div><label style={LABEL}>FULL NAME *</label><input style={INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Alex Rivera"/></div>
          <div><label style={LABEL}>EMAIL *</label><input style={INPUT} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="alex@example.com"/></div>
          <div><label style={LABEL}>ROLE</label><input style={INPUT} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="e.g. Operations lead"/></div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span style={{ color: T.sub, fontSize: 13.5 }}>Email about:</span>
          {(["critical", "major", "minor"] as Severity[]).map((s) => sevChip(s, form.notifyOn.includes(s), () => setForm({ ...form, notifyOn: form.notifyOn.includes(s) ? form.notifyOn.filter((x) => x !== s) : [...form.notifyOn, s] })))}
        </div>
        <Btn tone="primary" disabled={!form.name.trim() || !form.email.trim() || busy !== null} onClick={() => void run("add", () => adminApi.post("/system-health/recipients", form), "Recipient added", () => { setForm(blank); rec.refetch(); })}><Plus size={13}/> Add recipient</Btn>
      </div>
    </div>
  );
}
