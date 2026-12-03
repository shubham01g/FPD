import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";
import { markDeleted } from "../lib/auditMeta.ts";

const audit = new Hono();

// GET /admin/audit?actorId=&severity=&targetType=&targetId=&page=&pageSize=
// Populated automatically by the auditLog middleware on every mutating /admin/* request.
audit.get("/", async (c) => {
  const { actorId, severity, targetType, targetId } = c.req.query();
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const pageSize = Math.min(200, Number(c.req.query("pageSize") ?? 50));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = adminClient()
    .from("audit_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (actorId) q = q.eq("actor_id", actorId);
  if (severity) q = q.eq("severity", severity);
  if (targetType) q = q.eq("target_type", targetType);
  // One account's history: /admin/users/:id, /admin/user-billing/:id, ... all
  // record that id as target_id.
  if (targetId) q = q.eq("target_id", targetId);

  const { data, error, count } = await q;
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ logs: data, total: count, page, pageSize });
});

// DELETE /admin/audit[?before=ISO] — wipes every entry, or only the entries
// older than `before`. Super admins only: the log is the record of what admins
// did, so an admin whose role merely has "delete" on the audit module must not
// be able to erase their own tracks. The auditLog middleware runs after this
// handler, so the clear itself is the first entry in the fresh log.
audit.delete("/", async (c) => {
  const actor = c.get("admin" as never) as AdminUser;
  if (!(actor.permissions === null || actor.role === "super_admin")) {
    return c.json({ error: "Only a super admin can clear the audit log" }, 403);
  }
  const before = c.req.query("before");
  if (before && Number.isNaN(Date.parse(before))) return c.json({ error: "'before' must be a date" }, 400);

  // PostgREST refuses an unfiltered delete; this filter matches every row.
  let q = adminClient().from("audit_logs").delete({ count: "exact" }).not("id", "is", null);
  if (before) q = q.lt("created_at", new Date(before).toISOString());
  const { error, count } = await q;
  if (error) return c.json({ error: error.message }, 500);
  markDeleted(c, { kind: "audit log", name: before ? `entries before ${before}` : "all entries", count: count ?? 0 });
  return c.json({ cleared: count ?? 0 });
});

// DELETE /admin/audit/:id — one entry. Super admins only, as above; the
// removal is itself logged, naming the entry that was removed.
audit.delete("/:id", async (c) => {
  const actor = c.get("admin" as never) as AdminUser;
  if (!(actor.permissions === null || actor.role === "super_admin")) {
    return c.json({ error: "Only a super admin can delete audit entries" }, 403);
  }
  const id = c.req.param("id");
  const { data, error } = await adminClient().from("audit_logs").delete().eq("id", id).select("action, actor_email, created_at").maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Audit entry not found" }, 404);
  markDeleted(c, { kind: "audit entry", name: data.action, email: data.actor_email, at: data.created_at });
  return c.json({ deleted: true });
});

export default audit;
