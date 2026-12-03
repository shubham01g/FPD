// Backs AdminRoles.tsx — the admin team roster (invite, role/permission
// edits, suspend/reactivate). Gated behind the 'admin_team' module so only
// admins explicitly granted that permission (super_admin by default) can
// manage who else has admin access — see modulePermission.ts.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";
import { EMAIL_CONFIGURED, adminInviteEmail, linkOrigin, sendEmail } from "../lib/email.ts";
import { sha256Hex } from "../lib/contactLink.ts";
import { deleteUserCompletely } from "../lib/deleteUser.ts";
import { markDeleted } from "../lib/auditMeta.ts";

/* Only a SHA-256 of an invite token is stored (migration 054); the raw token
   travels once, in the email. These columns never leave the server. */
const stripSecrets = <T extends Record<string, unknown>>(row: T) => {
  const { invite_token: _t, invite_token_hash: _h, ...rest } = row;
  return rest;
};

const adminAccounts = new Hono();

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Emails the accept link (the /admin/accept page). Never throws — the invite
 *  exists either way, and the admin screen still shows the link to copy. */
async function emailInvite(origin: string | undefined, account: { id: string; name: string; email: string; role: string }, token: string, invitedBy: string): Promise<{ emailed: boolean; emailError?: string }> {
  if (!EMAIL_CONFIGURED) return { emailed: false, emailError: "Email sending is not set up" };
  try {
    await sendEmail({
      to: account.email,
      ...adminInviteEmail({
        name: account.name,
        roleLabel: account.role.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()),
        link: `${linkOrigin(origin)}/admin/accept?id=${account.id}&token=${token}`,
        invitedBy,
      }),
    });
    return { emailed: true };
  } catch (err) {
    console.error("admin invite email failed:", err);
    return { emailed: false, emailError: "The email could not be sent" };
  }
}

function canGrantSuperAdmin(actor: AdminUser): boolean {
  // Legacy accounts (permissions === null) are treated as super_admin-equivalent.
  return actor.permissions === null || actor.role === "super_admin";
}

// GET /admin/admin-accounts?status=&role=
adminAccounts.get("/", async (c) => {
  const { status, role } = c.req.query();
  let q = adminClient().from("admin_accounts").select("*").order("created_at", { ascending: false });
  if (status) q = q.eq("status", status);
  if (role) q = q.eq("role", role);

  const { data, error } = await q;
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ accounts: (data ?? []).map(stripSecrets) });
});

// POST /admin/admin-accounts — invite a new admin.
// Real email delivery isn't wired (no email provider integrated anywhere in
// this backend yet) — the invite link is returned in the response instead,
// same "not really sent" gap as other invite flows already in the app.
adminAccounts.post("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { name, email, role, notes, permissions } = body;
  const actor = c.get("admin") as AdminUser;

  if (!name || !email || !role || !Array.isArray(permissions)) {
    return c.json({ error: "'name', 'email', 'role', and 'permissions' are required" }, 400);
  }
  // Inviting sets a permission list, so a sub-admin could otherwise invite an
  // address they control with more access than they have.
  if (!canGrantSuperAdmin(actor)) {
    return c.json({ error: "Only a super admin can invite admins" }, 403);
  }

  const inviteToken = randomToken();
  const inviteExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

  const { data, error } = await adminClient()
    .from("admin_accounts")
    .insert({
      name, email, role, notes: notes ?? null, permissions,
      status: "invited",
      invited_by: actor.id,
      invite_token: null,
      invite_token_hash: await sha256Hex(inviteToken),
      invite_expires_at: inviteExpiresAt,
    })
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 500);
  const mail = await emailInvite(c.req.header("origin"), data, inviteToken, actor.email);
  return c.json({ account: stripSecrets(data), inviteToken, ...mail }, 201);
});

// PATCH /admin/admin-accounts/:id — role/permission changes, status changes, notes.
adminAccounts.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const actor = c.get("admin") as AdminUser;

  const allowed = ["role", "status", "permissions", "notes"] as const;
  const patch: Record<string, unknown> = {};
  for (const key of allowed) if (key in body) patch[key] = body[key];

  if (Object.keys(patch).length === 0) {
    return c.json({ error: "No updatable fields provided" }, 400);
  }
  const { data: target } = await adminClient().from("admin_accounts").select("email, role").eq("id", id).maybeSingle();
  if (!target) return c.json({ error: "Admin account not found" }, 404);
  const isSelf = target.email === actor.email;
  const isSuper = canGrantSuperAdmin(actor);

  // Role and permissions decide what an admin can reach, so only a super admin
  // changes them, and never on their own account.
  if (("role" in patch || "permissions" in patch) && !isSuper) {
    return c.json({ error: "Only a super admin can change roles or permissions" }, 403);
  }
  if (("role" in patch || "permissions" in patch) && isSelf) {
    return c.json({ error: "You can't change your own role or permissions" }, 400);
  }
  // A sub-admin must not be able to suspend or edit a super admin.
  if (target.role === "super_admin" && !isSuper) {
    return c.json({ error: "Only a super admin can change a super admin's account" }, 403);
  }
  // Suspending yourself locks you out of the portal with no way back in.
  if (patch.status === "suspended" && isSelf) {
    return c.json({ error: "You can't suspend your own admin account" }, 400);
  }

  const { data, error } = await adminClient().from("admin_accounts").update(patch).eq("id", id).select().maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Admin account not found" }, 404);
  return c.json({ account: data });
});

// DELETE /admin/admin-accounts/:id — remove a team member entirely.
// 1. users.is_admin goes false FIRST: requireAdmin treats an is_admin account
//    with no admin_accounts row as an unrestricted super admin, so the row
//    must never be gone while the flag is still on.
// 2. The admin_accounts row is deleted.
// 3. "Smart delete": the sign-in is deleted too, unless the person pays for
//    their own vault. If that can't be checked, the sign-in is kept. An account
//    that only shares the row's email and never had admin access is kept too.
// A sub-admin can't delete a super admin, so the actor of any super-admin
// delete is itself a super admin: the last super admin can never be removed.
adminAccounts.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const actor = c.get("admin" as never) as AdminUser;
  const db = adminClient();

  const { data: target, error: targetErr } = await db
    .from("admin_accounts").select("id, name, email, role, status, user_id").eq("id", id).maybeSingle();
  if (targetErr) return c.json({ error: targetErr.message }, 500);
  if (!target) return c.json({ error: "Admin account not found" }, 404);

  const isSelf = target.user_id === actor.id || String(target.email).toLowerCase() === actor.email.toLowerCase();
  if (isSelf) return c.json({ error: "You can't delete your own admin account" }, 400);
  if (target.role === "super_admin" && !canGrantSuperAdmin(actor)) {
    return c.json({ error: "Only a super admin can delete a super admin" }, 403);
  }

  // The sign-in this admin row belongs to. A pending invite has none yet.
  let userId: string | null = target.user_id ?? null;
  if (!userId && target.status !== "invited") {
    // _ and % are LIKE wildcards. A failed lookup must stop here: deleting the
    // row while is_admin is still on would make this person a super admin.
    const { data: u, error } = await db.from("users").select("id")
      .ilike("email", String(target.email).replace(/[\\%_]/g, "\\$&")).maybeSingle();
    if (error) return c.json({ error: `Could not find their sign-in: ${error.message}` }, 500);
    userId = u?.id ?? null;
  }

  let isAdminLogin = !!target.user_id;
  if (userId) {
    const { data: cleared, error } = await db.from("users").update({ is_admin: false })
      .eq("id", userId).eq("is_admin", true).select("id");
    if (error) return c.json({ error: `Could not remove admin access: ${error.message}` }, 500);
    if (cleared?.length) isAdminLogin = true;
  }
  const { error: delErr } = await db.from("admin_accounts").delete().eq("id", id);
  if (delErr) return c.json({ error: delErr.message }, 500);

  let loginDeleted = false;
  let loginKeptReason: string | null = null;
  if (userId) {
    const { data: liveSubs, error: subsErr } = await db.from("subscriptions").select("id")
      .eq("user_id", userId).in("status", ["active", "trialing", "past_due"]);
    const paying = (liveSubs ?? []).some((s) => !String(s.id).startsWith("comp_"));
    if (!isAdminLogin) {
      loginKeptReason = "The account with this email is a member account without admin access, so it was kept.";
    } else if (subsErr) {
      loginKeptReason = `Their sign-in was kept: could not check for a paid membership (${subsErr.message}).`;
    } else if (paying) {
      loginKeptReason = "They also have a paid membership, so their member account was kept.";
    } else {
      // The admin row is already gone, so a throw here must not skip the audit entry.
      try {
        const result = await deleteUserCompletely(userId, actor.id);
        if (result.ok) loginDeleted = true;
        else loginKeptReason = `Their sign-in was kept: ${result.error}`;
      } catch (err) {
        loginKeptReason = `Their sign-in may not be fully deleted: ${err instanceof Error ? err.message : err}`;
      }
    }
  }

  markDeleted(c, { kind: "admin", name: target.name, email: target.email, role: target.role, loginDeleted });
  return c.json({ deleted: true, loginDeleted, loginKeptReason });
});

// POST /admin/admin-accounts/:id/resend-invite — new token + expiry.
// Only for an invite that hasn't been accepted: resending flips the row back
// to "invited", which requireAdmin refuses, so on an active admin it was a
// one-click lock-out that any admin_team member could aim at a super admin.
adminAccounts.post("/:id/resend-invite", async (c) => {
  const id = c.req.param("id");
  const actor = c.get("admin" as never) as AdminUser;
  if (!canGrantSuperAdmin(actor)) {
    return c.json({ error: "Only a super admin can resend admin invites" }, 403);
  }
  const { data: target, error: targetErr } = await adminClient()
    .from("admin_accounts").select("email, status, user_id").eq("id", id).maybeSingle();
  if (targetErr) return c.json({ error: targetErr.message }, 500);
  if (!target) return c.json({ error: "Admin account not found" }, 404);
  if (target.user_id === actor.id || String(target.email).toLowerCase() === actor.email.toLowerCase()) {
    return c.json({ error: "You can't resend your own invite" }, 400);
  }
  if (target.status !== "invited") {
    return c.json({ error: "This admin has already accepted their invite. Resending only applies to pending invites." }, 409);
  }
  const inviteToken = randomToken();
  const inviteExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

  const { data, error } = await adminClient()
    .from("admin_accounts")
    .update({ invite_token: null, invite_token_hash: await sha256Hex(inviteToken), invite_expires_at: inviteExpiresAt, status: "invited" })
    .eq("id", id)
    .select()
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Admin account not found" }, 404);
  const mail = await emailInvite(c.req.header("origin"), data, inviteToken, (c.get("admin") as AdminUser).email);
  return c.json({ account: stripSecrets(data), inviteToken, ...mail });
});

export default adminAccounts;
