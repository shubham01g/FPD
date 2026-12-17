import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { markDeleted } from "../lib/auditMeta.ts";
import { isLivemode } from "../lib/stripe.ts";
import { EMAIL_CONFIGURED, linkOrigin, noticeEmail, sendEmail } from "../lib/email.ts";
import { PARTNER_ADMIN_FIELDS, pickProfile, sendPartnerWelcome } from "../lib/partners.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";

const partnerships = new Hono();

type AdminProfile = {
  partner_id: string; fpd_manager: string | null; renewal_date: string | null; internal_notes: string | null;
  setup_fee_waived_by: string | null; setup_fee_waive_reason: string | null;
};

// GET /admin/partnerships?status= — each partner carries its admin-only
// profile (`admin`: FPD manager, renewal date, internal notes, who waived the
// setup fee) from partner_admin_profile, which partners can never read.
partnerships.get("/", async (c) => {
  const status = c.req.query("status");
  const db = adminClient();
  let q = db
    .from("partners")
    .select("*")
    .order("total_earned", { ascending: false });

  if (status) q = q.eq("status", status);

  const { data, error } = await q;
  if (error) return c.json({ error: error.message }, 500);
  const rows = data ?? [];
  const ids = rows.map((p) => p.id as string);
  let profiles: AdminProfile[] = [];
  if (ids.length) {
    const res = await db.from("partner_admin_profile").select("*").in("partner_id", ids);
    if (res.error) return c.json({ error: res.error.message }, 500);
    profiles = (res.data ?? []) as AdminProfile[];
  }
  const byId = new Map(profiles.map((p) => [p.partner_id, p]));
  const waiverIds = [...new Set(profiles.map((p) => p.setup_fee_waived_by).filter(Boolean))] as string[];
  let nameOf = new Map<string, string>();
  if (waiverIds.length) {
    const { data: waivers } = await db.from("users").select("id, full_name, email").in("id", waiverIds);
    nameOf = new Map((waivers ?? []).map((u) => [u.id as string, String(u.full_name || u.email)]));
  }
  return c.json({
    partners: rows.map((p) => {
      const a = byId.get(p.id as string);
      return {
        ...p,
        admin: {
          fpd_manager: a?.fpd_manager ?? null, renewal_date: a?.renewal_date ?? null, internal_notes: a?.internal_notes ?? null,
          setup_fee_waive_reason: a?.setup_fee_waive_reason ?? null,
          setup_fee_waived_by_name: a?.setup_fee_waived_by ? nameOf.get(a.setup_fee_waived_by) ?? null : null,
        },
      };
    }),
  });
});

// POST /admin/partnerships — invite a prospective referral partner: creates
// an 'invited' partner record and emails the contact their onboarding link
// (/partner?ref=<code>) with the admin's note. If email isn't configured or
// fails, the record still stands and the response says emailed:false so the
// admin copies the link instead.
//
// waiveSetupFee: the admin waives the $599 setup fee. The partner then only
// confirms their details on that link and their dashboard opens at once
// (POST /account/partner/claim); Checkout refuses a waived invite.
partnerships.post("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { organizationName, organizationType, contactEmail, contactName, note } = body;
  const waive = body.waiveSetupFee === true;
  const waiveReason = String(body.waiveReason ?? "").trim().slice(0, 500) || null;

  if (!organizationName?.trim() || !contactEmail?.trim()) {
    return c.json({ error: "Organization name and contact email are required" }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contactEmail).trim())) {
    return c.json({ error: "Enter a valid recipient email" }, 400);
  }

  const db = adminClient();
  const admin = c.get("admin" as never) as AdminUser | undefined;
  const slug = organizationName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 12) || "PARTNER";
  const partnerCode = `${slug}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const now = new Date().toISOString();

  const { data, error } = await db
    .from("partners")
    .insert({
      organization_name: String(organizationName).trim().slice(0, 200),
      organization_type: organizationType || "other",
      // The person's name is asked for on the onboarding form; until then
      // there is none (the org name used to be copied in here).
      contact_name: String(contactName ?? "").trim().slice(0, 200),
      contact_email: String(contactEmail).trim(),
      partner_code: partnerCode,
      status: "invited",
      invite_note: note || null,
      setup_fee_waived: waive,
      setup_fee_waived_at: waive ? now : null,
    })
    .select()
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  if (waive && data) {
    const { error: wErr } = await db.from("partner_admin_profile").upsert({
      partner_id: data.id, setup_fee_waived_by: admin?.id ?? null, setup_fee_waive_reason: waiveReason, updated_at: now,
    }, { onConflict: "partner_id" });
    if (wErr) console.error("partner waiver note failed:", wErr.message);
  }

  let emailed = false;
  if (EMAIL_CONFIGURED && data) {
    const link = `${linkOrigin(c.req.header("origin"))}/partner?ref=${encodeURIComponent(partnerCode)}`;
    const paragraphs = [
      `You're invited to join the Final Pass Down Partner Program on behalf of ${String(organizationName).trim()}.`,
      ...(note?.trim() ? [String(note).trim().slice(0, 2000)] : []),
      waive
        ? "Your one-time setup fee has been waived. Open the link below and confirm your organization's details. We'll then email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account."
        : "Open the link below to see how the program works, confirm your organization's details and pay the one-time setup fee. As soon as it's paid we'll email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account.",
    ];
    try {
      await sendEmail({
        to: String(contactEmail).trim(),
        ...noticeEmail({
          name: "", heading: "Your Partner Program invitation", paragraphs,
          button: { href: link, label: "Open my invitation" }, category: "partner_invite",
          replyTo: "partnerships@finalpassdown.com",
        }),
      });
      emailed = true;
    } catch (err) {
      console.error("partner invite email failed:", err);
    }
  }
  return c.json({ partner: data, emailed }, 201);
});

function monthKey(iso: string): string {
  return iso.slice(0, 7); // "YYYY-MM"
}

// GET /admin/partnerships/mrr-trend — last 6 months of succeeded subscription
// revenue from users who were referred through ANY partner (partner_accounts),
// for the Partnership MRR Growth chart. Real, derived from `payments` — there
// is no separate revenue-history table, but this doesn't need one.
partnerships.get("/mrr-trend", async (c) => {
  const db = adminClient();
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  const since = sixMonthsAgo.toISOString();

  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    months.push(monthKey(d.toISOString()));
  }
  const byMonth: Record<string, number> = {};
  for (const m of months) byMonth[m] = 0;

  const { data: accounts, error: accountsErr } = await db.from("partner_accounts").select("user_id");
  if (accountsErr) return c.json({ error: accountsErr.message }, 500);
  const referredUserIds = [...new Set((accounts ?? []).map((a) => a.user_id as string))];

  if (referredUserIds.length > 0) {
    const { data: payments, error: paymentsErr } = await db
      .from("payments")
      .select("amount_usd, type, status, created_at, user_id")
      .eq("status", "succeeded")
      .eq("livemode", isLivemode())
      .in("type", ["subscription", "upgrade"])
      .in("user_id", referredUserIds)
      .gte("created_at", since);

    if (paymentsErr) return c.json({ error: paymentsErr.message }, 500);
    for (const p of payments ?? []) {
      const m = monthKey(p.created_at);
      if (m in byMonth) byMonth[m] += Number(p.amount_usd);
    }
  }

  return c.json({ trend: months.map((m) => ({ month: m, mrr: Math.round(byMonth[m] * 100) / 100 })) });
});

// GET /admin/partnerships/:id/accounts
partnerships.get("/:id/accounts", async (c) => {
  const id = c.req.param("id");
  const { data, error } = await adminClient()
    .from("partner_accounts")
    .select("*, users(email, full_name)")
    .eq("partner_id", id)
    .order("referred_at", { ascending: false });

  if (error) return c.json({ error: error.message }, 500);
  return c.json({ accounts: data });
});

// PATCH /admin/partnerships/:id — the Edit Organization window: profile
// fields, tier / commission / status, the admin-only details
// (partner_admin_profile) and the setup-fee waiver (only while 'invited').
partnerships.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const db = adminClient();
  const admin = c.get("admin" as never) as AdminUser | undefined;
  const { data: current, error: findErr } = await db.from("partners")
    .select("id, status, user_id, setup_fee_waived").eq("id", id).maybeSingle();
  if (findErr) return c.json({ error: findErr.message }, 500);
  if (!current) return c.json({ error: "Partner not found" }, 404);

  const { patch, error: profileErr } = pickProfile(body, PARTNER_ADMIN_FIELDS);
  if (profileErr) return c.json({ error: profileErr }, 400);
  const update: Record<string, unknown> = { ...patch };

  if ("tier" in body) {
    const tier = Number(body.tier);
    if (![1, 2, 3].includes(tier)) return c.json({ error: "Tier must be 1, 2 or 3" }, 400);
    update.tier = tier;
  }
  if ("commission_rate" in body) {
    const rate = Number(body.commission_rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) return c.json({ error: "Commission rate must be between 0 and 1 (0.25 = 25%)" }, 400);
    update.commission_rate = rate;
  }
  if ("status" in body) {
    const status = String(body.status);
    if (!["active", "inactive", "suspended"].includes(status)) return c.json({ error: "Unknown status" }, 400);
    // An invite becomes active only when the partner claims it (pays, or
    // accepts a waived invite). Activating it here left a partner with no
    // sign-in and broke their invite link.
    if (status === "active" && !current.user_id) {
      return c.json({ error: "This partner hasn't accepted the invite yet. It activates when they sign up through their link (waive the setup fee to let them in without paying)." }, 409);
    }
    update.status = status;
  }

  const now = new Date().toISOString();
  let waiverChange: boolean | null = null;
  if ("setup_fee_waived" in body) {
    const want = body.setup_fee_waived === true;
    if (want !== Boolean(current.setup_fee_waived)) {
      if (current.status !== "invited") return c.json({ error: "The setup fee can only be waived before the partner has signed up." }, 409);
      update.setup_fee_waived = want;
      update.setup_fee_waived_at = want ? now : null;
      waiverChange = want;
    }
  }

  const adminPatch: Record<string, unknown> = {};
  if ("fpd_manager" in body) adminPatch.fpd_manager = String(body.fpd_manager ?? "").trim().slice(0, 120) || null;
  if ("internal_notes" in body) adminPatch.internal_notes = String(body.internal_notes ?? "").trim().slice(0, 5000) || null;
  if ("renewal_date" in body) {
    const d = String(body.renewal_date ?? "").trim();
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return c.json({ error: "Renewal date must be a date (YYYY-MM-DD)" }, 400);
    adminPatch.renewal_date = d || null;
  }
  if (waiverChange !== null) {
    adminPatch.setup_fee_waived_by = waiverChange ? admin?.id ?? null : null;
    adminPatch.setup_fee_waive_reason = waiverChange ? String(body.waive_reason ?? "").trim().slice(0, 500) || null : null;
  }

  if (Object.keys(update).length === 0 && Object.keys(adminPatch).length === 0) {
    return c.json({ error: "No updatable fields provided" }, 400);
  }

  let data: Record<string, unknown> | null = null;
  if (Object.keys(update).length) {
    let q = db.from("partners").update(update).eq("id", id);
    // The waiver only changes while the record is still an invite.
    if (waiverChange !== null) q = q.eq("status", "invited");
    const res = await q.select().maybeSingle();
    if (res.error) return c.json({ error: res.error.message }, 500);
    if (!res.data) return c.json({ error: "The partner changed meanwhile. Reload and try again." }, 409);
    data = res.data;
  }
  if (Object.keys(adminPatch).length) {
    const { error } = await db.from("partner_admin_profile")
      .upsert({ partner_id: id, ...adminPatch, updated_at: now }, { onConflict: "partner_id" });
    if (error) return c.json({ error: error.message }, 500);
  }
  return c.json({ partner: data ?? current });
});

// POST /admin/partnerships/:id/welcome — sends the partner's welcome email
// (dashboard link) again.
partnerships.post("/:id/welcome", async (c) => {
  const result = await sendPartnerWelcome(c.req.param("id"), { origin: linkOrigin(c.req.header("origin")), force: true });
  if (!result.sent) return c.json({ error: result.reason ?? "The email wasn't sent" }, 409);
  return c.json({ sent: true });
});

// DELETE /admin/partnerships/:id — removes the partner. Its referred-account
// links and Enterprise API keys go with it (so the keys stop working at once);
// commission rows and payouts are kept for accounting, and any white-label
// config is unlinked rather than deleted (migration 20261203120001). The
// contact's own FPD member account is not touched.
partnerships.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const db = adminClient();
  const { data: partner, error: findErr } = await db
    .from("partners").select("id, organization_name, contact_email").eq("id", id).maybeSingle();
  if (findErr) return c.json({ error: findErr.message }, 500);
  if (!partner) return c.json({ error: "Partner not found" }, 404);

  const { count: keptCommissions } = await db
    .from("partner_commissions").select("id", { count: "exact", head: true }).eq("partner_id", id);
  const { error } = await db.from("partners").delete().eq("id", id);
  if (error) return c.json({ error: error.message }, 500);

  markDeleted(c, { kind: "partner", name: partner.organization_name, email: partner.contact_email, keptCommissions: keptCommissions ?? 0 });
  return c.json({ deleted: true, keptCommissions: keptCommissions ?? 0 });
});

export default partnerships;
