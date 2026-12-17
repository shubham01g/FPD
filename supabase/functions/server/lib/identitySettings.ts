// The Didit switches on Admin → Identity Checks (admin_settings, migration
// 20261216120001). Text values: 'true' / 'false', and an ISO date.
//
//   didit_contacts_required  a Legacy/Guardian Contact who accepts must pass
//                            an ID check within 7 days (lib/contactInvites.ts)
//   didit_members_required   a member who has paid for a plan is asked for an
//                            ID check before using the vault ("we put
//                            security first"); only members who joined on or
//                            after didit_members_since, so nobody already
//                            using the app is suddenly locked out
import { adminClient } from "./supabaseAdmin.ts";

export const IDENTITY_SWITCH_KEYS = ["didit_contacts_required", "didit_members_required", "didit_members_since"] as const;

export interface IdentitySwitches { contactsRequired: boolean; membersRequired: boolean; membersSince: string | null }

const on = (v: unknown) => v === undefined || v === null ? true : String(v).replace(/"/g, "").trim().toLowerCase() !== "false";

export async function identitySwitches(): Promise<IdentitySwitches> {
  const { data } = await adminClient().from("admin_settings").select("key, value").in("key", [...IDENTITY_SWITCH_KEYS]);
  const m = new Map((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
  const since = m.get("didit_members_since");
  return {
    contactsRequired: on(m.get("didit_contacts_required")),
    membersRequired: on(m.get("didit_members_required")),
    membersSince: since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString() : null,
  };
}

/** Didit is set up on this deployment (no check can start without it). */
export function diditReady(): boolean {
  return !!(Deno.env.get("DIDIT_API_KEY") ?? "").trim() && !!(Deno.env.get("DIDIT_KYC_WORKFLOW_ID") ?? "").trim();
}
