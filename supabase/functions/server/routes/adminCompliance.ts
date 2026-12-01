// Admin → Compliance & Consents (mounted at /admin/compliance, module "audit").
//
// Read-only. Lists every consent members have given — the onboarding
// clickwrap, the Vital Clone data-sharing consent, billing terms ticked before
// checkout and signed White Glove waivers — with the time, IP address, browser
// and the exact words shown. The tables are append-only (members can't write
// them, and there is no edit or delete route here), so this is the evidence
// record. Modelled on Vital Clone's Admin › Compliance & Consents.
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

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

const compliance = new Hono();

// GET /admin/compliance/:log?page=&pageSize=&q=
//   log: onboarding | vital_clone | billing | waivers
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

export default compliance;
