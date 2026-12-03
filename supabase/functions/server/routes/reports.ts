// Admin → Reports & Downloads: the report sources that had no endpoint, and
// the saved Download History (client change list 2026-12-03, item 10).
// Mounted at /admin/reports; each path has its own module gate in index.tsx.
//
//   GET    /churn              cancelled / ending plan subscriptions
//   GET    /storage-alerts     80 / 90 / 95 % storage alert emails sent
//   GET    /emails             emails FPD recorded sending (billing + reminders)
//   GET    /white-glove-billing  White Glove setup fees and session charges
//   GET    /push               every push / email campaign with open counts
//   GET    /user-export/:id    one member's full data (GDPR request); super admin, audited
//   GET    /history            saved download history
//   POST   /history            record a download
//   DELETE /history[/:id]      clear it (a super admin: everyone's; others: their own)
import { Hono } from "npm:hono";
import type { Context } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { fetchAll } from "../lib/fetchAll.ts";
import { SECTIONS, ownerColumn } from "../lib/accessSections.ts";
import { isSuperAdmin, markDeleted } from "../lib/auditMeta.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

const reports = new Hono();

/** id → { full_name, email } for every user id in `ids`. */
async function people(ids: (string | null | undefined)[]): Promise<Map<string, Obj>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, Obj>();
  for (let i = 0; i < unique.length; i += 300) {
    const { data, error } = await adminClient().from("users").select("id, full_name, email").in("id", unique.slice(i, i + 300));
    if (error) throw new Error(error.message);
    for (const p of data ?? []) out.set(p.id, p);
  }
  return out;
}

const fail = (c: Context, err: unknown) =>
  c.json({ error: err instanceof Error ? err.message : String(err) }, 500);

// Plan subscriptions that were cancelled, have ended, or are set to end.
reports.get("/churn", async (c) => {
  try {
    const subs = await fetchAll<Obj>((from, to) => adminClient().from("subscriptions")
      .select("id, user_id, plan_id, interval, status, livemode, cancel_at_period_end, cancel_at, canceled_at, ended_at, created_at, comp_reason, metadata")
      .eq("product_line", "plan")
      .or("canceled_at.not.is.null,ended_at.not.is.null,cancel_at_period_end.eq.true")
      .order("created_at", { ascending: false }).order("id").range(from, to));
    const who = await people(subs.map((s) => s.user_id));
    const rows = subs.map((s) => {
      const p = who.get(s.user_id);
      const end = s.ended_at ?? s.canceled_at ?? s.cancel_at;
      const days = end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(s.created_at)) / 86_400_000)) : null;
      return {
        member: p?.full_name ?? null, email: p?.email ?? null, plan: s.plan_id, billing: s.interval ?? "",
        kind: String(s.id).startsWith("comp_") ? "comped" : "paid",
        status: s.status, ends_at_period_end: s.cancel_at_period_end, cancel_at: s.cancel_at,
        canceled_at: s.canceled_at, ended_at: s.ended_at, started_at: s.created_at, days_subscribed: days,
        reason: s.metadata?.cancellation_reason ?? s.metadata?.cancellation_details?.reason ?? s.comp_reason ?? null,
        mode: s.livemode === false ? "test" : "live", subscription_id: s.id, user_id: s.user_id,
        created_at: s.canceled_at ?? s.ended_at ?? s.created_at,
      };
    });
    return c.json({ rows });
  } catch (err) { return fail(c, err); }
});

// Storage alerts are written to reminder_deliveries (lib/reminderDelivery.ts).
reports.get("/storage-alerts", async (c) => {
  try {
    const sent = await fetchAll<Obj>((from, to) => adminClient().from("reminder_deliveries")
      .select("id, user_id, source, due_on, sent_at").like("source", "storage_%")
      .order("sent_at", { ascending: false }).order("id").range(from, to));
    const who = await people(sent.map((r) => r.user_id));
    return c.json({ rows: sent.map((r) => ({
      member: who.get(r.user_id)?.full_name ?? null, email: who.get(r.user_id)?.email ?? null,
      threshold: `${String(r.source).replace("storage_", "")}%`, month: String(r.due_on).slice(0, 7),
      sent_at: r.sent_at, user_id: r.user_id,
    })) });
  } catch (err) { return fail(c, err); }
});

// Every email FPD itself records sending: billing notices (billing_notifications)
// and reminders / storage alerts (reminder_deliveries). Delivery, open and
// bounce figures live in SendGrid, not here.
reports.get("/emails", async (c) => {
  try {
    const [billing, reminders] = await Promise.all([
      fetchAll<Obj>((from, to) => adminClient().from("billing_notifications")
        .select("id, user_id, kind, sent_at, error, created_at").order("created_at", { ascending: false }).order("id").range(from, to)),
      fetchAll<Obj>((from, to) => adminClient().from("reminder_deliveries")
        .select("id, user_id, source, sent_at").order("sent_at", { ascending: false }).order("id").range(from, to)),
    ]);
    const who = await people([...billing.map((r) => r.user_id), ...reminders.map((r) => r.user_id)]);
    const rows = [
      ...billing.map((r) => ({
        sent_at: r.sent_at ?? r.created_at, category: "billing", email_type: r.kind,
        status: r.sent_at ? "sent" : r.error ? "failed" : "queued", error: r.error ?? null,
        member: who.get(r.user_id)?.full_name ?? null, email: who.get(r.user_id)?.email ?? null,
      })),
      ...reminders.map((r) => ({
        sent_at: r.sent_at, category: String(r.source).startsWith("storage_") ? "storage alert" : "reminder",
        email_type: r.source, status: "sent", error: null,
        member: who.get(r.user_id)?.full_name ?? null, email: who.get(r.user_id)?.email ?? null,
      })),
    ].sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)));
    return c.json({ rows });
  } catch (err) { return fail(c, err); }
});

// White Glove money: setup fees and session charges, as the ledger records
// them (payments.type wg_setup / wg_session — lib/billing/ledger.ts), plus the
// per-session detail from wg_session_billing.
reports.get("/white-glove-billing", async (c) => {
  try {
    const db = adminClient();
    const [pays, sessions] = await Promise.all([
      fetchAll<Obj>((from, to) => db.from("payments")
        .select("id, user_id, type, amount_usd, currency, status, description, stripe_invoice_id, paid_at, created_at")
        .in("type", ["wg_setup", "wg_session"]).order("created_at", { ascending: false }).order("id").range(from, to)),
      fetchAll<Obj>((from, to) => db.from("wg_session_billing")
        .select("id, client_user_id, session_type, started_at, duration_minutes, blocks_charged, amount_charged, status, stripe_invoice_id, charged_by, charged_at, created_at, concierge_employees(name)")
        .order("created_at", { ascending: false }).order("id").range(from, to)),
    ]);
    const who = await people([...pays.map((p) => p.user_id), ...sessions.map((s) => s.client_user_id)]);
    const sessionByInvoice = new Map(sessions.filter((s) => s.stripe_invoice_id).map((s) => [s.stripe_invoice_id, s]));
    const seen = new Set<string>();
    const rows: Obj[] = pays.map((p) => {
      const s = p.stripe_invoice_id ? sessionByInvoice.get(p.stripe_invoice_id) : undefined;
      if (s) seen.add(s.id);
      return {
        created_at: p.paid_at ?? p.created_at, charge: p.type === "wg_setup" ? "Setup fee" : "Session",
        client: who.get(p.user_id)?.full_name ?? null, email: who.get(p.user_id)?.email ?? null,
        amount: Number(p.amount_usd), currency: p.currency, status: p.status,
        session_type: s?.session_type ?? null, minutes: s?.duration_minutes ?? null, blocks: s?.blocks_charged ?? null,
        specialist: s?.concierge_employees?.name ?? null, charged_by: s?.charged_by ?? null,
        description: p.description, invoice: p.stripe_invoice_id,
      };
    });
    // Sessions that were billed but have no payment row yet (pending / failed).
    for (const s of sessions) {
      if (seen.has(s.id)) continue;
      rows.push({
        created_at: s.charged_at ?? s.created_at, charge: "Session",
        client: who.get(s.client_user_id)?.full_name ?? null, email: who.get(s.client_user_id)?.email ?? null,
        amount: Number(s.amount_charged), currency: "usd", status: s.status,
        session_type: s.session_type, minutes: s.duration_minutes, blocks: s.blocks_charged,
        specialist: s.concierge_employees?.name ?? null, charged_by: s.charged_by, description: null, invoice: s.stripe_invoice_id,
      });
    }
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return c.json({ rows });
  } catch (err) { return fail(c, err); }
});

// Every campaign with delivery and open counts (the receipts table, when the
// counters on the row were never updated).
reports.get("/push", async (c) => {
  try {
    const db = adminClient();
    const [list, receipts] = await Promise.all([
      fetchAll<Obj>((from, to) => db.from("push_notifications")
        .select("id, title, notification_type, target_segment, channel, status, delivered_count, opened_count, scheduled_for, sent_at, sender:sent_by(email)")
        .order("sent_at", { ascending: false }).order("id").range(from, to)),
      fetchAll<Obj>((from, to) => db.from("push_notification_receipts")
        .select("id, notification_id, delivered_at, opened_at").order("id").range(from, to)),
    ]);
    const tally = new Map<string, { delivered: number; opened: number }>();
    for (const r of receipts) {
      const t = tally.get(r.notification_id) ?? { delivered: 0, opened: 0 };
      if (r.delivered_at) t.delivered++;
      if (r.opened_at) t.opened++;
      tally.set(r.notification_id, t);
    }
    return c.json({ rows: list.map((n) => {
      const t = tally.get(n.id);
      const delivered = Math.max(Number(n.delivered_count ?? 0), t?.delivered ?? 0);
      const opened = Math.max(Number(n.opened_count ?? 0), t?.opened ?? 0);
      return {
        sent_at: n.sent_at, title: n.title, type: n.notification_type, audience: n.target_segment,
        channel: n.channel ?? "push", status: n.status ?? "sent", delivered, opened,
        open_rate: delivered ? `${Math.round((opened / delivered) * 1000) / 10}%` : "—",
        scheduled_for: n.scheduled_for, sent_by: n.sender?.email ?? null, id: n.id,
      };
    }) });
  } catch (err) { return fail(c, err); }
});

// One member's data, for a GDPR / data access request. Profile, every vault
// section (the same tables a Legacy Contact receives, lib/accessSections.ts),
// contacts, document list (names and sizes, not the files), billing and
// consents. The PIN-locked Secret Vault is never included. Reading it is a
// GET, which the auditLog middleware skips, so the export is logged here, and
// nothing is returned unless that entry was written. Super admins only: most
// roles can view Users, and this is a member's whole vault.
// Key material and link-token hashes are security data, not the member's
// answers, and the vault verifier would allow offline passphrase guessing.
const EXPORT_OMIT = new Set(["vault_salt", "vault_verifier", "encryption_key_hash",
  "invite_token_hash", "invite_token_expires_at", "delivery_token_hash", "delivery_token_expires_at"]);
const withoutSecrets = (row: Obj): Obj => Object.fromEntries(Object.entries(row).filter(([k]) => !EXPORT_OMIT.has(k)));
/** One row per member, keyed by user_id: these have no id column to page by. */
const NO_ID = new Set(["funeral_plans", "medical_emergency_info"]);

reports.get("/user-export/:id", async (c) => {
  if (!isSuperAdmin(c)) return c.json({ error: "Only a super admin can export a member's data" }, 403);
  const id = c.req.param("id");
  const db = adminClient();
  try {
    const { data: profile, error } = await db.from("users").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!profile) return c.json({ error: "User not found" }, 404);

    const tables = [...new Set(SECTIONS.flatMap((s) => s.tables.map((t) => t.table)))];
    const own = async (table: string, col: string, select = "*"): Promise<Obj[]> => {
      try {
        const rows = await fetchAll<Obj>((from, to) =>
          db.from(table).select(select).eq(col, id).order(NO_ID.has(table) ? col : "id").range(from, to) as unknown as
            PromiseLike<{ data: Obj[] | null; error: { message: string } | null }>);
        return rows.map(withoutSecrets);
      } catch (e) {
        throw new Error(`${table}: ${(e as Error).message}`);
      }
    };
    const vault: Record<string, Obj[]> = {};
    for (const table of tables) vault[table] = await own(table, ownerColumn(table));
    const docs = (await own("vault_documents", "user_id", "id, name, description, category, folder_id, file_path, file_type, file_size_bytes, uploaded_at"))
      .filter((d: Obj) => d.category !== "secret" && !String(d.file_path ?? "").includes("/secret/"))
      .map(({ file_path: _p, ...d }: Obj) => d);
    const [contacts, subscriptions, payments, legal, vitalClone, billingConsents] = await Promise.all([
      own("contacts", "owner_user_id"),
      own("subscriptions", "user_id"),
      own("payments", "user_id"),
      own("legal_consents", "user_id"),
      own("vital_clone_consents", "user_id"),
      own("billing_consents", "user_id"),
    ]);

    const actor = c.get("admin" as never) as AdminUser;
    const { error: auditErr } = await db.from("audit_logs").insert({
      actor_id: actor.id, actor_email: actor.email, action: `GET /admin/reports/user-export/${id}`,
      target_type: "users", target_id: id, severity: "warning",
      metadata: { exported: { kind: "member data (GDPR export)", name: profile.full_name, email: profile.email } },
      ip_address: c.req.header("x-forwarded-for") ?? undefined,
    });
    if (auditErr) throw new Error(`The export could not be recorded in the audit log, so it was stopped: ${auditErr.message}`);

    return c.json({
      exportedAt: new Date().toISOString(),
      exportedBy: actor.email,
      profile: withoutSecrets(profile),
      vault,
      contacts,
      documents: docs,
      billing: { subscriptions, payments },
      consents: { onboarding: legal, vitalClone, billing: billingConsents },
    });
  } catch (err) { return fail(c, err); }
});

// ── Download history ────────────────────────────────────────────────────
reports.get("/history", async (c) => {
  const { data, error } = await adminClient().from("report_downloads").select("*")
    .order("created_at", { ascending: false }).limit(500);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ downloads: data ?? [] });
});

reports.post("/history", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const actor = c.get("admin" as never) as AdminUser;
  const format = String(body.format ?? "").toUpperCase();
  if (!body.reportId || !body.reportName || !["CSV", "JSON", "XLSX"].includes(format)) {
    return c.json({ error: "'reportId', 'reportName' and a format (CSV, JSON, XLSX) are required" }, 400);
  }
  const { data, error } = await adminClient().from("report_downloads").insert({
    report_id: String(body.reportId).slice(0, 80), report_name: String(body.reportName).slice(0, 200), format,
    date_range: body.dateRange ? String(body.dateRange).slice(0, 40) : null,
    row_count: Math.max(0, Math.floor(Number(body.rows) || 0)),
    size_bytes: Number.isFinite(Number(body.sizeBytes)) ? Math.max(0, Math.floor(Number(body.sizeBytes))) : null,
    admin_id: actor.id, admin_email: actor.email,
  }).select().single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ download: data }, 201);
});

reports.delete("/history", async (c) => {
  const actor = c.get("admin" as never) as AdminUser;
  const everyone = isSuperAdmin(c);
  let q = adminClient().from("report_downloads").delete({ count: "exact" }).not("id", "is", null);
  if (!everyone) q = q.eq("admin_id", actor.id);
  const { error, count } = await q;
  if (error) return c.json({ error: error.message }, 500);
  markDeleted(c, { kind: "download history", name: everyone ? "all admins" : "own entries", count: count ?? 0 }, "warning");
  return c.json({ cleared: count ?? 0, scope: everyone ? "all" : "own" });
});

reports.delete("/history/:id", async (c) => {
  const actor = c.get("admin" as never) as AdminUser;
  let q = adminClient().from("report_downloads").delete().eq("id", c.req.param("id"));
  if (!isSuperAdmin(c)) q = q.eq("admin_id", actor.id);
  const { data, error } = await q.select("report_name").maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Not found, or not one of your downloads" }, 404);
  return c.json({ deleted: true });
});

export default reports;
