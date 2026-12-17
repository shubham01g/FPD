// Master Admin → System Health (client 12-16, fix 2). Mounted at
// /admin/system-health behind requireAdmin + auditLog. Any admin may look;
// changes need Admin Team or Audit access (index.tsx).
//
//   GET    /overview                 services: latest status, uptime 24h / 30d / 90d,
//                                    recent latencies, 90 daily uptime bars; database stats
//   POST   /run                      run every check now
//   GET    /performance?hours=24     p50 / p95 / p99 per hour, error rate, per service
//   GET    /incidents                newest first
//   POST   /incidents                { title, description, severity, serviceIds, notify? }
//   POST   /incidents/:id/updates    { status, text, notify? }
//   DELETE /incidents/:id
//   POST   /incidents/:id/notify     email the alert recipients now
//   GET|POST /recipients, PATCH|DELETE /recipients/:id
//   GET|POST /team,       PATCH|DELETE /team/:id
//   POST   /team/email               { ids, subject, message } email the maintenance team
//   GET|POST /endpoints,  PATCH|DELETE /endpoints/:id
//   POST   /endpoints/:id/check      check one endpoint now
//   GET    /endpoints/:id/history    its last 100 checks
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import {
  CORE_SERVICES, endpointUrlProblem, notifyIncident, pct, probeEndpoint, runHealthChecks, type EndpointRow,
} from "../lib/systemHealth.ts";
import { EMAIL_CONFIGURED, EMAIL_NOT_CONFIGURED_MESSAGE, MAILBOX, noticeEmail, sendEmail } from "../lib/email.ts";

const health = new Hono();
type Admin = { id: string; email: string };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SEVERITIES = ["critical", "major", "minor"];
const INC_STATUSES = ["investigating", "identified", "monitoring", "resolved"];
const DAY = 86_400_000;

type CheckRow = { service_id: string; status: string; latency_ms: number | null; http_status: number | null; detail: string | null; checked_at: string };

/** Pages through checks since a time (the API returns at most 1000 rows a call). */
async function checksSince(since: Date, serviceIds?: string[], cols = "service_id, status, latency_ms, checked_at"): Promise<CheckRow[]> {
  const db = adminClient();
  const out: CheckRow[] = [];
  for (let from = 0; from < 200_000; from += 1000) {
    let q = db.from("system_health_checks").select(cols).gte("checked_at", since.toISOString())
      .order("checked_at", { ascending: true }).range(from, from + 999);
    if (serviceIds) q = q.in("service_id", serviceIds);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as CheckRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const up = (s: string) => s === "operational" || s === "degraded";
const uptime = (rows: CheckRow[]) => {
  const counted = rows.filter((r) => r.status !== "unconfigured");
  return counted.length ? Math.round((counted.filter((r) => up(r.status)).length / counted.length) * 10000) / 100 : null;
};

// GET /overview
health.get("/overview", async (c) => {
  const db = adminClient();
  const { data: eps } = await db.from("system_health_endpoints").select("*").order("created_at");
  const endpoints = (eps ?? []) as EndpointRow[];
  const services = [
    ...CORE_SERVICES.map((s) => ({ id: s.id, name: s.name, description: s.description, severity: s.severity, kind: "core" as const })),
    ...endpoints.filter((e) => e.enabled).map((e) => ({ id: `ep:${e.id}`, name: e.name, description: e.url, severity: "major", kind: "endpoint" as const })),
  ];
  let rows: CheckRow[];
  try { rows = await checksSince(new Date(Date.now() - 90 * DAY)); }
  catch (err) { return c.json({ error: err instanceof Error ? err.message : "Could not read checks" }, 500); }
  const { data: latestRows } = await db.from("system_health_checks").select("service_id, status, latency_ms, http_status, detail, checked_at")
    .order("checked_at", { ascending: false }).limit(services.length * 3 + 20);
  const latest = new Map<string, CheckRow>();
  for (const r of (latestRows ?? []) as CheckRow[]) if (!latest.has(r.service_id)) latest.set(r.service_id, r);

  const now = Date.now();
  const out = services.map((s) => {
    const mine = rows.filter((r) => r.service_id === s.id);
    const in24 = mine.filter((r) => Date.parse(r.checked_at) >= now - DAY);
    const in30 = mine.filter((r) => Date.parse(r.checked_at) >= now - 30 * DAY);
    const daily: { date: string; uptime: number | null; checks: number }[] = [];
    for (let i = 89; i >= 0; i--) {
      const d = new Date(now - i * DAY).toISOString().slice(0, 10);
      const day = mine.filter((r) => r.checked_at.slice(0, 10) === d);
      daily.push({ date: d, uptime: uptime(day), checks: day.length });
    }
    const lat = in24.map((r) => r.latency_ms).filter((n): n is number => n !== null);
    return {
      ...s, latest: latest.get(s.id) ?? null,
      uptime24h: uptime(in24), uptime30d: uptime(in30), uptime90d: uptime(mine),
      avgLatency24h: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
      recent: mine.slice(-24).map((r) => ({ at: r.checked_at, status: r.status, ms: r.latency_ms })),
      daily,
    };
  });
  const [{ data: dbStats }, { count: openIncidents }] = await Promise.all([
    db.rpc("system_health_db_stats"),
    db.from("system_health_incidents").select("id", { count: "exact", head: true }).neq("status", "resolved"),
  ]);
  const lastRun = (latestRows ?? [])[0]?.checked_at ?? null;
  const core = out.filter((s) => s.kind === "core" && s.latest?.status !== "unconfigured");
  const all24 = rows.filter((r) => Date.parse(r.checked_at) >= now - DAY && r.status !== "unconfigured");
  const lat24 = all24.map((r) => r.latency_ms).filter((n): n is number => n !== null && n > 0).sort((a, b) => a - b);
  return c.json({
    services: out, lastRun, monitorRunning: !!lastRun && now - Date.parse(lastRun) < 20 * 60_000,
    summary: {
      operational: core.filter((s) => s.latest?.status === "operational").length,
      degraded: core.filter((s) => s.latest?.status === "degraded").length,
      outage: core.filter((s) => s.latest?.status === "outage").length,
      total: core.length,
      uptime30d: uptime(rows.filter((r) => Date.parse(r.checked_at) >= now - 30 * DAY && r.service_id.indexOf("ep:") !== 0)),
      p50Latency24h: pct(lat24, 50), openIncidents: openIncidents ?? 0,
    },
    database: dbStats ?? null,
  });
});

// POST /run
health.post("/run", async (c) => {
  try { return c.json(await runHealthChecks("manual")); }
  catch (err) { return c.json({ error: err instanceof Error ? err.message : "Checks failed" }, 500); }
});

// GET /performance?hours=24
health.get("/performance", async (c) => {
  const hours = Math.min(24 * 30, Math.max(1, Number(c.req.query("hours")) || 24));
  let rows: CheckRow[];
  try { rows = await checksSince(new Date(Date.now() - hours * 3600_000)); }
  catch (err) { return c.json({ error: err instanceof Error ? err.message : "Could not read checks" }, 500); }
  rows = rows.filter((r) => r.status !== "unconfigured" && r.service_id !== "server");
  const bucketMs = hours <= 48 ? 3600_000 : 6 * 3600_000;
  const buckets = new Map<number, CheckRow[]>();
  for (const r of rows) {
    const b = Math.floor(Date.parse(r.checked_at) / bucketMs) * bucketMs;
    if (!buckets.has(b)) buckets.set(b, []);
    buckets.get(b)!.push(r);
  }
  const series = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([t, rs]) => {
    const lat = rs.map((r) => r.latency_ms).filter((n): n is number => n !== null).sort((a, b) => a - b);
    return { at: new Date(t).toISOString(), p50: pct(lat, 50), p95: pct(lat, 95), p99: pct(lat, 99), checks: rs.length, errors: rs.filter((r) => r.status === "outage").length };
  });
  const lat = rows.map((r) => r.latency_ms).filter((n): n is number => n !== null).sort((a, b) => a - b);
  const ids = [...new Set(rows.map((r) => r.service_id))];
  const { data: eps } = await adminClient().from("system_health_endpoints").select("id, name");
  const nameOf = (id: string) => CORE_SERVICES.find((s) => s.id === id)?.name ?? (eps ?? []).find((e) => `ep:${e.id}` === id)?.name ?? id;
  const perService = ids.map((id) => {
    const rs = rows.filter((r) => r.service_id === id);
    const l = rs.map((r) => r.latency_ms).filter((n): n is number => n !== null).sort((a, b) => a - b);
    return { id, name: nameOf(id), checks: rs.length, p50: pct(l, 50), p95: pct(l, 95), p99: pct(l, 99), errorRate: rs.length ? Math.round((rs.filter((r) => r.status === "outage").length / rs.length) * 10000) / 100 : 0 };
  }).sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0));
  return c.json({
    hours, series, perService,
    totals: {
      checks: rows.length, p50: pct(lat, 50), p95: pct(lat, 95), p99: pct(lat, 99),
      errorRate: rows.length ? Math.round((rows.filter((r) => r.status === "outage").length / rows.length) * 10000) / 100 : 0,
      slow: rows.filter((r) => r.status === "degraded").length,
    },
  });
});

// ── Incidents ───────────────────────────────────────────────────────────
health.get("/incidents", async (c) => {
  const { data, error } = await adminClient().from("system_health_incidents").select("*").order("started_at", { ascending: false }).limit(200);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ incidents: data ?? [] });
});

health.post("/incidents", async (c) => {
  const admin = c.get("admin" as never) as Admin;
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const title = String(b.title ?? "").trim().slice(0, 200);
  if (!title) return c.json({ error: "Give the incident a title." }, 400);
  const severity = SEVERITIES.includes(String(b.severity)) ? String(b.severity) : "minor";
  const description = String(b.description ?? "").trim().slice(0, 4000);
  const serviceIds = Array.isArray(b.serviceIds) ? (b.serviceIds as unknown[]).map(String).slice(0, 20) : [];
  const now = new Date().toISOString();
  const { data, error } = await adminClient().from("system_health_incidents").insert({
    title, description, severity, status: "investigating", service_ids: serviceIds, source: "manual",
    updates: [{ at: now, status: "investigating", text: description || "Incident opened.", by: admin.email }],
    created_by: admin.email,
  }).select().single();
  if (error) return c.json({ error: error.message }, 500);
  const notified = b.notify ? await notifyIncident(data.id, "opened") : null;
  return c.json({ incident: data, notified });
});

health.post("/incidents/:id/updates", async (c) => {
  const admin = c.get("admin" as never) as Admin;
  const id = c.req.param("id");
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const status = INC_STATUSES.includes(String(b.status)) ? String(b.status) : null;
  const text = String(b.text ?? "").trim().slice(0, 4000);
  if (!status) return c.json({ error: "Choose a status." }, 400);
  if (!text) return c.json({ error: "Write what changed." }, 400);
  const db = adminClient();
  const { data: inc } = await db.from("system_health_incidents").select("updates, status").eq("id", id).maybeSingle();
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  const updates = [...((inc.updates as unknown[]) ?? []), { at: new Date().toISOString(), status, text, by: admin.email }];
  const patch: Record<string, unknown> = { status, updates };
  if (status === "resolved") patch.resolved_at = new Date().toISOString();
  else patch.resolved_at = null;
  const { data, error } = await db.from("system_health_incidents").update(patch).eq("id", id).select().single();
  if (error) return c.json({ error: error.message }, 500);
  const notified = b.notify ? await notifyIncident(id, status === "resolved" ? "resolved" : "updated") : null;
  return c.json({ incident: data, notified });
});

health.post("/incidents/:id/notify", async (c) => {
  const db = adminClient();
  const { data: inc } = await db.from("system_health_incidents").select("status").eq("id", c.req.param("id")).maybeSingle();
  if (!inc) return c.json({ error: "Incident not found" }, 404);
  if (!EMAIL_CONFIGURED) return c.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, 503);
  return c.json(await notifyIncident(c.req.param("id"), inc.status === "resolved" ? "resolved" : "updated"));
});

health.delete("/incidents/:id", async (c) => {
  const { error } = await adminClient().from("system_health_incidents").delete().eq("id", c.req.param("id"));
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

// ── People: alert recipients and the maintenance team ──────────────────
function person(b: Record<string, unknown>, partial: boolean): { row?: Record<string, unknown>; error?: string } {
  const row: Record<string, unknown> = {};
  if (!partial || "name" in b) { const v = String(b.name ?? "").trim().slice(0, 120); if (!v) return { error: "Name is required." }; row.name = v; }
  if (!partial || "email" in b) { const v = String(b.email ?? "").trim().toLowerCase().slice(0, 200); if (!EMAIL_RE.test(v)) return { error: "Enter a valid email address." }; row.email = v; }
  if ("role" in b) row.role = String(b.role ?? "").trim().slice(0, 120) || null;
  return { row };
}

health.get("/recipients", async (c) => {
  const { data, error } = await adminClient().from("system_health_alert_recipients").select("*").order("created_at");
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ recipients: data ?? [] });
});
health.post("/recipients", async (c) => {
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const { row, error: bad } = person(b, false);
  if (bad) return c.json({ error: bad }, 400);
  const notifyOn = Array.isArray(b.notifyOn) ? (b.notifyOn as unknown[]).map(String).filter((s) => SEVERITIES.includes(s)) : ["critical", "major"];
  const { data, error } = await adminClient().from("system_health_alert_recipients").insert({ ...row, notify_on: notifyOn, active: true }).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ recipient: data });
});
health.patch("/recipients/:id", async (c) => {
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const { row, error: bad } = person(b, true);
  if (bad) return c.json({ error: bad }, 400);
  if (Array.isArray(b.notifyOn)) row!.notify_on = (b.notifyOn as unknown[]).map(String).filter((s) => SEVERITIES.includes(s));
  if (typeof b.active === "boolean") row!.active = b.active;
  const { data, error } = await adminClient().from("system_health_alert_recipients").update(row!).eq("id", c.req.param("id")).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ recipient: data });
});
health.delete("/recipients/:id", async (c) => {
  const { error } = await adminClient().from("system_health_alert_recipients").delete().eq("id", c.req.param("id"));
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

health.get("/team", async (c) => {
  const { data, error } = await adminClient().from("system_health_team").select("*").order("created_at");
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ team: data ?? [] });
});
health.post("/team", async (c) => {
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const { row, error: bad } = person(b, false);
  if (bad) return c.json({ error: bad }, 400);
  const { data, error } = await adminClient().from("system_health_team").insert({
    ...row, phone: String(b.phone ?? "").trim().slice(0, 40) || null, on_call: b.onCall === true,
  }).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ member: data });
});
health.patch("/team/:id", async (c) => {
  const b = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const { row, error: bad } = person(b, true);
  if (bad) return c.json({ error: bad }, 400);
  if ("phone" in b) row!.phone = String(b.phone ?? "").trim().slice(0, 40) || null;
  if (typeof b.onCall === "boolean") row!.on_call = b.onCall;
  const { data, error } = await adminClient().from("system_health_team").update(row!).eq("id", c.req.param("id")).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ member: data });
});
health.delete("/team/:id", async (c) => {
  const { error } = await adminClient().from("system_health_team").delete().eq("id", c.req.param("id"));
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

// POST /team/email { ids, subject, message }
health.post("/team/email", async (c) => {
  if (!EMAIL_CONFIGURED) return c.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, 503);
  const admin = c.get("admin" as never) as Admin;
  const b = await c.req.json().catch(() => ({})) as { ids?: unknown; subject?: unknown; message?: unknown };
  const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 50) : [];
  const subject = String(b.subject ?? "").trim().slice(0, 200);
  const message = String(b.message ?? "").trim().slice(0, 8000);
  if (!ids.length) return c.json({ error: "Choose who to email." }, 400);
  if (!subject || !message) return c.json({ error: "Write a subject and a message." }, 400);
  const { data: people } = await adminClient().from("system_health_team").select("name, email").in("id", ids);
  let sent = 0;
  const failed: string[] = [];
  for (const p of (people ?? []) as { name: string; email: string }[]) {
    try {
      const msg = noticeEmail({ name: p.name, heading: subject, paragraphs: [message, `Sent by ${admin.email} from Final Pass Down System Health.`], category: "concierge-staff", replyTo: admin.email || MAILBOX.admin });
      await sendEmail({ to: p.email, ...msg, subject: `[System Health] ${subject}` });
      sent++;
    } catch (err) {
      console.error("team email failed:", err);
      failed.push(p.email);
    }
  }
  return c.json({ sent, failed });
});

// ── API Monitor endpoints ───────────────────────────────────────────────
function endpointBody(b: Record<string, unknown>, partial: boolean): { row?: Record<string, unknown>; error?: string } {
  const row: Record<string, unknown> = {};
  if (!partial || "name" in b) { const v = String(b.name ?? "").trim().slice(0, 120); if (!v) return { error: "Name is required." }; row.name = v; }
  if (!partial || "url" in b) { const v = String(b.url ?? "").trim(); const p = endpointUrlProblem(v); if (p) return { error: p }; row.url = v; }
  if ("method" in b) { const m = String(b.method).toUpperCase(); if (!["GET", "HEAD", "POST"].includes(m)) return { error: "Method must be GET, HEAD or POST." }; row.method = m; }
  if ("expectedStatus" in b) { const n = Number(b.expectedStatus); if (!Number.isInteger(n) || n < 100 || n > 599) return { error: "Expected status must be an HTTP code (100–599)." }; row.expected_status = n; }
  if ("warnMs" in b) { const n = Number(b.warnMs); if (!Number.isFinite(n) || n < 50 || n > 30000) return { error: "Slow threshold must be 50–30000 ms." }; row.warn_ms = Math.round(n); }
  if ("downMs" in b) {
    if (b.downMs === null || String(b.downMs).trim() === "") row.down_ms = null;
    else {
      const n = Number(b.downMs);
      // A check gives up after 8 seconds (lib/systemHealth.ts), so a higher limit would never apply.
      if (!Number.isFinite(n) || n < 50 || n > 8000) return { error: "Down threshold must be 50–8000 ms (a check gives up after 8 seconds), or left empty." };
      row.down_ms = Math.round(n);
    }
  }
  if (typeof row.warn_ms === "number" && typeof row.down_ms === "number" && row.down_ms <= row.warn_ms) {
    return { error: "The down threshold must be higher than the slow threshold." };
  }
  if (typeof b.enabled === "boolean") row.enabled = b.enabled;
  return { row };
}

health.get("/endpoints", async (c) => {
  const db = adminClient();
  const { data, error } = await db.from("system_health_endpoints").select("*").order("created_at");
  if (error) return c.json({ error: error.message }, 500);
  const eps = (data ?? []) as EndpointRow[];
  const rows = eps.length ? await checksSince(new Date(Date.now() - DAY), eps.map((e) => `ep:${e.id}`), "service_id, status, latency_ms, http_status, detail, checked_at") : [];
  return c.json({
    endpoints: eps.map((e) => {
      const mine = rows.filter((r) => r.service_id === `ep:${e.id}`);
      const last = mine[mine.length - 1] ?? null;
      const lat = mine.map((r) => r.latency_ms).filter((n): n is number => n !== null);
      return { ...e, last, uptime24h: uptime(mine), avgLatency24h: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null, spark: mine.slice(-24).map((r) => r.latency_ms ?? 0) };
    }),
  });
});
health.post("/endpoints", async (c) => {
  const { row, error: bad } = endpointBody(await c.req.json().catch(() => ({})), false);
  if (bad) return c.json({ error: bad }, 400);
  const { count } = await adminClient().from("system_health_endpoints").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= 50) return c.json({ error: "Up to 50 endpoints can be monitored." }, 400);
  const { data, error } = await adminClient().from("system_health_endpoints").insert(row!).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ endpoint: data });
});
health.patch("/endpoints/:id", async (c) => {
  const { row, error: bad } = endpointBody(await c.req.json().catch(() => ({})), true);
  if (bad) return c.json({ error: bad }, 400);
  const { data, error } = await adminClient().from("system_health_endpoints").update(row!).eq("id", c.req.param("id")).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ endpoint: data });
});
health.delete("/endpoints/:id", async (c) => {
  const id = c.req.param("id");
  const db = adminClient();
  const { error } = await db.from("system_health_endpoints").delete().eq("id", id);
  if (error) return c.json({ error: error.message }, 500);
  await db.from("system_health_checks").delete().eq("service_id", `ep:${id}`);
  return c.json({ ok: true });
});
health.post("/endpoints/:id/check", async (c) => {
  const db = adminClient();
  const { data: ep } = await db.from("system_health_endpoints").select("*").eq("id", c.req.param("id")).maybeSingle();
  if (!ep) return c.json({ error: "Endpoint not found" }, 404);
  const r = await probeEndpoint(ep as EndpointRow);
  const row = { service_id: `ep:${ep.id}`, ...r, source: "manual", checked_at: new Date().toISOString() };
  await db.from("system_health_checks").insert(row);
  return c.json({ check: row });
});
health.get("/endpoints/:id/history", async (c) => {
  const { data, error } = await adminClient().from("system_health_checks").select("status, latency_ms, http_status, detail, checked_at, source")
    .eq("service_id", `ep:${c.req.param("id")}`).order("checked_at", { ascending: false }).limit(100);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ checks: data ?? [] });
});

export default health;
