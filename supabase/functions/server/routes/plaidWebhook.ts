// POST /public/plaid/webhook — Plaid's notices about bank connections.
//
// Rules (same spirit as routes/stripeWebhook.ts):
//   1. The raw body is verified (Plaid-Verification JWT, lib/plaidWebhookVerify.ts)
//      before anything is parsed or trusted. Unverified → 400.
//   2. Only item status is updated here; no balances are fetched (each
//      balance call is billed, and the member asked for snapshots).
//   3. An unknown item_id is acknowledged with 200 so Plaid stops retrying.
//   4. Handlers are idempotent: the same webhook twice sets the same status.
//
// Only item_id, webhook type/code and error codes are logged.

import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { isPlaidConfigured } from "../lib/plaid.ts";
import { verifyPlaidWebhook } from "../lib/plaidWebhookVerify.ts";

const plaidWebhook = new Hono();

/** The status change a webhook implies, or null for ones we ignore. Exported for tests. */
export function statusForWebhook(type: string, code: string, errorCode?: string | null):
  { status?: string; new_accounts_available?: boolean; error_code?: string | null } | null {
  if (type !== "ITEM") return null;
  switch (code) {
    case "ERROR":
      return { status: "login_required", error_code: errorCode ?? "ITEM_ERROR" };
    case "PENDING_EXPIRATION":
    case "PENDING_DISCONNECT":
      return { status: "expiring" };
    case "LOGIN_REPAIRED":
      return { status: "active", error_code: null };
    case "USER_PERMISSION_REVOKED":
    case "USER_ACCOUNT_REVOKED":
      return { status: "revoked", error_code: code };
    case "NEW_ACCOUNTS_AVAILABLE":
      return { new_accounts_available: true };
    default:
      return null;
  }
}

plaidWebhook.post("/webhook", async (c) => {
  if (!isPlaidConfigured()) return c.json({ error: "Plaid is not configured" }, 503);
  const raw = await c.req.text();
  const ok = await verifyPlaidWebhook(raw, c.req.header("plaid-verification"));
  if (!ok) return c.json({ error: "Invalid signature" }, 400);

  let event: { webhook_type?: string; webhook_code?: string; item_id?: string; error?: { error_code?: string } | null };
  try {
    event = JSON.parse(raw);
  } catch {
    return c.json({ error: "Invalid body" }, 400);
  }
  const type = String(event.webhook_type ?? "");
  const code = String(event.webhook_code ?? "");
  const itemId = typeof event.item_id === "string" ? event.item_id : null;
  console.log(`plaid webhook ${type}/${code} item ${itemId ?? "-"}`);

  const change = statusForWebhook(type, code, event.error?.error_code ?? null);
  if (!change || !itemId) return c.json({ received: true });

  const db = adminClient();
  const { data: item } = await db.from("plaid_items").select("id, status").eq("item_id", itemId).maybeSingle();
  // Unknown or already removed: nothing to update.
  if (!item || item.status === "removed") return c.json({ received: true });

  const { error } = await db.from("plaid_items").update(change).eq("id", item.id);
  if (error) {
    console.error(`plaid webhook update failed for item ${itemId}:`, error.message);
    return c.json({ error: "Update failed" }, 500); // Plaid retries
  }
  return c.json({ received: true });
});

export default plaidWebhook;
