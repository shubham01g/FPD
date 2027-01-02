// /account/plaid — the optional "Connect your bank" feature.
//
//   GET    /status               flag, consent, the member's connections (never tokens)
//   POST   /consent { version }  records acceptance of the current wording
//   POST   /link-token { itemId? }            a Plaid Link token (update mode with itemId)
//   POST   /exchange { public_token, allowDuplicate?, business? }  saves the connection,
//                                imports accounts (business: all onto the Business tab)
//   POST   /items/:id/refresh    live balances (billed per call; once per 24 h)
//   POST   /items/:id/repaired   after update mode: re-sync accounts, back to active
//   DELETE /items/:id?deleteRecords=1        disconnect; rows kept unless deleteRecords
//
// Every route requires: the plaidConnect flag on (System → Settings →
// Feature Flags) or an account on PLAID_TEST_EMAILS, Plaid configured, an
// active plan, and an account that is not marked deceased. Mounted behind
// requireSecondFactor (index.tsx).
//
// Owner decisions 2026-12-08: snapshot model (Identity at link, Balance only
// on Refresh), every paid plan including Starter, connection cut on death.

import { Hono } from "npm:hono";
import type { Context } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { clientIp, readPlatformSection } from "../lib/platformSettings.ts";
import {
  createLinkToken,
  decryptAccessToken,
  encryptAccessToken,
  exchangePublicToken,
  getAccounts,
  getBalance,
  getIdentity,
  getInstitutionName,
  isPlaidConfigured,
  isPlaidTester,
  PlaidError,
  plaidEnv,
  plaidRedirectUri,
  plaidWebhookUrl,
  removeItem,
} from "../lib/plaid.ts";
import { PLAID_CONSENT_VERSION, plaidConsent, plaidConsentText } from "../lib/plaidConsent.ts";
import { applyBalances, type PlaidItemRow, removeConnection, syncAccounts } from "../lib/plaidItems.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";

export const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

const plaidRoute = new Hono();

/** The edge function this request came in on (server or server-billing),
 *  from the path /<name>/make-server-b5ad85e0/... */
function functionName(c: Context): string {
  const first = c.req.path.split("/").filter(Boolean)[0];
  return first === "server-billing" ? "server-billing" : "server";
}

async function flagOn(): Promise<boolean> {
  const flags = await readPlatformSection("flags").catch(() => ({} as Record<string, unknown>));
  return flags.plaidConnect === true;
}

/** Open to everyone by the flag, or to this account as a tester. */
async function availableTo(user: AuthedUser): Promise<boolean> {
  return isPlaidTester(user.email) || await flagOn();
}

/** Same rule as the plan wall in App.tsx: no plan, a cancelled plan, or an
 *  ended Starter pass means no access. Deceased accounts are frozen. */
export function memberBlockReason(
  user: { plan?: string | null; plan_status?: string | null; deceased_at?: string | null } | null,
  starterPass: { ends_at: string; refunded_at: string | null } | null,
  now = Date.now(),
): string | null {
  if (!user) return "no_account";
  if (user.deceased_at) return "deceased";
  const plan = user.plan ?? "none";
  if (plan === "none" || user.plan_status === "cancelled") return "no_plan";
  if (plan === "starter" && starterPass && (starterPass.refunded_at || new Date(starterPass.ends_at).getTime() <= now)) return "no_plan";
  return null;
}

async function gate(c: Context, user: AuthedUser): Promise<Response | null> {
  if (!(await availableTo(user))) return c.json({ error: "Bank connections are not available yet.", code: "disabled" }, 403);
  if (!isPlaidConfigured()) return c.json({ error: "Bank connections aren't set up yet.", code: "not_configured" }, 503);
  const db = adminClient();
  const [{ data: u }, { data: pass }] = await Promise.all([
    db.from("users").select("plan, plan_status, deceased_at").eq("id", user.id).maybeSingle(),
    db.from("starter_passes").select("ends_at, refunded_at").eq("user_id", user.id).maybeSingle(),
  ]);
  const reason = memberBlockReason(u, pass);
  if (reason === "deceased") return c.json({ error: "This account is frozen.", code: "deceased" }, 403);
  if (reason) return c.json({ error: "Choose a plan to connect a bank.", code: "no_plan" }, 403);
  return null;
}

async function hasConsented(userId: string): Promise<string | null> {
  const { data, error } = await adminClient()
    .from("plaid_consents").select("id").eq("user_id", userId).eq("version", PLAID_CONSENT_VERSION).maybeSingle();
  if (error) throw new Error(`plaid_consents: ${error.message}`);
  return data?.id ?? null;
}

async function ownItem(userId: string, id: string): Promise<PlaidItemRow | null> {
  const { data } = await adminClient().from("plaid_items").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  return (data as PlaidItemRow | null) ?? null;
}

async function audit(user: AuthedUser, action: string, targetId: string | null, metadata: Record<string, unknown> = {}) {
  const { error } = await adminClient().from("audit_logs").insert({
    actor_id: user.id, actor_email: user.email, action, target_type: "plaid_item",
    target_id: targetId, severity: "info", metadata,
  });
  if (error) console.error(`audit ${action} failed:`, error.message);
}

/** A Plaid failure as a member-readable response. Login problems mark the
 *  connection so the page offers Reconnect. */
async function plaidFailure(c: Context, err: unknown, item?: PlaidItemRow) {
  if (err instanceof PlaidError) {
    console.error(`plaid ${err.code ?? err.status} request ${err.requestId ?? "?"}`);
    if (item && (err.code === "ITEM_LOGIN_REQUIRED" || err.code === "PENDING_EXPIRATION" || err.code === "ACCESS_NOT_GRANTED")) {
      await adminClient().from("plaid_items").update({ status: "login_required", error_code: err.code }).eq("id", item.id);
      return c.json({ error: "Your bank needs you to sign in again. Press Reconnect.", code: "login_required" }, 409);
    }
    if (err.code === "INVALID_PUBLIC_TOKEN") {
      return c.json({ error: "That bank sign-in expired. Please connect again.", code: "expired" }, 410);
    }
    return c.json({ error: err.displayMessage ?? "Your bank couldn't be reached right now. Please try again later.", code: "plaid_error" }, 502);
  }
  console.error("plaid route failed:", (err as Error)?.message ?? err);
  return c.json({ error: "Something went wrong. Please try again." }, 500);
}

function publicItem(i: PlaidItemRow, linkedCount: number) {
  return {
    id: i.id,
    institutionName: i.institution_name,
    status: i.status,
    newAccountsAvailable: i.new_accounts_available,
    lastRefreshedAt: i.last_refreshed_at,
    nextRefreshAt: i.last_refreshed_at ? new Date(new Date(i.last_refreshed_at).getTime() + REFRESH_INTERVAL_MS).toISOString() : null,
    connectedAt: i.created_at,
    linkedAccounts: linkedCount,
  };
}

// ── GET /status ─────────────────────────────────────────────────────────
plaidRoute.get("/status", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const enabled = isPlaidConfigured() && (await availableTo(user));
  if (!enabled) return c.json({ enabled: false });
  try {
    const db = adminClient();
    const [consentId, { data: items }, { data: rows }] = await Promise.all([
      hasConsented(user.id),
      db.from("plaid_items").select("*").eq("user_id", user.id).neq("status", "removed").order("created_at"),
      db.from("financial_records").select("plaid_item_id").eq("user_id", user.id).eq("source", "plaid"),
    ]);
    const counts = new Map<string, number>();
    for (const r of rows ?? []) if (r.plaid_item_id) counts.set(String(r.plaid_item_id), (counts.get(String(r.plaid_item_id)) ?? 0) + 1);
    return c.json({
      enabled: true,
      env: plaidEnv(),
      consented: !!consentId,
      consent: plaidConsent(),
      items: ((items ?? []) as PlaidItemRow[]).map((i) => publicItem(i, counts.get(i.id) ?? 0)),
    });
  } catch (err) {
    return plaidFailure(c, err);
  }
});

// ── POST /consent ───────────────────────────────────────────────────────
plaidRoute.post("/consent", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const blocked = await gate(c, user);
  if (blocked) return blocked;
  const body = await c.req.json().catch(() => ({})) as { version?: unknown };
  if (body.version !== PLAID_CONSENT_VERSION) {
    return c.json({ error: "The agreement has been updated. Reload the page to read the current version.", code: "consent_outdated" }, 409);
  }
  const { error } = await adminClient().from("plaid_consents").upsert({
    user_id: user.id,
    version: PLAID_CONSENT_VERSION,
    agreement_text: plaidConsentText(plaidConsent()),
    ip_address: clientIp(c.req.header("x-forwarded-for")),
    user_agent: (c.req.header("user-agent") ?? "").slice(0, 500) || null,
  }, { onConflict: "user_id,version", ignoreDuplicates: true });
  if (error) {
    console.error("plaid consent insert failed:", error.message);
    return c.json({ error: "We couldn't save your agreement. Please try again." }, 500);
  }
  return c.json({ consented: true, version: PLAID_CONSENT_VERSION });
});

// ── POST /link-token ────────────────────────────────────────────────────
plaidRoute.post("/link-token", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const blocked = await gate(c, user);
  if (blocked) return blocked;
  const body = await c.req.json().catch(() => ({})) as { itemId?: unknown };
  try {
    if (!(await hasConsented(user.id))) return c.json({ error: "Please accept the agreement first.", code: "consent_required" }, 409);
    let accessToken: string | undefined;
    let accountSelection = false;
    if (typeof body.itemId === "string") {
      const item = await ownItem(user.id, body.itemId);
      if (!item || item.status === "removed" || !item.access_token_encrypted) return c.json({ error: "Connection not found" }, 404);
      accessToken = await decryptAccessToken(item.access_token_encrypted);
      accountSelection = item.new_accounts_available;
    }
    const res = await createLinkToken({
      userId: user.id,
      webhook: plaidWebhookUrl(functionName(c)),
      redirectUri: plaidRedirectUri(),
      accessToken,
      accountSelection,
    });
    return c.json({ linkToken: res.link_token, expiration: res.expiration });
  } catch (err) {
    return plaidFailure(c, err);
  }
});

// ── POST /exchange ──────────────────────────────────────────────────────
plaidRoute.post("/exchange", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const blocked = await gate(c, user);
  if (blocked) return blocked;
  const body = await c.req.json().catch(() => ({})) as {
    public_token?: unknown; institution?: { institution_id?: unknown; name?: unknown }; allowDuplicate?: unknown; business?: unknown;
  };
  const business = body.business === true;
  if (typeof body.public_token !== "string" || !body.public_token.startsWith("public-")) {
    return c.json({ error: "Missing bank sign-in" }, 400);
  }
  const db = adminClient();
  // Set while Plaid holds a connection that isn't saved here yet.
  let unsavedToken: string | null = null;
  try {
    const consentId = await hasConsented(user.id);
    if (!consentId) return c.json({ error: "Please accept the agreement first.", code: "consent_required" }, 409);

    // Same bank twice is usually a mistake (but can be a second login, e.g. a
    // joint account), so ask before importing duplicates.
    const claimedInstitution = typeof body.institution?.institution_id === "string" ? body.institution.institution_id : null;
    if (claimedInstitution && body.allowDuplicate !== true) {
      const { data: dup } = await db.from("plaid_items").select("institution_name")
        .eq("user_id", user.id).eq("institution_id", claimedInstitution).neq("status", "removed").limit(1).maybeSingle();
      if (dup) {
        return c.json({
          error: business
            ? `You already connected ${dup.institution_name ?? "this bank"}. Connect it again only for business accounts you haven't added yet.`
            : `You already connected ${dup.institution_name ?? "this bank"}. Connect it again only if this is a different login.`,
          code: "duplicate_institution",
        }, 409);
      }
    }

    const { access_token, item_id } = await exchangePublicToken(body.public_token);
    unsavedToken = access_token;
    const identity = await getIdentity(access_token);
    const institutionId = identity.item?.institution_id ?? claimedInstitution;
    const institutionName = (institutionId ? await getInstitutionName(institutionId) : null)
      ?? (typeof body.institution?.name === "string" ? body.institution.name.slice(0, 120) : null);

    const { data: inserted, error } = await db.from("plaid_items").insert({
      user_id: user.id,
      item_id,
      access_token_encrypted: await encryptAccessToken(access_token),
      env: plaidEnv(),
      institution_id: institutionId,
      institution_name: institutionName,
      status: "active",
      consent_id: consentId,
      last_refreshed_at: null,
    }).select("*").single();
    if (error || !inserted) throw new Error(`plaid_items insert: ${error?.message}`);
    unsavedToken = null;

    const result = await syncAccounts(inserted as PlaidItemRow, identity.accounts, institutionName, { business });
    await audit(user, "plaid.link", inserted.id, { institution: institutionName, accounts: identity.accounts.length, business, env: plaidEnv() });
    return c.json({ item: publicItem(inserted as PlaidItemRow, result.added + result.updated), ...result });
  } catch (err) {
    // Nothing here points at the connection, so nobody could ever disconnect
    // it: end it at Plaid rather than leave the bank linked.
    if (unsavedToken) {
      await removeItem(unsavedToken).catch((e) => console.error("plaid: could not remove an unsaved item:", (e as Error).message));
    }
    return plaidFailure(c, err);
  }
});

// ── POST /items/:id/refresh ─────────────────────────────────────────────
plaidRoute.post("/items/:id/refresh", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const blocked = await gate(c, user);
  if (blocked) return blocked;
  const item = await ownItem(user.id, c.req.param("id"));
  if (!item || item.status === "removed" || !item.access_token_encrypted) return c.json({ error: "Connection not found" }, 404);
  if (item.status === "login_required" || item.status === "revoked") {
    return c.json({ error: "Your bank needs you to sign in again. Press Reconnect.", code: "login_required" }, 409);
  }
  const last = item.last_refreshed_at ? new Date(item.last_refreshed_at).getTime() : 0;
  if (Date.now() - last < REFRESH_INTERVAL_MS) {
    return c.json({ error: "Balances can be refreshed once a day.", code: "too_soon",
      nextRefreshAt: new Date(last + REFRESH_INTERVAL_MS).toISOString() }, 429);
  }
  try {
    const res = await getBalance(await decryptAccessToken(item.access_token_encrypted), item.institution_id);
    const now = new Date();
    const { updated } = await applyBalances(item, res.accounts, now);
    await adminClient().from("plaid_items").update({ last_refreshed_at: now.toISOString(), error_code: null }).eq("id", item.id);
    await audit(user, "plaid.refresh", item.id, { updated });
    return c.json({ updated, refreshedAt: now.toISOString() });
  } catch (err) {
    return plaidFailure(c, err, item);
  }
});

// ── POST /items/:id/repaired ────────────────────────────────────────────
// Update mode doesn't return a new token; the existing one works again.
plaidRoute.post("/items/:id/repaired", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const blocked = await gate(c, user);
  if (blocked) return blocked;
  const item = await ownItem(user.id, c.req.param("id"));
  if (!item || item.status === "removed" || !item.access_token_encrypted) return c.json({ error: "Connection not found" }, 404);
  try {
    // /accounts/get is free; new accounts the member just shared are added.
    const res = await getAccounts(await decryptAccessToken(item.access_token_encrypted));
    const result = await syncAccounts(item, res.accounts, item.institution_name);
    await adminClient().from("plaid_items").update({ status: "active", error_code: null }).eq("id", item.id);
    await audit(user, "plaid.reconnect", item.id, result);
    return c.json(result);
  } catch (err) {
    return plaidFailure(c, err, item);
  }
});

// ── DELETE /items/:id ───────────────────────────────────────────────────
// Allowed without the plan check: a member can always disconnect.
plaidRoute.delete("/items/:id", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const item = await ownItem(user.id, c.req.param("id"));
  if (!item || item.status === "removed") return c.json({ error: "Connection not found" }, 404);
  const deleteRecords = c.req.query("deleteRecords") === "1";
  try {
    const { removedAtPlaid } = await removeConnection(item, "member", { deleteRecords });
    await audit(user, "plaid.remove", item.id, { deleteRecords, removedAtPlaid, institution: item.institution_name });
    return c.json({ removed: true, deleteRecords });
  } catch (err) {
    return plaidFailure(c, err);
  }
});

export default plaidRoute;
