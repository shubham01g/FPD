// System Health monitor (client 12-16, fix 2: "all features as the repo is").
//
// Every 5 minutes (pg_cron 'system-health-monitor' → /internal/health/run)
// and whenever an admin presses "Run checks now", the server checks each
// service for real and stores the result in system_health_checks (90 days):
//
//   database   a query through the service role + connection stats
//   auth       Supabase Auth's health endpoint
//   storage    lists the storage buckets
//   server     this function answered (always operational when it runs)
//   email      SendGrid accepts the API key
//   stripe     Stripe accepts the secret key
//   didit      Didit accepts the API key (a lookup that costs nothing)
//   plaid      only when Plaid is configured
//   ep:<id>    every enabled endpoint on the API Monitor tab
//
// A core service that fails two checks in a row opens an incident by itself
// and emails the alert recipients; when it recovers, the incident is
// resolved and they are told. Admins can open, update and resolve incidents
// by hand too.
import { adminClient } from "./supabaseAdmin.ts";
import { EMAIL_CONFIGURED, sendEmail, systemHealthAlertEmail } from "./email.ts";
import { stripeSecretKey } from "./stripe.ts";
import { diditConfig, diditFetch } from "./identity.ts";
import { isPlaidConfigured, plaidEnv } from "./plaid.ts";
import { connectStatus } from "./payoutAccounts.ts";
import { defaultOrigin } from "./origins.ts";

export type SvcStatus = "operational" | "degraded" | "outage" | "unconfigured";
export type Severity = "critical" | "major" | "minor";

export interface ServiceDef { id: string; name: string; description: string; severity: Severity; warnMs: number }

export const CORE_SERVICES: ServiceDef[] = [
  { id: "database", name: "Database", description: "PostgreSQL through the Supabase API (every vault record)", severity: "critical", warnMs: 800 },
  { id: "auth", name: "Authentication", description: "Supabase Auth: sign-in, sign-up, password reset", severity: "critical", warnMs: 1000 },
  { id: "storage", name: "File Storage", description: "Encrypted documents, photos and the Digital File Cabinet", severity: "critical", warnMs: 1200 },
  { id: "server", name: "Backend server", description: "The edge function every account, billing and admin action uses", severity: "critical", warnMs: 1500 },
  { id: "email", name: "Email (SendGrid)", description: "Invitations, codes, alerts and every other email", severity: "major", warnMs: 2000 },
  { id: "stripe", name: "Payments (Stripe)", description: "Plans, checkout, renewals and refunds", severity: "major", warnMs: 2000 },
  { id: "didit", name: "Identity checks (Didit)", description: "ID + selfie checks for members and contacts", severity: "major", warnMs: 2000 },
  { id: "plaid", name: "Bank connections (Plaid)", description: "Optional bank connections", severity: "minor", warnMs: 2500 },
  { id: "stripe_connect", name: "Bank payouts (Stripe Connect)", description: "Affiliates and partners connect a bank to be paid commissions by ACH", severity: "minor", warnMs: 2500 },
];

const TIMEOUT_MS = 8000;

interface Result { status: SvcStatus; latency_ms: number | null; http_status?: number | null; detail: string }

async function timed(fn: () => Promise<{ ok: boolean; http?: number | null; detail: string; unconfigured?: boolean }>, warnMs: number): Promise<Result> {
  const t0 = Date.now();
  try {
    const r = await Promise.race([
      fn(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`No answer in ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS)),
    ]);
    const ms = Date.now() - t0;
    if (r.unconfigured) return { status: "unconfigured", latency_ms: null, http_status: null, detail: r.detail };
    if (!r.ok) return { status: "outage", latency_ms: ms, http_status: r.http ?? null, detail: r.detail };
    return { status: ms > warnMs ? "degraded" : "operational", latency_ms: ms, http_status: r.http ?? null, detail: ms > warnMs ? `${r.detail} · slow (${ms} ms)` : r.detail };
  } catch (err) {
    return { status: "outage", latency_ms: Date.now() - t0, http_status: null, detail: err instanceof Error ? err.message : String(err) };
  }
}

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

async function probe(id: string): Promise<Result> {
  const def = CORE_SERVICES.find((s) => s.id === id)!;
  const db = adminClient();
  switch (id) {
    case "database":
      return timed(async () => {
        const { error } = await db.from("subscription_plans").select("id", { head: true, count: "exact" });
        if (error) return { ok: false, detail: error.message };
        const { data: stats } = await db.rpc("system_health_db_stats");
        const s = stats as { connections?: number; max_connections?: number } | null;
        return { ok: true, detail: s?.connections != null ? `Query ok · ${s.connections}/${s.max_connections} connections` : "Query ok" };
      }, def.warnMs);
    case "auth":
      return timed(async () => {
        const res = await fetch(`${env("SUPABASE_URL")}/auth/v1/health`, { headers: { apikey: env("SUPABASE_ANON_KEY") } });
        await res.body?.cancel();
        return { ok: res.ok, http: res.status, detail: res.ok ? "Auth answered" : `Auth answered ${res.status}` };
      }, def.warnMs);
    case "storage":
      return timed(async () => {
        const { data, error } = await db.storage.listBuckets();
        return error ? { ok: false, detail: error.message } : { ok: true, detail: `${data?.length ?? 0} buckets reachable` };
      }, def.warnMs);
    case "server":
      return { status: "operational", latency_ms: 0, http_status: 200, detail: "The monitor itself runs on this server" };
    case "email":
      if (!EMAIL_CONFIGURED) return { status: "unconfigured", latency_ms: null, detail: "SENDGRID_API_KEY is not set" };
      return timed(async () => {
        const res = await fetch("https://api.sendgrid.com/v3/scopes", { headers: { Authorization: `Bearer ${env("SENDGRID_API_KEY")}` } });
        await res.body?.cancel();
        return { ok: res.ok, http: res.status, detail: res.ok ? "Key accepted" : res.status === 401 || res.status === 403 ? `Key rejected (${res.status})` : `SendGrid answered ${res.status}` };
      }, def.warnMs);
    case "stripe": {
      const key = stripeSecretKey();
      if (!key) return { status: "unconfigured", latency_ms: null, detail: "STRIPE_SECRET_KEY is not set" };
      return timed(async () => {
        const res = await fetch("https://api.stripe.com/v1/balance", { headers: { Authorization: `Bearer ${key}` } });
        await res.body?.cancel();
        return { ok: res.ok, http: res.status, detail: res.ok ? `Key accepted (${key.startsWith("sk_live") || key.startsWith("rk_live") ? "live" : "test"} mode)` : `Stripe answered ${res.status}` };
      }, def.warnMs);
    }
    case "didit":
      if (!diditConfig().apiKey) return { status: "unconfigured", latency_ms: null, detail: "DIDIT_API_KEY is not set" };
      return timed(async () => {
        const res = await diditFetch("/session/00000000-0000-0000-0000-000000000000/decision/", { signal: AbortSignal.timeout(TIMEOUT_MS) });
        await res.body?.cancel();
        const ok = res.status === 404 || res.ok;
        return { ok, http: res.status, detail: ok ? "Key accepted" : res.status === 401 || res.status === 403 ? `Key rejected (${res.status})` : `Didit answered ${res.status}` };
      }, def.warnMs);
    case "plaid":
      if (!isPlaidConfigured()) return { status: "unconfigured", latency_ms: null, detail: "Plaid is not set up (optional)" };
      return timed(async () => {
        const host = plaidEnv() === "production" ? "https://production.plaid.com" : "https://sandbox.plaid.com";
        const res = await fetch(`${host}/categories/get`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        await res.body?.cancel();
        // Any answer below 500 means Plaid is up (this call needs no keys).
        return { ok: res.status < 500, http: res.status, detail: res.status < 500 ? `Plaid ${plaidEnv()} reachable` : `Plaid answered ${res.status}` };
      }, def.warnMs);
    case "stripe_connect": {
      // Not switched on is a setup step, not an outage: shown as "not set up" so it never pages anyone.
      const t0 = Date.now();
      const s = await connectStatus();
      if (s.state === "on") return { status: "operational", latency_ms: Date.now() - t0, http_status: null, detail: s.detail };
      return { status: "unconfigured", latency_ms: null, detail: s.state === "off" ? `Not switched on in Stripe: ${s.detail}` : s.detail };
    }
  }
  return { status: "unconfigured", latency_ms: null, detail: "Unknown service" };
}

export interface EndpointRow { id: string; name: string; url: string; method: string; expected_status: number; warn_ms: number; down_ms?: number | null; enabled: boolean }

export async function probeEndpoint(ep: EndpointRow): Promise<Result> {
  const r = await timed(async () => {
    const res = await fetch(ep.url, { method: ep.method, redirect: "follow", headers: { "User-Agent": "FinalPassDown-SystemHealth/1.0" } });
    await res.body?.cancel();
    const ok = res.status === ep.expected_status;
    return { ok, http: res.status, detail: ok ? `HTTP ${res.status}` : `Expected ${ep.expected_status}, got ${res.status}` };
  }, ep.warn_ms);
  // The endpoint's own down threshold: an answer this slow counts as down.
  if (ep.down_ms && r.status !== "outage" && r.latency_ms !== null && r.latency_ms > ep.down_ms) {
    return { ...r, status: "outage", detail: `Too slow: ${r.latency_ms} ms (down above ${ep.down_ms} ms)` };
  }
  return r;
}

/** Only https URLs to public hosts can be monitored (no internal addresses). */
export function endpointUrlProblem(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return "Enter a full URL, starting with https://"; }
  if (u.protocol !== "https:") return "Only https:// addresses can be monitored.";
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":")) {
    return "Use a public domain name, not an IP address or internal host.";
  }
  return null;
}

export interface RunResult { ran: number; at: string; opened: string[]; resolved: string[] }

/** Runs every check once, stores the results and opens / resolves incidents. */
export async function runHealthChecks(source: "cron" | "manual"): Promise<RunResult> {
  const db = adminClient();
  const at = new Date().toISOString();
  const { data: eps } = await db.from("system_health_endpoints").select("*").eq("enabled", true).limit(50);
  const [core, endpoints] = await Promise.all([
    Promise.all(CORE_SERVICES.map(async (s) => ({ service_id: s.id, ...(await probe(s.id)) }))),
    Promise.all(((eps ?? []) as EndpointRow[]).map(async (e) => ({ service_id: `ep:${e.id}`, ...(await probeEndpoint(e)) }))),
  ]);
  const rows = [...core, ...endpoints].map((r) => ({ ...r, source, checked_at: at }));
  const { error } = await db.from("system_health_checks").insert(rows);
  if (error) throw new Error(`Could not store checks: ${error.message}`);

  const { opened, resolved } = await autoIncidents(core, (eps ?? []) as EndpointRow[], endpoints);
  // Once a day, drop checks older than 90 days.
  const now = new Date();
  if (source === "cron" && now.getUTCHours() === 3 && now.getUTCMinutes() < 5) await db.rpc("system_health_prune");
  return { ran: rows.length, at, opened, resolved };
}

/** Two failed checks in a row open an incident; a passing check resolves it. */
async function autoIncidents(core: { service_id: string; status: SvcStatus; detail: string }[], eps: EndpointRow[], epResults: { service_id: string; status: SvcStatus; detail: string }[]) {
  const db = adminClient();
  const opened: string[] = [], resolved: string[] = [];
  const all = [...core, ...epResults];
  const { data: open } = await db.from("system_health_incidents").select("id, title, service_ids, updates, severity")
    .eq("source", "auto").neq("status", "resolved");
  const openFor = new Map<string, { id: string; title: string; updates: unknown[]; severity: Severity }>();
  for (const i of (open ?? []) as { id: string; title: string; service_ids: string[]; updates: unknown[]; severity: Severity }[]) {
    for (const s of i.service_ids) openFor.set(s, i);
  }
  const nameOf = (id: string) => CORE_SERVICES.find((s) => s.id === id)?.name ?? eps.find((e) => `ep:${e.id}` === id)?.name ?? id;
  const sevOf = (id: string): Severity => CORE_SERVICES.find((s) => s.id === id)?.severity ?? "major";

  for (const r of all) {
    const existing = openFor.get(r.service_id);
    if (r.status === "outage" && !existing) {
      const { data: prev } = await db.from("system_health_checks").select("status").eq("service_id", r.service_id)
        .order("checked_at", { ascending: false }).range(1, 1);
      if (prev?.[0]?.status !== "outage") continue; // first failure: wait for the next check
      const title = `${nameOf(r.service_id)} is down`;
      const { data: inc } = await db.from("system_health_incidents").insert({
        title, description: `Opened automatically after two failed checks in a row. Last result: ${r.detail}`,
        severity: sevOf(r.service_id), status: "investigating", service_ids: [r.service_id], source: "auto",
        updates: [{ at: new Date().toISOString(), status: "investigating", text: `Detected by the monitor: ${r.detail}`, by: "System Health monitor" }],
        created_by: "System Health monitor",
      }).select("id, title, severity").single();
      if (inc) { opened.push(inc.id); await notifyIncident(inc.id, "opened"); }
    } else if (existing && (r.status === "operational" || r.status === "degraded")) {
      const updates = [...(existing.updates ?? []), { at: new Date().toISOString(), status: "resolved", text: `Recovered: ${r.detail}`, by: "System Health monitor" }];
      await db.from("system_health_incidents").update({ status: "resolved", resolved_at: new Date().toISOString(), updates }).eq("id", existing.id);
      resolved.push(existing.id);
      await notifyIncident(existing.id, "resolved");
    }
  }
  return { opened, resolved };
}

/** Emails every active recipient who wants this severity. Returns how many were sent. */
export async function notifyIncident(incidentId: string, what: "opened" | "updated" | "resolved"): Promise<{ sent: number; failed: number; note: string }> {
  const db = adminClient();
  const { data: inc } = await db.from("system_health_incidents").select("*").eq("id", incidentId).maybeSingle();
  if (!inc) return { sent: 0, failed: 0, note: "Incident not found" };
  if (!EMAIL_CONFIGURED) {
    await db.from("system_health_incidents").update({ notify_result: "Email isn't set up (SENDGRID_API_KEY)" }).eq("id", incidentId);
    return { sent: 0, failed: 0, note: "Email isn't set up (SENDGRID_API_KEY)" };
  }
  const { data: recips } = await db.from("system_health_alert_recipients").select("email, notify_on").eq("active", true);
  const to = ((recips ?? []) as { email: string; notify_on: string[] }[]).filter((r) => r.notify_on.includes(inc.severity));
  const last = (inc.updates as { text?: string }[] | null)?.slice(-1)[0]?.text ?? inc.description;
  const lines = [
    `Status: ${inc.status} · Severity: ${inc.severity}`,
    `Services: ${(inc.service_ids as string[]).map((s) => CORE_SERVICES.find((c) => c.id === s)?.name ?? s).join(", ") || "—"}`,
    `Started: ${new Date(inc.started_at).toUTCString()}`,
    ...(inc.resolved_at ? [`Resolved: ${new Date(inc.resolved_at).toUTCString()}`] : []),
    `Latest: ${last}`,
    `Open System Health: ${defaultOrigin()}/admin`,
  ];
  const title = what === "resolved" ? `Resolved: ${inc.title}` : what === "updated" ? `Update: ${inc.title}` : inc.title;
  let sent = 0, failed = 0;
  for (const r of to) {
    try { await sendEmail({ to: r.email, ...systemHealthAlertEmail({ title, lines }) }); sent++; }
    catch (err) { failed++; console.error("system health alert email failed:", err); }
  }
  const note = to.length === 0 ? "No active recipient wants this severity" : `${sent} sent${failed ? `, ${failed} failed` : ""}`;
  await db.from("system_health_incidents").update({ notified_at: new Date().toISOString(), notify_result: note }).eq("id", incidentId);
  return { sent, failed, note };
}

const pct = (sorted: number[], p: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : null;
export { pct };
