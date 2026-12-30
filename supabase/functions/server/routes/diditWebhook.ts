// POST /public/didit/webhook — Didit's status.updated (v3) notices.
//
// Rules (DIDIT-PLAYBOOK.md §6.3):
//   1. The RAW body is verified (X-Signature = hex HMAC-SHA256 of the exact
//      bytes, X-Timestamp — or the signed body's `timestamp` — within ±300 s)
//      before anything is trusted. → 401.
//   2. Each event is processed once (didit_events primary key).
//   3. An unknown session (Didit's console test event, another app) gets 200
//      so Didit stops retrying.
//   4. The decision is fetched from Didit's API, not trusted from the body
//      alone, then applied by lib/identity.ts applyDecision.
//   5. A processing error removes the event row and returns 500 so Didit
//      retries.
// Only session ids and statuses are logged, never personal data.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { mapStatus, verifyDiditSignature } from "../lib/didit.ts";
import { applyClaimDecision, type ClaimIdentityRow } from "../lib/claimIdentity.ts";
import { applyDecision, diditConfig, fetchDecision, type IdentityRow } from "../lib/identity.ts";

const diditWebhook = new Hono();

diditWebhook.post("/webhook", async (c) => {
  const { webhookSecret } = diditConfig();
  if (!webhookSecret) return c.json({ error: "Webhook not configured" }, 503);

  const raw = await c.req.text();
  const valid = await verifyDiditSignature(webhookSecret, raw, c.req.header("X-Signature"), c.req.header("X-Timestamp"));
  if (!valid) return c.json({ error: "Invalid signature" }, 401);

  let evt: Record<string, unknown>;
  try { evt = JSON.parse(raw); } catch { return c.json({ error: "Bad JSON" }, 400); }
  const sessionId = String(evt.session_id ?? "");
  if (!sessionId) return c.json({ ok: true, ignored: "no session" });

  const eventId = String(evt.event_id ?? `${sessionId}:${evt.status}:${evt.timestamp ?? c.req.header("X-Timestamp")}`);
  const db = adminClient();
  const { error: dupErr } = await db.from("didit_events").insert({ event_id: eventId, session_id: sessionId });
  if (dupErr) {
    if (dupErr.code === "23505") return c.json({ ok: true, duplicate: true });
    console.error("didit webhook: event insert failed", dupErr.message);
    return c.json({ error: "Could not record event" }, 500);
  }

  try {
    const { data: row } = await db.from("identity_verifications").select("*").eq("didit_session_id", sessionId).maybeSingle();
    if (!row) {
      // A legacy claimant's check (lib/claimIdentity.ts).
      const { data: claimRow, error: claimErr } = await db.from("legacy_claim_identity").select("*").eq("didit_session_id", sessionId).maybeSingle();
      if (claimErr) throw new Error(claimErr.message);
      if (!claimRow) return c.json({ ok: true, ignored: "unknown session" });
      if (mapStatus(String(evt.status ?? "")) !== "pending") {
        await applyClaimDecision(claimRow as ClaimIdentityRow, (await fetchDecision(sessionId)) ?? evt.decision ?? { status: evt.status });
      }
      return c.json({ ok: true });
    }

    const status = String(evt.status ?? "");
    if (mapStatus(status) === "pending") {
      if (status && status !== row.didit_status && !row.override_at) {
        await db.from("identity_verifications").update({ didit_status: status, updated_at: new Date().toISOString() }).eq("id", row.id);
      }
      return c.json({ ok: true });
    }

    const decision = (await fetchDecision(sessionId)) ?? evt.decision ?? { status };
    await applyDecision(row as IdentityRow, decision);
    return c.json({ ok: true });
  } catch (err) {
    console.error(`didit webhook: processing failed for session ${sessionId}`, err instanceof Error ? err.message : err);
    await db.from("didit_events").delete().eq("event_id", eventId);
    return c.json({ error: "Processing failed" }, 500);
  }
});

export default diditWebhook;
