// Admin side of the Didit identity checks (DIDIT-PLAYBOOK.md §6.7, §6.8).
// Mounted at /admin/identity behind requireAdmin (which enforces the admin's
// own 2FA), the module gate in index.tsx (verification or legacy_management:
// GET view, POST edit, DELETE delete) and the auditLog middleware, which
// records every change under the admin's id.
//
//   GET    /?status=&userId=         checks, newest first, with name + email
//   POST   /:id/override { decision, note }   approve / decline, emails the member, mirrors it at Didit
//   DELETE /:id?note=&confirm=1               erase at Didit, then delete (409 confirm_required first)
//   POST   /clear/:userId { note }            approved / in-review checks → cleared; the member must verify again
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { DELETE_WARNING_TEXT, deleteWarnings } from "../lib/didit.ts";
import {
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

// GET /admin/identity
adminIdentity.get("/", async (c) => {
  const status = c.req.query("status");
  const userId = c.req.query("userId");
  const db = adminClient();
  let q = db.from("identity_verifications").select(LIST_COLS).order("created_at", { ascending: false }).limit(200);
  if (status && STATUSES.has(status)) q = q.eq("status", status);
  if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q;
  if (error) return c.json({ error: error.message }, 500);

  const ids = [...new Set((data ?? []).map((r) => r.user_id))];
  const { data: people } = ids.length
    ? await db.from("users").select("id, full_name, email").in("id", ids)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));

  const { count: inReview } = await db.from("identity_verifications").select("id", { count: "exact", head: true }).eq("status", "in_review");
  return c.json({
    rows: (data ?? []).map((r) => ({ ...r, user_name: byId.get(r.user_id)?.full_name ?? null, user_email: byId.get(r.user_id)?.email ?? null })),
    counts: { in_review: inReview ?? 0 },
  });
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

  // Didit first: if the erase fails, keep our row so the session id isn't lost.
  let diditErased = false;
  if (row.didit_session_id) {
    diditErased = await eraseDiditSession(row.didit_session_id);
    if (!diditErased) return c.json({ error: "Didit couldn't erase this check right now, so nothing was deleted. Please try again." }, 502);
    await db.from("didit_events").delete().eq("session_id", row.didit_session_id);
  }
  const { error } = await db.from("identity_verifications").delete().eq("id", id);
  if (error) return c.json({ error: error.message }, 500);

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
