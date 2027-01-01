// Admin side of the Didit identity checks (DIDIT-PLAYBOOK.md §6.7, §6.8).
// Mounted at /admin/identity behind requireAdmin (which enforces the admin's
// own 2FA), the module gate in index.tsx (verification or legacy_management:
// GET view, POST edit, DELETE delete) and the auditLog middleware, which
// records every change under the admin's id.
//
//   GET    /?status=&userId=&all=1   checks, newest first, with name + email (latest 200; all=1 for the report)
//   POST   /:id/override { decision, note }   approve / decline, emails the member, mirrors it at Didit
//   DELETE /all?note=&confirm=DELETE%20ALL    super admins: erase every check at Didit, then delete them all
//   DELETE /:id?note=&confirm=1               erase at Didit, then delete (409 confirm_required first)
//   POST   /clear/:userId { note }            approved / in-review checks → cleared; the member must verify again
//   GET    /analytics?days=30                 totals, approval rate, by purpose / document / country, per day,
//                                             contact invitations (Admin → Identity Checks, client 12-16)
//   GET    /settings                          the switches + whether Didit is set up
//   PUT    /settings { contactsRequired?, membersRequired? }
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { fetchAll } from "../lib/fetchAll.ts";
import { diditReady, identitySwitches } from "../lib/identitySettings.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";
import { DELETE_WARNING_TEXT, deleteWarnings } from "../lib/didit.ts";
import {
  adoptClaimScan,
  eraseDiditSession,
  type IdentityRow,
  kycOnFile,
  notifyIdentityDecision,
  onApproved,
  syncDiditStatus,
} from "../lib/identity.ts";

const adminIdentity = new Hono();

const STATUSES = new Set(["pending", "approved", "declined", "in_review", "abandoned", "expired", "cleared"]);
const LIST_COLS = "id, user_id, purpose, workflow, status, didit_status, review_reason, didit_session_id, doc_type, doc_country, full_name, liveness_score, face_match_score, warnings, override_note, override_at, decided_at, created_at";

type Admin = { id: string; email: string };

/** Erase one check at Didit, then our row. Didit first: if the erase fails,
 *  our row stays, so the session id isn't lost. */
async function deleteCheck(db: ReturnType<typeof adminClient>, row: { id: string; didit_session_id: string | null }):
  Promise<{ ok: true; diditErased: boolean } | { ok: false; error: string; status: 500 | 502 }> {
  let diditErased = false;
  if (row.didit_session_id) {
    diditErased = await eraseDiditSession(row.didit_session_id);
    if (!diditErased) return { ok: false, status: 502, error: "Didit couldn't erase this check right now, so nothing was deleted. Please try again." };
    await db.from("didit_events").delete().eq("session_id", row.didit_session_id);
  }
  const { error } = await db.from("identity_verifications").delete().eq("id", row.id);
  if (error) return { ok: false, status: 500, error: error.message };
  return { ok: true, diditErased };
}

/** Typed by the admin in the Clear all dialog; checked here as well. */
const CLEAR_ALL_PHRASE = "DELETE ALL";
/** Checks erased per request, to stay well inside the function's time limit. */
const CLEAR_ALL_BATCH = 150;

// GET /admin/identity
adminIdentity.get("/", async (c) => {
  const status = c.req.query("status");
  const userId = c.req.query("userId");
  const db = adminClient();
  const query = (from: number, to: number) => {
    let q = db.from("identity_verifications").select(LIST_COLS)
      .order("created_at", { ascending: false }).order("id").range(from, to);
    if (status && STATUSES.has(status)) q = q.eq("status", status);
    if (userId) q = q.eq("user_id", userId);
    return q;
  };
  const people = new Map<string, { full_name: string | null; email: string | null }>();
  let data: { user_id: string }[];
  try {
    // The screen shows the latest 200; Reports & Downloads asks for every check.
    if (c.req.query("all") === "1") data = await fetchAll<{ user_id: string }>(query);
    else {
      const res = await query(0, 199);
      if (res.error) throw new Error(res.error.message);
      data = res.data ?? [];
    }
    // 200 ids at a time keeps the request address short enough.
    const ids = [...new Set(data.map((r) => r.user_id))];
    for (let i = 0; i < ids.length; i += 200) {
      const { data: found } = await db.from("users").select("id, full_name, email").in("id", ids.slice(i, i + 200));
      for (const p of found ?? []) people.set(p.id, p);
    }
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }

  const { count: inReview } = await db.from("identity_verifications").select("id", { count: "exact", head: true }).eq("status", "in_review");
  return c.json({
    rows: data.map((r) => ({ ...r, user_name: people.get(r.user_id)?.full_name ?? null, user_email: people.get(r.user_id)?.email ?? null })),
    counts: { in_review: inReview ?? 0 },
  });
});

// GET /admin/identity/analytics?days=30
adminIdentity.get("/analytics", async (c) => {
  const days = Math.min(365, Math.max(1, Number(c.req.query("days")) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  const db = adminClient();
  const [{ data: rows, error }, { count: allTime }, { count: approvedAllTime }, { data: events }] = await Promise.all([
    db.from("identity_verifications").select("status, purpose, workflow, doc_type, doc_country, created_at, decided_at, override_at")
      .gte("created_at", since.toISOString()).limit(20000),
    db.from("identity_verifications").select("id", { count: "exact", head: true }),
    db.from("identity_verifications").select("id", { count: "exact", head: true }).eq("status", "approved"),
    db.from("contact_invite_events").select("event, created_at").gte("created_at", since.toISOString()).limit(20000),
  ]);
  if (error) return c.json({ error: error.message }, 500);
  // Claimants' checks are kept with their claim, but Didit bills them too.
  const { count: claimChecks } = await db.from("legacy_claim_identity").select("id", { count: "exact", head: true })
    .gte("created_at", since.toISOString()).not("didit_session_id", "is", null);
  type R = { status: string; purpose: string; workflow: string; doc_type: string | null; doc_country: string | null; created_at: string; decided_at: string | null; override_at: string | null };
  const list = (rows ?? []) as R[];
  const tally = (key: (r: R) => string | null) => {
    const m = new Map<string, number>();
    for (const r of list) { const k = key(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].map(([k, n]) => ({ key: k, count: n })).sort((a, b) => b.count - a.count);
  };
  const by = (st: string) => list.filter((r) => r.status === st).length;
  const approved = by("approved"), declined = by("declined"), inReview = by("in_review");
  const decided = approved + declined;
  const times = list.filter((r) => r.decided_at && !r.override_at).map((r) => Date.parse(r.decided_at!) - Date.parse(r.created_at)).filter((ms) => ms >= 0).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] : null;

  const perDay: { date: string; started: number; approved: number; declined: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    idx.set(d, perDay.length); perDay.push({ date: d, started: 0, approved: 0, declined: 0 });
  }
  for (const r of list) {
    const i = idx.get(r.created_at.slice(0, 10)); if (i !== undefined) perDay[i].started++;
    if (r.decided_at) {
      const j = idx.get(r.decided_at.slice(0, 10));
      if (j !== undefined && r.status === "approved") perDay[j].approved++;
      if (j !== undefined && r.status === "declined") perDay[j].declined++;
    }
  }
  const ev = new Map<string, number>();
  for (const e of (events ?? []) as { event: string }[]) ev.set(e.event, (ev.get(e.event) ?? 0) + 1);
  const { count: waitingContacts } = await db.from("contacts").select("id", { count: "exact", head: true })
    .eq("verification_status", "pending").not("identity_due_at", "is", null);

  return c.json({
    days,
    totals: {
      started: list.length, approved, declined, inReview, pending: by("pending"),
      unfinished: by("abandoned") + by("expired"), cleared: by("cleared"),
      approvalRate: decided ? Math.round((approved / decided) * 1000) / 10 : null,
      medianDecisionSeconds: median === null ? null : Math.round(median / 1000),
      manualDecisions: list.filter((r) => r.override_at).length,
      allTime: allTime ?? 0, approvedAllTime: approvedAllTime ?? 0,
      // Every started session is one Didit check on the account's usage.
      diditSessions: list.filter((r) => r.workflow !== "reuse").length + (claimChecks ?? 0),
    },
    byPurpose: tally((r) => r.purpose),
    byWorkflow: tally((r) => r.workflow),
    byDocument: tally((r) => r.doc_type),
    byCountry: tally((r) => r.doc_country).slice(0, 12),
    perDay,
    contacts: {
      sent: ev.get("sent") ?? 0, accepted: ev.get("accepted") ?? 0, declined: ev.get("declined") ?? 0,
      verified: ev.get("id_verified") ?? 0, expired: ev.get("expired") ?? 0, waitingForId: waitingContacts ?? 0,
    },
  });
});

// GET /admin/identity/settings
adminIdentity.get("/settings", async (c) => {
  const sw = await identitySwitches();
  const env = (k: string) => !!(Deno.env.get(k) ?? "").trim();
  return c.json({
    ...sw,
    didit: {
      ready: diditReady(), apiKey: env("DIDIT_API_KEY"), kycWorkflow: env("DIDIT_KYC_WORKFLOW_ID"),
      biometricWorkflow: env("DIDIT_BIOMETRIC_WORKFLOW_ID"), webhookSecret: env("DIDIT_WEBHOOK_SECRET"),
      enforceRecovery: (Deno.env.get("DIDIT_ENFORCE") ?? "").trim().toLowerCase() === "true",
    },
  });
});

// PUT /admin/identity/settings { contactsRequired?, membersRequired? }
// Switching "new members" on starts from now: members who joined before are
// never asked, so nobody already using the app is suddenly locked out.
adminIdentity.put("/settings", async (c) => {
  const admin = c.get("admin" as never) as Admin;
  const body = await c.req.json().catch(() => ({})) as { contactsRequired?: unknown; membersRequired?: unknown };
  const now = new Date().toISOString();
  const rows: { key: string; value: string; updated_by: string; updated_at: string }[] = [];
  if (typeof body.contactsRequired === "boolean") rows.push({ key: "didit_contacts_required", value: String(body.contactsRequired), updated_by: admin.id, updated_at: now });
  if (typeof body.membersRequired === "boolean") {
    const before = await identitySwitches();
    rows.push({ key: "didit_members_required", value: String(body.membersRequired), updated_by: admin.id, updated_at: now });
    if (body.membersRequired && !before.membersRequired) rows.push({ key: "didit_members_since", value: now, updated_by: admin.id, updated_at: now });
  }
  if (!rows.length) return c.json({ error: "Nothing to save." }, 400);
  const { error } = await adminClient().from("admin_settings").upsert(rows, { onConflict: "key" });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, ...(await identitySwitches()) });
});

// POST /admin/identity/:id/override
adminIdentity.post("/:id/override", async (c) => {
  const id = c.req.param("id");
  const admin = c.get("admin" as never) as Admin;
  const body = await c.req.json().catch(() => ({})) as { decision?: string; note?: string };
  const decision = body.decision === "approved" || body.decision === "declined" ? body.decision : null;
  const note = String(body.note ?? "").trim().slice(0, 1000);
  if (!decision) return c.json({ error: "Choose approve or decline." }, 400);
  if (note.length < 5) return c.json({ error: "Please write a short reason (5+ characters)." }, 400);

  const db = adminClient();
  const { data: row } = await db.from("identity_verifications").select("*").eq("id", id).maybeSingle();
  if (!row) return c.json({ error: "Check not found." }, 404);
  const before = row as IdentityRow;
  const now = new Date().toISOString();
  // A selfie matched to an ID scanned inside a claim: that ID comes with it.
  if (decision === "approved" && !(await adoptClaimScan(before))) {
    return c.json({ error: "The ID this selfie was matched to has been deleted. Decline this check, and the person can scan their ID again." }, 409);
  }

  const { data: updated, error } = await db.from("identity_verifications").update({
    status: decision, override_by: admin.id, override_note: note, override_at: now, decided_at: now, updated_at: now,
  }).eq("id", id).select("*").single();
  if (error || !updated) return c.json({ error: error?.message ?? "Update failed" }, 500);

  // Approve = as if Didit had approved: open a pending Emergency Recovery grant.
  if (decision === "approved" && before.status !== "approved") await onApproved(updated as IdentityRow);

  const diditSynced = await syncDiditStatus(before, decision, note);
  let emailed = false;
  if (before.status !== decision) {
    emailed = await notifyIdentityDecision(updated as IdentityRow, decision).catch(() => false);
  }
  c.set("auditMeta" as never, { memberUserId: before.user_id, purpose: before.purpose, workflow: before.workflow, from: before.status, to: decision, note, diditSynced, emailed } as never);
  return c.json({ ok: true, row: updated, diditSynced, emailed });
});

// DELETE /admin/identity/all?note=&confirm=DELETE%20ALL
// Registered before /:id, which would otherwise take "all" as a check id.
// Super admins only, like clearing the audit log. No per-check warnings: the
// dialog states them once and the typed phrase confirms them.
adminIdentity.delete("/all", async (c) => {
  const admin = c.get("admin" as never) as AdminUser;
  if (!(admin.permissions === null || admin.role === "super_admin")) {
    return c.json({ error: "Only a super admin can clear all identity checks." }, 403);
  }
  const note = String(c.req.query("note") ?? "").trim().slice(0, 1000);
  if (note.length < 5) return c.json({ error: "Please write a short reason (5+ characters)." }, 400);
  if (c.req.query("confirm") !== CLEAR_ALL_PHRASE) return c.json({ error: `Type ${CLEAR_ALL_PHRASE} to confirm.` }, 400);

  const db = adminClient();
  const { data, error } = await db.from("identity_verifications").select("id, didit_session_id")
    .order("created_at", { ascending: true }).limit(CLEAR_ALL_BATCH);
  if (error) return c.json({ error: error.message }, 500);

  let deleted = 0, diditErased = 0, failed = 0;
  for (const row of data ?? []) {
    const r = await deleteCheck(db, row as { id: string; didit_session_id: string | null });
    if (r.ok) { deleted++; if (r.diditErased) diditErased++; } else failed++;
  }
  const { count } = await db.from("identity_verifications").select("id", { count: "exact", head: true });
  const remaining = count ?? 0;
  if (failed) console.error(`identity clear-all: ${failed} check(s) not erased at Didit; they were kept`);

  c.set("auditMeta" as never, {
    deleted: { kind: "all identity checks", name: `${deleted} check${deleted === 1 ? "" : "s"}`, email: null },
    deletedChecks: deleted, diditErased, failed, remaining, note,
  } as never);
  c.set("auditSeverity" as never, "critical" as never);
  return c.json({ ok: true, deleted, diditErased, failed, remaining });
});

// DELETE /admin/identity/:id?note=&confirm=1
adminIdentity.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const note = String(c.req.query("note") ?? "").trim().slice(0, 1000);
  const confirmed = c.req.query("confirm") === "1";
  if (note.length < 5) return c.json({ error: "Please write a short reason (5+ characters)." }, 400);

  const db = adminClient();
  const { data: found } = await db.from("identity_verifications").select("*").eq("id", id).maybeSingle();
  if (!found) return c.json({ error: "Check not found." }, 404);
  const row = found as IdentityRow;

  const warnings = deleteWarnings({ row, otherApprovedKyc: !!(await kycOnFile(row.user_id, row.id)) });
  if (warnings.length && !confirmed) {
    return c.json({ error: "Please confirm.", code: "confirm_required", warnings: warnings.map((w) => ({ code: w, message: DELETE_WARNING_TEXT[w] })) }, 409);
  }

  const res = await deleteCheck(db, row);
  if (!res.ok) return c.json({ error: res.error }, res.status);
  const diditErased = res.diditErased;

  const { data: u } = await db.from("users").select("full_name, email").eq("id", row.user_id).maybeSingle();
  c.set("auditMeta" as never, {
    deleted: { kind: "identity check", name: u?.full_name ?? null, email: u?.email ?? null },
    memberUserId: row.user_id, purpose: row.purpose, workflow: row.workflow, status: row.status, diditErased, confirmed, warnings, note,
  } as never);
  c.set("auditSeverity" as never, "warning" as never);
  return c.json({ ok: true, diditErased });
});

// POST /admin/identity/clear/:userId
adminIdentity.post("/clear/:userId", async (c) => {
  const userId = c.req.param("userId");
  const admin = c.get("admin" as never) as Admin;
  const body = await c.req.json().catch(() => ({})) as { note?: string };
  const note = String(body.note ?? "").trim().slice(0, 1000);
  if (note.length < 5) return c.json({ error: "Please write a short reason (5+ characters)." }, 400);

  const now = new Date().toISOString();
  const { data, error } = await adminClient().from("identity_verifications").update({
    status: "cleared", override_by: admin.id, override_note: note, override_at: now, updated_at: now,
  }).eq("user_id", userId).in("status", ["approved", "in_review"]).select("id");
  if (error) return c.json({ error: error.message }, 500);
  c.set("auditTargetId" as never, userId as never);
  c.set("auditMeta" as never, { memberUserId: userId, clearedChecks: data?.length ?? 0, note } as never);
  return c.json({ ok: true, clearedChecks: data?.length ?? 0 });
});

export default adminIdentity;
