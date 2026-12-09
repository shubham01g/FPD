// Admin → Compliance & Consents (mounted at /admin/compliance, module "audit").
//
// Lists every consent members have given — the onboarding clickwrap, the
// Vital Clone data-sharing consent, billing terms ticked before checkout and
// signed White Glove waivers — with the time, IP address, browser and the
// exact words shown. Members can't write these tables; only a super admin can
// delete a record or clear a log (DELETE routes below), and every delete is
// itself written to the audit log with the member it belonged to. Modelled on
// Vital Clone's Admin › Compliance & Consents.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import {
  COMPLIANCE_LOG_IDS,
  COMPLIANCE_LOGS,
  complianceLog,
  onboardingCheckboxTitles,
  pageParams,
  searchTerm,
} from "../lib/complianceLogs.ts";
import type { ComplianceLog } from "../lib/complianceLogs.ts";
import { isSuperAdmin, markDeleted } from "../lib/auditMeta.ts";
import { MAX_DELETIONS_PER_RUN, readRetentionSettings, syncLapses, writeRetentionSettings } from "../lib/lapsedCleanup.ts";
import { EMAIL_CONFIGURED } from "../lib/email.ts";

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

const compliance = new Hono();

// GET /admin/compliance/retention/cleanup — the 60-day cleanup (lib/
// lapsedCleanup.ts): the switch, every account on the clock with its
// deletion date, and the last deletions. Brings the clock up to date first.
compliance.get("/retention/cleanup", async (c) => {
  const db = adminClient();
  try {
    await syncLapses();
    const [settings, lapses, purges, purgeTotal] = await Promise.all([
      readRetentionSettings(),
      db.from("account_lapses")
        .select("user_id, reason, lapsed_at, delete_after, warned_30_at, warned_7_at, warned_1_at, last_error")
        .order("delete_after", { ascending: true }).limit(500),
      db.from("account_purges").select("id, reason, lapsed_at, deleted_at").order("deleted_at", { ascending: false }).limit(20),
      db.from("account_purges").select("id", { count: "exact", head: true }),
    ]);
    if (lapses.error) throw new Error(lapses.error.message);
    if (purges.error) throw new Error(purges.error.message);
    const ids = (lapses.data ?? []).map((r: Obj) => r.user_id as string);
    const { data: people, error: pErr } = ids.length
      ? await db.from("users").select("id, full_name, email, plan").in("id", ids)
      : { data: [] as Obj[], error: null };
    if (pErr) throw new Error(pErr.message);
    const byId = new Map((people ?? []).map((p: Obj) => [p.id as string, p]));
    return c.json({
      ...settings,
      emailConfigured: EMAIL_CONFIGURED,
      maxDeletionsPerRun: MAX_DELETIONS_PER_RUN,
      rows: (lapses.data ?? []).map((r: Obj) => ({
        ...r,
        member_name: byId.get(r.user_id)?.full_name ?? null,
        member_email: byId.get(r.user_id)?.email ?? null,
        plan: byId.get(r.user_id)?.plan ?? null,
      })),
      purges: purges.data ?? [],
      purgeTotal: purgeTotal.count ?? 0,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Could not load the cleanup list" }, 500);
  }
});

// PUT /admin/compliance/retention/cleanup { autoDelete: boolean } — super
// admins only. Off: the clock still runs, but nothing is emailed or deleted.
compliance.put("/retention/cleanup", async (c) => {
  const denied = superOnly(c);
  if (denied) return denied;
  const body = await c.req.json().catch(() => null) as { autoDelete?: unknown } | null;
  if (typeof body?.autoDelete !== "boolean") return c.json({ error: "autoDelete must be true or false" }, 400);
  const actor = c.get("admin" as never) as { id?: string; email?: string } | undefined;
  try {
    const saved = await writeRetentionSettings(body.autoDelete, { id: actor?.id ?? null, email: actor?.email ?? null });
    return c.json(saved);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Could not save" }, 500);
  }
});

// GET /admin/compliance/:log?page=&pageSize=&q=
//   log: onboarding | vital_clone | plaid | billing | waivers
//   q:   part of a member's name or email, or of the IP address
compliance.get("/:log", async (c) => {
  const log = complianceLog(c.req.param("log"));
  if (!log) return c.json({ error: "Unknown consent log" }, 404);
  const { page, pageSize, from, to } = pageParams(c.req.query("page"), c.req.query("pageSize"));
  const term = searchTerm(c.req.query("q"));
  const db = adminClient();

  let q = db.from(log.table)
    .select(log.columns, { count: "exact" })
    .order(log.timeColumn, { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (log.onlyEq) q = q.eq(log.onlyEq[0], log.onlyEq[1]);

  if (term) {
    // Members whose name or email matches, then their records — or records
    // whose IP matches.
    const { data: people, error } = await db.from("users").select("id")
      .or(`email.ilike.*${term}*,full_name.ilike.*${term}*`).limit(500);
    if (error) return c.json({ error: error.message }, 500);
    const ids = (people ?? []).map((p: Obj) => p.id as string);
    const ipMatch = `${log.ipColumn}.ilike.*${term}*`;
    q = q.or(ids.length ? `${log.userColumn}.in.(${ids.join(",")}),${ipMatch}` : ipMatch);
  }

  const [list, ...totals] = await Promise.all([
    q,
    ...COMPLIANCE_LOG_IDS.map((id) => {
      const l = COMPLIANCE_LOGS[id];
      let t = db.from(l.table).select("id", { count: "exact", head: true });
      if (l.onlyEq) t = t.eq(l.onlyEq[0], l.onlyEq[1]);
      return t;
    }),
  ]);
  if (list.error) return c.json({ error: list.error.message }, 500);

  const rows = (list.data ?? []) as unknown as Obj[];
  const userIds = [...new Set(rows.map((r) => r[log.userColumn]).filter(Boolean))];
  const people = new Map<string, Obj>();
  if (userIds.length) {
    const { data, error } = await db.from("users").select("id, email, full_name").in("id", userIds);
    if (error) return c.json({ error: error.message }, 500);
    for (const p of data ?? []) people.set(p.id, p);
  }

  return c.json({
    log: log.id,
    rows: rows.map((r) => {
      const p = people.get(r[log.userColumn]);
      // A deleted account's records go with it (ON DELETE CASCADE), so a
      // missing person is rare; show the id rather than nothing.
      return { ...r, member_name: p?.full_name ?? null, member_email: p?.email ?? null };
    }),
    total: list.count ?? 0,
    page,
    pageSize,
    counts: Object.fromEntries(COMPLIANCE_LOG_IDS.map((id, i) => [id, totals[i].count ?? 0])),
    currentVersion: log.currentVersion,
    checkboxTitles: log.id === "onboarding" ? onboardingCheckboxTitles() : undefined,
  });
});

// A card saved for White Glove sessions points at the billing consent it was
// saved under; that link is cleared first so the consent can be deleted.
async function unlinkBillingConsents(ids: string[] | "all") {
  let q = adminClient().from("wg_payment_methods").update({ consent_id: null });
  q = ids === "all" ? q.not("consent_id", "is", null) : q.in("consent_id", ids);
  const { error } = await q;
  if (error) throw new Error(`Could not unlink saved cards: ${error.message}`);
}

function superOnly(c: Parameters<typeof isSuperAdmin>[0]) {
  return isSuperAdmin(c) ? null : c.json({ error: "Only a super admin can delete consent records" }, 403);
}

// DELETE /admin/compliance/:log/:id — one record.
// Deleting an onboarding consent makes that member accept the five boxes again
// on their next visit; a Vital Clone consent likewise has to be given again.
compliance.delete("/:log/:id", async (c) => {
  const denied = superOnly(c);
  if (denied) return denied;
  const log = complianceLog(c.req.param("log"));
  if (!log) return c.json({ error: "Unknown consent log" }, 404);
  const id = c.req.param("id");
  const db = adminClient();

  let find = db.from(log.table).select(`id, ${log.userColumn}, ${log.timeColumn}`).eq("id", id);
  if (log.onlyEq) find = find.eq(log.onlyEq[0], log.onlyEq[1]);
  const { data: row, error: findErr } = await find.maybeSingle();
  if (findErr) return c.json({ error: findErr.message }, 500);
  if (!row) return c.json({ error: "Record not found" }, 404);

  try {
    if (log.id === "billing") await unlinkBillingConsents([id]);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
  const { error } = await db.from(log.table).delete().eq("id", id);
  if (error) return c.json({ error: error.message }, 500);

  const userId = (row as Obj)[log.userColumn] as string | null;
  const { data: person } = userId
    ? await db.from("users").select("full_name, email").eq("id", userId).maybeSingle()
    : { data: null };
  markDeleted(c, { kind: `${log.id} consent`, name: person?.full_name ?? null, email: person?.email ?? null, userId, at: (row as Obj)[log.timeColumn] });
  return c.json({ deleted: true });
});

// DELETE /admin/compliance/:log[?before=ISO] — clears that log, or only the
// records older than `before`. White Glove: only the signed waivers this log
// lists (pending ones are untouched).
compliance.delete("/:log", async (c) => {
  const denied = superOnly(c);
  if (denied) return denied;
  const log = complianceLog(c.req.param("log"));
  if (!log) return c.json({ error: "Unknown consent log" }, 404);
  const before = c.req.query("before");
  if (before && Number.isNaN(Date.parse(before))) return c.json({ error: "'before' must be a date" }, 400);

  const scoped = (l: ComplianceLog, query: Obj) => {
    let q = query.not("id", "is", null);
    if (l.onlyEq) q = q.eq(l.onlyEq[0], l.onlyEq[1]);
    if (before) q = q.lt(l.timeColumn, new Date(before).toISOString());
    return q;
  };
  const db = adminClient();
  try {
    if (log.id === "billing") {
      if (before) {
        const { data: ids, error } = await scoped(log, db.from(log.table).select("id"));
        if (error) throw new Error(error.message);
        const list = (ids ?? []).map((r: Obj) => r.id as string);
        for (let i = 0; i < list.length; i += 200) await unlinkBillingConsents(list.slice(i, i + 200));
      } else {
        await unlinkBillingConsents("all");
      }
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
  const { error, count } = await scoped(log, db.from(log.table).delete({ count: "exact" }));
  if (error) return c.json({ error: error.message }, 500);
  markDeleted(c, { kind: `${log.id} consent log`, name: before ? `records before ${before}` : "all records", count: count ?? 0 });
  return c.json({ cleared: count ?? 0 });
});

export default compliance;
