// Database side of Plaid connections: turning Plaid accounts into
// financial_records rows, and ending connections (by the member, on death,
// on account deletion). Used by routes/plaid.ts, routes/plaidWebhook.ts,
// routes/legacy.ts, lib/deleteUser.ts and the hourly internal job.
//
// Everything here runs with the service role. The browser never sees
// plaid_items; access tokens are decrypted only for the single call that
// needs them and never logged.

import { adminClient } from "./supabaseAdmin.ts";
import {
  balanceUpdate,
  decryptAccessToken,
  isPlaidConfigured,
  type PlaidAccount,
  type RecordSection,
  removeItem,
  toFinancialRecordRow,
} from "./plaid.ts";

export interface PlaidItemRow {
  id: string;
  user_id: string;
  item_id: string;
  access_token_encrypted: string | null;
  env: string;
  institution_id: string | null;
  institution_name: string | null;
  status: string;
  error_code: string | null;
  new_accounts_available: boolean;
  known_account_ids: string[];
  last_refreshed_at: string | null;
  removed_at: string | null;
  remove_pending: boolean;
  created_at: string;
}

/** True when a connection's saved accounts are all on the Business tab. */
export function isBusinessConnection(rows: { section: unknown }[]): boolean {
  return rows.length > 0 && rows.every((r) => r.section === "business");
}

/** Keys of `details` the member owns on a linked row (a rename survives a re-sync). */
const MEMBER_OWNED_ON_SYNC = new Set(["accountName"]);

/**
 * Writes Plaid accounts into financial_records for one connection.
 * - An account that already has a row gets its bank, number, balance and
 *   Plaid details refreshed; the member's own edits (name, beneficiary,
 *   notes, contact, attachments) are kept.
 * - An account seen for the first time gets a new row.
 * - An account the member deleted earlier (in known_account_ids, no row)
 *   is NOT re-created.
 * - `business` files new accounts under Business. Left out (a reconnect), they
 *   follow the connection's other accounts.
 */
export async function syncAccounts(item: PlaidItemRow, accounts: PlaidAccount[], institutionName: string | null, opts: { business?: boolean; asOf?: Date } = {}) {
  const asOf = opts.asOf ?? new Date();
  const db = adminClient();
  const ids = accounts.map((a) => a.account_id);
  if (ids.length === 0) return { added: 0, updated: 0 };

  const { data: existing, error } = await db
    .from("financial_records")
    .select("id, section, plaid_account_id, details")
    .eq("user_id", item.user_id)
    .in("plaid_account_id", ids);
  if (error) throw new Error(`financial_records read: ${error.message}`);
  const byAccount = new Map((existing ?? []).map((r) => [String(r.plaid_account_id), r]));
  const known = new Set(item.known_account_ids ?? []);
  const business = opts.business ?? isBusinessConnection(existing ?? []);

  let added = 0, updated = 0;
  for (const account of accounts) {
    const current = byAccount.get(account.account_id);
    // A row keeps the tab it is on, so it is refreshed with that tab's fields.
    const row = toFinancialRecordRow(account, institutionName, asOf, current ? current.section === "business" : business);
    if (current) {
      const prev = (current.details ?? {}) as Record<string, unknown>;
      const merged: Record<string, unknown> = { ...prev };
      for (const [k, v] of Object.entries(row.details)) if (!MEMBER_OWNED_ON_SYNC.has(k) || prev[k] === undefined) merged[k] = v;
      const { error: upErr } = await db.from("financial_records").update({
        institution: row.institution,
        account_type: row.account_type,
        account_number_masked: row.account_number_masked,
        amount: row.amount,
        balance_as_of: row.balance_as_of,
        source: "plaid",
        plaid_item_id: item.id,
        details: merged,
      }).eq("id", current.id);
      if (upErr) throw new Error(`financial_records update: ${upErr.message}`);
      updated++;
    } else if (!known.has(account.account_id)) {
      const { error: insErr } = await db.from("financial_records").insert({
        user_id: item.user_id,
        section: row.section,
        title: row.title,
        institution: row.institution,
        account_type: row.account_type,
        account_number_masked: row.account_number_masked,
        amount: row.amount,
        status: "active",
        details: row.details,
        source: "plaid",
        plaid_item_id: item.id,
        plaid_account_id: row.plaid_account_id,
        balance_as_of: row.balance_as_of,
      });
      if (insErr) throw new Error(`financial_records insert: ${insErr.message}`);
      added++;
    }
    known.add(account.account_id);
  }

  const { error: itemErr } = await db.from("plaid_items")
    .update({ known_account_ids: [...known], new_accounts_available: false })
    .eq("id", item.id);
  if (itemErr) throw new Error(`plaid_items update: ${itemErr.message}`);
  return { added, updated };
}

/** Refresh: new balances on the rows that still exist. Never adds rows. */
export async function applyBalances(item: PlaidItemRow, accounts: PlaidAccount[], asOf = new Date()) {
  const db = adminClient();
  const { data: rows, error } = await db
    .from("financial_records")
    .select("id, section, plaid_account_id, details")
    .eq("plaid_item_id", item.id)
    .eq("source", "plaid");
  if (error) throw new Error(`financial_records read: ${error.message}`);
  const byAccount = new Map(accounts.map((a) => [a.account_id, a]));
  let updated = 0;
  for (const r of rows ?? []) {
    const account = byAccount.get(String(r.plaid_account_id));
    if (!account) continue;
    const patch = balanceUpdate(account, r.section as RecordSection, (r.details ?? {}) as Record<string, unknown>, asOf);
    const { error: upErr } = await db.from("financial_records").update(patch).eq("id", r.id);
    if (upErr) throw new Error(`financial_records update: ${upErr.message}`);
    updated++;
  }
  return { updated };
}

/**
 * Ends one connection at Plaid and marks it removed. The saved rows stay
 * (they become the member's own manual records) unless deleteRecords.
 * If Plaid can't be reached the token is kept and remove_pending set, so
 * the hourly job tries again; the connection is still shown as removed.
 */
export async function removeConnection(item: PlaidItemRow, reason: string, opts: { deleteRecords?: boolean } = {}): Promise<{ removedAtPlaid: boolean }> {
  const db = adminClient();
  let removedAtPlaid = item.access_token_encrypted === null;
  if (!removedAtPlaid && isPlaidConfigured()) {
    try {
      await removeItem(await decryptAccessToken(item.access_token_encrypted!));
      removedAtPlaid = true;
    } catch (err) {
      console.error(`plaid remove failed for item ${item.item_id}:`, (err as Error).message);
    }
  }

  if (opts.deleteRecords) {
    const { error } = await db.from("financial_records").delete().eq("plaid_item_id", item.id).eq("source", "plaid");
    if (error) throw new Error(`financial_records delete: ${error.message}`);
  } else if (reason === "member") {
    // Disconnected by the member but kept: the rows become ordinary manual
    // records they can edit freely.
    const { data: rows, error } = await db.from("financial_records").select("id, details").eq("plaid_item_id", item.id).eq("source", "plaid");
    if (error) throw new Error(`financial_records read: ${error.message}`);
    for (const r of rows ?? []) {
      const { plaid: _p, ...rest } = (r.details ?? {}) as Record<string, unknown>;
      const { error: upErr } = await db.from("financial_records").update({
        source: "manual", plaid_item_id: null, plaid_account_id: null, details: rest,
      }).eq("id", r.id);
      if (upErr) throw new Error(`financial_records update: ${upErr.message}`);
    }
  }
  // On death the rows stay marked as linked, with their "balance as of"
  // date: that is the snapshot executors read.

  const { error } = await db.from("plaid_items").update({
    status: "removed",
    removed_at: new Date().toISOString(),
    removed_reason: reason,
    remove_pending: !removedAtPlaid,
    access_token_encrypted: removedAtPlaid ? null : item.access_token_encrypted,
  }).eq("id", item.id);
  if (error) throw new Error(`plaid_items update: ${error.message}`);
  return { removedAtPlaid };
}

/** Every live connection of a member (death, account deletion). Never throws:
 *  callers are flows that must finish regardless. */
export async function removeAllConnections(userId: string, reason: "deceased" | "account_deleted"): Promise<{ removed: number; pending: number }> {
  let removed = 0, pending = 0;
  try {
    const { data, error } = await adminClient()
      .from("plaid_items").select("*").eq("user_id", userId).neq("status", "removed");
    if (error) throw new Error(error.message);
    for (const item of (data ?? []) as PlaidItemRow[]) {
      try {
        const r = await removeConnection(item, reason);
        if (r.removedAtPlaid) removed++; else pending++;
      } catch (err) {
        pending++;
        console.error(`plaid: could not remove item ${item.item_id}:`, (err as Error).message);
      }
    }
  } catch (err) {
    console.error("plaid: removeAllConnections failed:", (err as Error).message);
  }
  return { removed, pending };
}

/** Hourly: retry /item/remove for connections whose removal failed. */
export async function retryPendingRemovals(): Promise<{ retried: number; done: number } | { skipped: string }> {
  if (!isPlaidConfigured()) return { skipped: "Plaid is not configured" };
  const db = adminClient();
  const { data, error } = await db.from("plaid_items").select("*").eq("remove_pending", true).limit(50);
  if (error) throw new Error(`plaid_items read: ${error.message}`);
  let done = 0;
  for (const item of (data ?? []) as PlaidItemRow[]) {
    if (!item.access_token_encrypted) continue;
    try {
      await removeItem(await decryptAccessToken(item.access_token_encrypted));
      await db.from("plaid_items").update({ remove_pending: false, access_token_encrypted: null }).eq("id", item.id);
      done++;
    } catch (err) {
      console.error(`plaid retry remove failed for item ${item.item_id}:`, (err as Error).message);
    }
  }
  return { retried: data?.length ?? 0, done };
}
