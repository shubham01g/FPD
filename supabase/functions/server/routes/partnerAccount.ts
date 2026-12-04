// /account/partner — the signed-in partner's own program data (053).
//
// GET /                 the dashboard (Overview, Referrals, Payouts, Settings)
// PATCH /               the partner edits their organization / contact details
// GET /invite/:code     what an invite link is for (and whether the setup fee
//                       was waived), for the signed-in invitee only
// POST /claim           accept a WAIVED invite: the record becomes this
//                       account's active partner at once (no Checkout)
//
// Referred accounts are counted from partner_accounts (filled at signup by
// handle_new_user when a ?ref=<partner code> link was used); names are shown
// as initials only, since partners are not entitled to their referrals'
// personal details. Admin-only details (partner_admin_profile: FPD manager,
// renewal date, internal notes) are never returned here.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { linkOrigin } from "../lib/email.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";
import {
  activateInvitedPartner, orgDetailsFrom, PARTNER_SELF_FIELDS, PARTNERSHIPS_MAILBOX, pickProfile, sameEmail, sendPartnerWelcome,
} from "../lib/partners.ts";

const partnerAccount = new Hono();

const initials = (name: string | null | undefined) =>
  (name ?? "").split(/\s+/).filter(Boolean).map((p) => p[0]!.toUpperCase() + ".").join(" ") || "Member";

const PARTNER_COLUMNS =
  "id, organization_name, organization_type, legal_name, general_email, main_phone, website, street_address, city, state, zip, " +
  "contact_name, contact_title, contact_email, contact_phone, partner_code, tier, commission_rate, total_accounts, monthly_recurring, " +
  "total_earned, status, joined_at, setup_fee_waived, setup_fee_waived_at, stripe_checkout_session_id";

const monthKey = (iso: string) => iso.slice(0, 7);

partnerAccount.get("/", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const db = adminClient();
  const { data: partner, error } = await db.from("partners")
    .select(PARTNER_COLUMNS)
    .eq("user_id", user.id).neq("status", "invited").order("joined_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!partner) return c.json({ partner: null });
  const p = partner as unknown as Record<string, unknown>;

  const { data: accounts } = await db.from("partner_accounts")
    .select("plan, commission, referred_at, users:user_id(full_name, plan, plan_status)")
    .eq("partner_id", p.id).order("referred_at", { ascending: false }).limit(500);
  const { data: payouts } = await db.from("payouts")
    .select("amount, status, payout_type, billing_period, processed_at, created_at")
    .eq("recipient_user_id", user.id).eq("payout_type", "partnership").order("created_at", { ascending: false }).limit(50);

  // Monthly commission (last 6 calendar months) and the unpaid balance, from
  // the ledger (056). Reversals are negative rows, so plain sums are net.
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 5, 1);
  since.setUTCHours(0, 0, 0, 0);
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - i, 1);
    months.push(monthKey(d.toISOString()));
  }
  const byMonth: Record<string, number> = Object.fromEntries(months.map((m) => [m, 0]));
  const { data: recent } = await db.from("partner_commissions")
    .select("amount_cents, created_at").eq("partner_id", p.id).gte("created_at", since.toISOString()).limit(5000);
  for (const r of recent ?? []) {
    const m = monthKey(String(r.created_at));
    if (m in byMonth) byMonth[m] += Number(r.amount_cents ?? 0);
  }
  const { data: unpaidRows } = await db.from("partner_commissions")
    .select("amount_cents").eq("partner_id", p.id).is("payout_id", null).limit(10000);
  const unpaidCents = (unpaidRows ?? []).reduce((s, r) => s + Number(r.amount_cents ?? 0), 0);

  const referrals = (accounts ?? []).map((a) => {
    const u = a.users as { full_name?: string; plan?: string; plan_status?: string } | null;
    return { name: initials(u?.full_name), plan: u?.plan ?? a.plan, status: u?.plan_status ?? "active", referredAt: a.referred_at, commission: Number(a.commission ?? 0) };
  });
  const payoutList = payouts ?? [];
  const pendingPayouts = payoutList.filter((x) => x.status === "pending" || x.status === "processing");
  const paidTotal = payoutList.filter((x) => x.status === "paid").reduce((s, x) => s + Number(x.amount ?? 0), 0);
  const { stripe_checkout_session_id, ...rest } = p;
  return c.json({
    partner: { ...rest, setup_fee_paid: Boolean(stripe_checkout_session_id) },
    referrals,
    payouts: payoutList,
    monthly: months.map((m) => ({ month: m, amount: Math.round(byMonth[m]) / 100 })),
    stats: {
      totalAccounts: referrals.length,
      activePaid: referrals.filter((r) => r.plan !== "none" && r.status === "active").length,
      totalEarned: Number(p.total_earned ?? 0),
      monthlyEarned: Number(p.monthly_recurring ?? 0),
      // Earned, not yet in a payout.
      unpaid: Math.round(unpaidCents) / 100,
      // Payouts Final Pass Down has created and not marked paid yet.
      pendingPayout: Math.round(pendingPayouts.reduce((s, x) => s + Number(x.amount ?? 0), 0) * 100) / 100,
      paidOut: Math.round(paidTotal * 100) / 100,
    },
    mailbox: PARTNERSHIPS_MAILBOX,
  });
});

// PATCH /account/partner — the partner's Settings tab. Only their own
// organization and contact details; tier, rate, status and email stay with
// Final Pass Down.
partnerAccount.patch("/", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const { patch, error: bad } = pickProfile(body, PARTNER_SELF_FIELDS);
  if (bad) return c.json({ error: bad }, 400);
  if (!Object.keys(patch).length) return c.json({ error: "Nothing to save" }, 400);
  const { data, error } = await adminClient().from("partners").update(patch)
    .eq("user_id", user.id).in("status", ["active", "inactive"]).select(PARTNER_COLUMNS).maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "No partner account found for this sign-in" }, 404);
  const { stripe_checkout_session_id, ...rest } = data as unknown as Record<string, unknown>;
  return c.json({ partner: { ...rest, setup_fee_paid: Boolean(stripe_checkout_session_id) } });
});

const codeOf = (v: unknown) => String(v ?? "").trim().slice(0, 20).toUpperCase().replace(/[^A-Z0-9-]/g, "");

async function findInvite(code: string, email: string) {
  const { data: invite, error } = await adminClient().from("partners")
    .select("id, organization_name, organization_type, contact_email, status, setup_fee_waived")
    .eq("partner_code", code).maybeSingle();
  if (error) return { status: 500 as const, error: error.message };
  if (!invite || invite.status !== "invited") {
    return { status: 404 as const, error: "This partner invite link is no longer valid. Ask Final Pass Down for a new one." };
  }
  if (!sameEmail(invite.contact_email, email)) {
    return { status: 403 as const, error: `This invite was sent to ${invite.contact_email}. Sign in with that address to accept it.` };
  }
  return { invite };
}

// GET /account/partner/invite/:code — for the onboarding page: the org the
// invite is for and whether the setup fee was waived.
partnerAccount.get("/invite/:code", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const found = await findInvite(codeOf(c.req.param("code")), user.email ?? "");
  if (!found.invite) return c.json({ error: found.error }, found.status);
  const i = found.invite;
  return c.json({ invite: { organization_name: i.organization_name, organization_type: i.organization_type, waived: Boolean(i.setup_fee_waived) } });
});

// POST /account/partner/claim { inviteCode, org } — accept a waived invite.
partnerAccount.post("/claim", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const code = codeOf(body.inviteCode);
  if (!code) return c.json({ error: "Open the invite link from your email to activate." }, 400);
  const found = await findInvite(code, user.email ?? "");
  if (!found.invite) return c.json({ error: found.error }, found.status);
  if (!found.invite.setup_fee_waived) {
    return c.json({ error: "This invite needs the one-time setup fee. Continue to payment." }, 409);
  }
  const db = adminClient();
  const { data: existing } = await db.from("partners").select("id").eq("user_id", user.id).neq("status", "suspended").neq("status", "invited").limit(1);
  if (existing?.length) return c.json({ error: "This account is already a partner." }, 409);

  const details = orgDetailsFrom((body.org ?? {}) as Record<string, unknown>);
  if (!details.orgName || details.orgName.length < 2) return c.json({ error: "Enter your organization's name" }, 400);
  if (!details.contactEmail) details.contactEmail = user.email ?? undefined;

  try {
    const partner = await activateInvitedPartner({ code, userId: user.id, details });
    if (!partner) return c.json({ error: "This partner invite link is no longer valid. Ask Final Pass Down for a new one." }, 404);
    const welcome = await sendPartnerWelcome(String(partner.id), { origin: linkOrigin(c.req.header("origin")) });
    return c.json({ partner: { id: partner.id, partner_code: partner.partner_code, status: partner.status }, welcomeSent: welcome.sent });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Activation failed" }, 500);
  }
});

export default partnerAccount;
