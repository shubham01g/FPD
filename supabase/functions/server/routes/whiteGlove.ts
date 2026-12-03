import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { isLivemode, stripe, stripeMode } from "../lib/stripe.ts";
import { billingPaused } from "../lib/billingConfig.ts";
import { CatalogError, productPrice } from "../lib/billing/catalog.ts";
import { findCustomer } from "../lib/billing/customers.ts";
import { chargeWgSession } from "../lib/wgBilling.ts";
import { liveSubscriptionRow } from "../lib/billing/planChange.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";
import { markDeleted } from "../lib/auditMeta.ts";

const whiteGlove = new Hono();

// GET /admin/white-glove/user-search?q= — find an account to enrol. Only the
// fields the enrol dialog shows; deceased accounts and admins are left out.
whiteGlove.get("/user-search", async (c) => {
  const term = (c.req.query("q") ?? "").replace(/[^\p{L}\p{N}@.+\-' ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  if (term.length < 2) return c.json({ users: [] });
  const { data, error } = await adminClient().from("users")
    .select("id, full_name, email, plan, white_glove")
    .or(`email.ilike.*${term}*,full_name.ilike.*${term}*`)
    .is("deceased_at", null).eq("is_admin", false)
    .order("created_at", { ascending: false }).limit(10);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ users: data ?? [] });
});

// GET /admin/white-glove/clients
whiteGlove.get("/clients", async (c) => {
  const { data, error } = await adminClient()
    .from("wg_clients")
    .select("*, users(full_name, email, phone, plan, subscription_waived), concierge_employees(id, name), wg_sessions(*)")
    .order("intake_date", { ascending: false });

  if (error) return c.json({ error: error.message }, 500);
  return c.json({ clients: data });
});

// POST /admin/white-glove/clients — enrolls an EXISTING user account (there's
// no name/email column on wg_clients; it's keyed to a real users.id).
whiteGlove.post("/clients", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { userId, specialistId, reason, notes, subscriptionWaived } = body;

  if (!userId) return c.json({ error: "userId is required" }, 400);

  const db = adminClient();
  const { data: existing } = await db.from("wg_clients").select("id").eq("user_id", userId).maybeSingle();
  if (existing) return c.json({ error: "This user is already enrolled in White Glove" }, 409);

  // "Waive subscription fee" is a real comped plan (the same comp_<id> row
  // Admin → User billing → Comp makes), so it needs the same permission.
  // Checked before anything is written.
  let compPlan: string | null = null;
  if (subscriptionWaived) {
    const admin = c.get("admin" as never) as AdminUser;
    const canComp = admin.permissions === null || admin.role === "super_admin"
      || Boolean(admin.permissions.find((p) => p.module === "subscription")?.canEdit);
    if (!canComp) {
      return c.json({ error: "Waiving the subscription comps a plan, which needs Subscription edit access. Enrol without the waiver, or ask an admin who has it." }, 403);
    }
    const live = await liveSubscriptionRow(userId, "plan");
    if (live && !live.id.startsWith("comp_")) {
      return c.json({ error: "This account pays for a plan. Use Refund & end in User billing before waiving it." }, 409);
    }
    const { data: u } = await db.from("users").select("plan").eq("id", userId).maybeSingle();
    const { data: plan } = await db.from("subscription_plans").select("id, billable, is_active").eq("id", u?.plan ?? "").maybeSingle();
    compPlan = plan?.billable && plan.is_active ? plan.id : "foundation";
  }

  const { data, error } = await db
    .from("wg_clients")
    .insert({ user_id: userId, specialist_id: specialistId || null, reason: reason || null, notes: notes || null })
    .select("*, users(full_name, email, phone, plan, subscription_waived), concierge_employees(id, name), wg_sessions(*)")
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);

  const { error: flagError } = await db.from("users")
    .update({ white_glove: true, ...(compPlan ? { subscription_waived: true, waive_reason: "White Glove enrolment" } : {}) })
    .eq("id", userId);
  if (flagError) return c.json({ error: `Enrolled, but the account flag failed: ${flagError.message}` }, 500);

  if (compPlan) {
    const admin = c.get("admin" as never) as AdminUser;
    const { error: compError } = await db.rpc("provision_subscription", { p: {
      id: `comp_${userId}`, user_id: userId, product_line: "plan", plan_id: compPlan, status: "active",
      canceled_at: null, ended_at: null, comp_reason: "White Glove enrolment", comp_granted_by: admin.email,
    } });
    if (compError) return c.json({ error: `Enrolled, but the plan waiver failed: ${compError.message}` }, 500);
  }

  return c.json({ client: data }, 201);
});

// PATCH /admin/white-glove/clients/:id
whiteGlove.patch("/clients/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const allowed = ["status", "completion_pct", "notes", "specialist_id", "next_session_at"] as const;
  const patch: Record<string, unknown> = {};
  for (const key of allowed) if (key in body) patch[key] = body[key];
  if (patch.status === "completed") patch.completed_at = new Date().toISOString();

  if (Object.keys(patch).length === 0) {
    return c.json({ error: "No updatable fields provided" }, 400);
  }

  const { data, error } = await adminClient()
    .from("wg_clients")
    .update(patch)
    .eq("id", id)
    .select("*, users(full_name, email, phone, plan, subscription_waived), concierge_employees(id, name), wg_sessions(*)")
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Client not found" }, 404);
  return c.json({ client: data });
});

// DELETE /admin/white-glove/clients/:id — takes the person out of White Glove
// (the reverse of POST /clients): the wg_clients row and its scheduled
// sessions go, users.white_glove goes false, and a plan waiver that the
// enrolment itself created ("White Glove enrolment") is ended. Billed sessions
// (wg_session_billing) and signed waivers are kept: they are money and legal
// records. The member account stays; deleting it is DELETE /admin/users/:id.
whiteGlove.delete("/clients/:id", async (c) => {
  const id = c.req.param("id");
  const db = adminClient();
  const { data: client, error: findErr } = await db
    .from("wg_clients").select("id, user_id, users(full_name, email, waive_reason)").eq("id", id).maybeSingle();
  if (findErr) return c.json({ error: findErr.message }, 500);
  if (!client) return c.json({ error: "Client not found" }, 404);
  const user = (Array.isArray(client.users) ? client.users[0] : client.users) as { full_name?: string; email?: string; waive_reason?: string | null } | null;

  // The wg_clients row goes last: if an earlier step fails, the client is still
  // listed and Remove can simply be pressed again.
  const enrolmentWaiver = user?.waive_reason === "White Glove enrolment";
  const { error: flagErr } = await db.from("users")
    .update({ white_glove: false, ...(enrolmentWaiver ? { subscription_waived: false, waive_reason: null } : {}) })
    .eq("id", client.user_id);
  if (flagErr) return c.json({ error: `Not removed: the account flag failed: ${flagErr.message}` }, 500);

  let waiverEnded = false;
  const { data: comp, error: compFindErr } = await db.from("subscriptions").select("*").eq("id", `comp_${client.user_id}`).maybeSingle();
  if (compFindErr) return c.json({ error: `Not removed: could not read the plan waiver: ${compFindErr.message}` }, 500);
  if (comp && comp.status === "active" && comp.comp_reason === "White Glove enrolment") {
    const now = new Date().toISOString();
    const { error: compErr } = await db.rpc("provision_subscription", { p: { ...comp, status: "canceled", canceled_at: now, ended_at: now } });
    if (compErr) return c.json({ error: `Not removed: the plan waiver could not be ended: ${compErr.message}` }, 500);
    waiverEnded = true;
  }

  const { error: delErr } = await db.from("wg_clients").delete().eq("id", id);
  if (delErr) return c.json({ error: delErr.message }, 500);

  markDeleted(c, { kind: "White Glove client", name: user?.full_name ?? null, email: user?.email ?? null, waiverEnded });
  c.set("auditTargetId" as never, client.user_id as never);
  return c.json({ removed: true, waiverEnded });
});

// ── Session billing ─────────────────────────────────────────────────────
// The client's card was saved when they paid the White Glove setup fee
// (with consent to per-session charges). A session is billed in 30-minute
// blocks, rounded up, at the catalog's wg_session_block price, as an invoice
// charged to that card. The webhook marks the row charged or failed.

// GET /admin/white-glove/clients/:id/billing — card on file and session charges.
whiteGlove.get("/clients/:id/billing", async (c) => {
  const db = adminClient();
  const { data: client } = await db.from("wg_clients").select("user_id").eq("id", c.req.param("id")).maybeSingle();
  if (!client?.user_id) return c.json({ error: "Client not found" }, 404);
  const [{ data: card }, { data: sessions }] = await Promise.all([
    db.from("wg_payment_methods").select("card_brand, card_last4, card_expiry, livemode, updated_at").eq("user_id", client.user_id).maybeSingle(),
    db.from("wg_session_billing").select("*").eq("client_user_id", client.user_id).order("started_at", { ascending: false }).limit(50),
  ]);
  return c.json({ card: card && card.livemode === isLivemode() ? card : null, sessions: sessions ?? [] });
});

// POST /admin/white-glove/clients/:id/charge-session
//   { sessionKey (uuid, one per session), startedAt, endedAt, sessionType, notes? }
// Charging the same sessionKey twice returns the first charge.
// GET /admin/white-glove/waivers — every authorization waiver (migration 051).
// Waivers are sent by the specialist from the Concierge Portal and signed by
// the client at /waiver/:token; this is the read-only admin view.
whiteGlove.get("/waivers", async (c) => {
  const { data, error } = await adminClient().from("wg_waivers")
    .select("id, status, sent_at, signed_at, signed_name, signer_ip, specialist_name, authorized_scope, expires_at, users:client_user_id(full_name, email)")
    .order("sent_at", { ascending: false }).limit(500);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ waivers: data ?? [] });
});

whiteGlove.post("/clients/:id/charge-session", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const admin = c.get("admin" as never) as { email?: string } | undefined;
  const r = await chargeWgSession({
    wgClientId: c.req.param("id"), sessionKey: body.sessionKey, startedAt: body.startedAt, endedAt: body.endedAt,
    sessionType: body.sessionType, notes: body.notes ?? null, chargedBy: admin?.email ?? null,
  });
  return c.json(r.body, r.status as 200);
});

export default whiteGlove;
