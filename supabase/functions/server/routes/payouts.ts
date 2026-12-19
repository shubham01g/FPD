import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { isLivemode, stripe, stripeMode } from "../lib/stripe.ts";
import { clearConnectFailure, connectNotEnabled, connectStatus, refreshPayoutAccount } from "../lib/payoutAccounts.ts";

const payouts = new Hono();

// GET /admin/payouts/connect-status — whether affiliates and partners can
// connect a bank (Stripe Connect), with Stripe's reason if not (client 12-19,
// items 23–24).
payouts.get("/connect-status", async (c) => {
  try {
    return c.json(await connectStatus());
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Could not read the Stripe Connect status" }, 500);
  }
});

// POST /admin/payouts/connect-recheck — after the owner switches Connect on:
// forgets the last failure, so affiliates and partners get their "Connect bank
// account" button back straight away.
payouts.post("/connect-recheck", async (c) => {
  try {
    await clearConnectFailure();
    return c.json(await connectStatus());
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Could not check Stripe Connect" }, 500);
  }
});

// GET /admin/payouts?type=&status=
payouts.get("/", async (c) => {
  const { type, status } = c.req.query();
  let q = adminClient()
    .from("payouts")
    .select("*, users:recipient_user_id(email, full_name)")
    .order("created_at", { ascending: false });

  if (type) q = q.eq("payout_type", type);
  if (status) q = q.eq("status", status);

  const { data, error } = await q;
  if (error) return c.json({ error: error.message }, 500);
  // Whether each recipient has connected a bank through Stripe (item 16).
  const ids = [...new Set((data ?? []).map((p) => p.recipient_user_id as string))];
  const banks = new Map<string, { payoutsEnabled: boolean; detailsSubmitted: boolean; bankName: string | null; bankLast4: string | null }>();
  if (ids.length) {
    const { data: accts } = await adminClient().from("payout_accounts")
      .select("user_id, payouts_enabled, details_submitted, bank_name, bank_last4, livemode").in("user_id", ids);
    for (const a of accts ?? []) {
      if (Boolean(a.livemode) !== isLivemode()) continue;
      banks.set(a.user_id as string, { payoutsEnabled: Boolean(a.payouts_enabled), detailsSubmitted: Boolean(a.details_submitted), bankName: a.bank_name, bankLast4: a.bank_last4 });
    }
  }
  return c.json({ payouts: (data ?? []).map((p) => ({ ...p, payout_account: banks.get(p.recipient_user_id as string) ?? null })) });
});

// POST /admin/payouts/:id/send-stripe — pays an open payout to the recipient's
// Stripe Connect account (client fix list 2026-12-16, item 16): a transfer from
// the platform's Stripe balance, which Stripe then pays out to their bank by
// ACH. Marks the payout paid with the transfer id. The idempotency key is the
// payout id, so a double click or a retry can never send it twice.
payouts.post("/:id/send-stripe", async (c) => {
  const id = c.req.param("id");
  if (!stripeMode()) return c.json({ error: "Stripe is not configured" }, 503);
  const db = adminClient();
  const { data: payout, error } = await db.from("payouts")
    .select("id, recipient_user_id, amount, status, payout_type, billing_period, stripe_transfer_id").eq("id", id).maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!payout) return c.json({ error: "Payout not found" }, 404);
  if (!["pending", "processing"].includes(String(payout.status))) return c.json({ error: `This payout is ${payout.status}; only a pending or processing payout can be sent.` }, 409);
  const cents = Math.round(Number(payout.amount ?? 0) * 100);
  if (cents < 100) return c.json({ error: "Stripe can't send less than $1.00. Pay this one outside the app and mark it paid." }, 400);

  let account;
  try {
    account = await refreshPayoutAccount(String(payout.recipient_user_id));
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Couldn't read the recipient's Stripe account" }, 502);
  }
  if (!account) return c.json({ error: "This person hasn't connected a bank account yet. Ask them to open Payouts in their dashboard and click \"Connect bank account\"." }, 409);
  if (!account.payouts_enabled) return c.json({ error: "Their Stripe setup isn't finished (Stripe still needs details from them), so it can't receive money yet." }, 409);

  let transferId = payout.stripe_transfer_id as string | null;
  if (!transferId) {
    try {
      const transfer = await stripe<{ id: string }>("POST", "/transfers", {
        amount: cents, currency: "usd", destination: account.stripe_account_id,
        description: `Final Pass Down ${payout.payout_type === "partnership" ? "partner" : "affiliate"} commission${payout.billing_period ? ` ${payout.billing_period}` : ""}`,
        transfer_group: `payout_${payout.id}`,
        metadata: { payoutId: String(payout.id), payoutType: String(payout.payout_type), recipientUserId: String(payout.recipient_user_id) },
      }, { idempotencyKey: `payout-transfer-${payout.id}` });
      transferId = transfer.id;
    } catch (err) {
      if (connectNotEnabled(err)) return c.json({ error: "Stripe Connect isn't switched on for this Stripe account yet." }, 503);
      const msg = err instanceof Error ? err.message : "Stripe transfer failed";
      return c.json({ error: /insufficient/i.test(msg) ? `Not enough available balance in Stripe to send this (${msg}). Add funds or wait for pending payments to become available.` : msg }, 502);
    }
  }
  const { data: paid, error: upErr } = await db.from("payouts")
    .update({ status: "paid", processed_at: new Date().toISOString(), stripe_transfer_id: transferId, payment_method: "stripe_connect" })
    .eq("id", id).in("status", ["pending", "processing"]).select().maybeSingle();
  if (upErr) return c.json({ error: `Sent (${transferId}), but the payout couldn't be marked paid: ${upErr.message}` }, 500);
  return c.json({ payout: paid, transferId });
});

// POST /admin/payouts/generate { type: "affiliate"|"partnership", period? }
// Turns every unpaid commission balance into a pending payout (migration 056
// create_commission_payouts). Nothing created payouts before, so earned
// commissions could never be paid. FPD records the payout; the money itself
// is sent outside the app, then the payout is marked paid here.
payouts.post("/generate", async (c) => {
  const body = await c.req.json().catch(() => ({})) as { type?: string; period?: string };
  if (body.type !== "affiliate" && body.type !== "partnership") {
    return c.json({ error: "type must be 'affiliate' or 'partnership'" }, 400);
  }
  const period = /^\d{4}-\d{2}$/.test(String(body.period ?? "")) ? String(body.period) : new Date().toISOString().slice(0, 7);
  const { data, error } = await adminClient().rpc("create_commission_payouts", { p_type: body.type, p_period: period });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ created: Number(data ?? 0), period });
});

// POST /admin/payouts/:id/mark-paid — only an open payout (pending/processing).
payouts.post("/:id/mark-paid", async (c) => {
  const id = c.req.param("id");
  const { data, error } = await adminClient()
    .from("payouts")
    .update({ status: "paid", processed_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "processing"])
    .select()
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Payout not found, or it is already paid, failed or cancelled" }, 404);
  return c.json({ payout: data });
});

// PATCH /admin/payouts/:id — status update (processing/failed/cancelled)
payouts.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const allowed = ["status", "payment_method"] as const;
  const patch: Record<string, unknown> = {};
  for (const key of allowed) if (key in body) patch[key] = body[key];

  if (Object.keys(patch).length === 0) {
    return c.json({ error: "No updatable fields provided" }, 400);
  }

  if ("status" in patch && !["processing", "failed", "cancelled"].includes(String(patch.status))) {
    return c.json({ error: "Status can be set to processing, failed or cancelled here (use Mark paid for paid)" }, 400);
  }
  const db = adminClient();
  // A paid payout is final; changing it would double-count the commissions.
  const { data, error } = await db.from("payouts").update(patch).eq("id", id).neq("status", "paid").select().maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Payout not found, or it is already paid" }, 404);
  if (patch.status === "failed" || patch.status === "cancelled") {
    // Its commissions go back into the balance, to be paid in a later payout.
    const { error: relErr } = await db.rpc("release_payout", { p_payout: id });
    if (relErr) return c.json({ error: `Status saved, but the commissions could not be released: ${relErr.message}` }, 500);
  }
  return c.json({ payout: data });
});

export default payouts;
