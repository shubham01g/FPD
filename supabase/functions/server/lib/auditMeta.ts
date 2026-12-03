// Names what an admin delete removed, so the audit entry the auditLog
// middleware writes afterwards still says who/what it was once the row is gone.
import type { Context } from "npm:hono";

export interface DeletedThing {
  /** e.g. "admin", "affiliate", "partner", "audit entry" */
  kind: string;
  name?: string | null;
  email?: string | null;
  [extra: string]: unknown;
}

export function markDeleted(c: Context, deleted: DeletedThing, severity: "warning" | "critical" = "warning") {
  c.set("auditMeta" as never, { deleted } as never);
  c.set("auditSeverity" as never, severity as never);
}

/** Super admins (no permission set, or role super_admin) only. */
export function isSuperAdmin(c: Context): boolean {
  const actor = c.get("admin" as never) as { permissions: unknown; role?: string } | undefined;
  return !!actor && (actor.permissions === null || actor.role === "super_admin");
}
