// Jobs called by the database's scheduler, not by people (mounted at
// /internal). Each request must carry x-cron-secret = CRON_SECRET; the
// pg_cron job in database/cron/billing_rollover.template.sql sends it from
// Supabase Vault.
import { Hono } from "npm:hono";
import type { Context, Next } from "npm:hono";
import { safeEqual, stripeMode } from "../lib/stripe.ts";
import { billingPaused } from "../lib/billingConfig.ts";
import { runRollover } from "../lib/billing/usage.ts";
import { runMessageDelivery } from "../lib/messageDelivery.ts";
import { runScheduledCampaigns } from "../lib/campaigns.ts";
import { runReminderDelivery, runStorageAlerts } from "../lib/reminderDelivery.ts";
import { retryPendingRemovals } from "../lib/plaidItems.ts";
import { runLapsedCleanup } from "../lib/lapsedCleanup.ts";
import { runContactInviteSweep } from "../lib/contactInvites.ts";
import { runHealthChecks } from "../lib/systemHealth.ts";

const internal = new Hono();

async function requireCronSecret(c: Context, next: Next) {
  const expected = Deno.env.get("CRON_SECRET")?.trim();
  const sent = c.req.header("x-cron-secret")?.trim() ?? "";
  if (!expected || !safeEqual(sent, expected)) return c.json({ error: "Forbidden" }, 403);
  await next();
}

internal.use("*", requireCronSecret);

// POST /internal/billing/rollover — hourly: close ended usage periods and bill
// the overage that monthly renewals won't carry. Skipped while billing is
// paused (cutover, rollback); the next run catches up.
internal.post("/billing/rollover", async (c) => {
  if (!stripeMode()) return c.json({ skipped: "Stripe is not configured" });
  if (billingPaused()) return c.json({ skipped: "Billing is paused" });
  try {
    return c.json(await runRollover());
  } catch (err) {
    console.error("rollover failed:", err);
    return c.json({ error: err instanceof Error ? err.message : "Rollover failed" }, 500);
  }
});

// POST /internal/messages/deliver — hourly (the messages-delivery cron):
// email Messages to Loved Ones that are due (migration 050), send admin
// announcements whose scheduled time has passed (migration 054), and send
// reminder and storage-alert emails (migration 058). Each job runs even if
// another fails.
internal.post("/messages/deliver", async (c) => {
  const out: Record<string, unknown> = {};
  let failed = false;
  try { out.messages = await runMessageDelivery(); }
  catch (err) { failed = true; console.error("message delivery failed:", err); out.messagesError = err instanceof Error ? err.message : "Delivery failed"; }
  try { out.campaigns = await runScheduledCampaigns(); }
  catch (err) { failed = true; console.error("scheduled campaigns failed:", err); out.campaignsError = err instanceof Error ? err.message : "Campaigns failed"; }
  // Reminder and storage-alert emails (migration 058); each item goes out once.
  try { out.reminders = await runReminderDelivery(); }
  catch (err) { failed = true; console.error("reminder emails failed:", err); out.remindersError = err instanceof Error ? err.message : "Reminders failed"; }
  try { out.storageAlerts = await runStorageAlerts(); }
  catch (err) { failed = true; console.error("storage alerts failed:", err); out.storageAlertsError = err instanceof Error ? err.message : "Storage alerts failed"; }
  // Plaid connections whose removal (death, deletion, disconnect) Plaid didn't accept.
  try { out.plaidRemovals = await retryPendingRemovals(); }
  catch (err) { failed = true; console.error("plaid removal retry failed:", err); out.plaidRemovalsError = err instanceof Error ? err.message : "Plaid retry failed"; }
  // Contact invitations: ID-check reminders and the 7-day cancellation (client 12-16).
  try { out.contactInvites = await runContactInviteSweep(); }
  catch (err) { failed = true; console.error("contact invite sweep failed:", err); out.contactInvitesError = err instanceof Error ? err.message : "Contact invite sweep failed"; }
  return c.json(out, failed ? 500 : 200);
});

// POST /internal/accounts/lapsed-cleanup — daily (the lapsed-account-cleanup
// cron, migration 20261211120001): the Privacy Policy's 60-day deletion of
// lapsed accounts, with warnings 30, 7 and 1 day before. Does nothing but
// keep the clock while Compliance → 60-day cleanup is switched off.
internal.post("/accounts/lapsed-cleanup", async (c) => {
  try {
    return c.json(await runLapsedCleanup());
  } catch (err) {
    console.error("lapsed cleanup failed:", err);
    return c.json({ error: err instanceof Error ? err.message : "Cleanup failed" }, 500);
  }
});

// POST /internal/health/run — every 5 minutes (the system-health-monitor
// cron, migration 20261216120001): System Health checks every service.
internal.post("/health/run", async (c) => {
  try {
    return c.json(await runHealthChecks("cron"));
  } catch (err) {
    console.error("system health run failed:", err);
    return c.json({ error: err instanceof Error ? err.message : "Health run failed" }, 500);
  }
});

export default internal;
