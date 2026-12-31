// Legacy / Guardian Contact invitations (client 12-16, fixes 1, 6 and 11).
//
//   sent      the member invites the contact (routes/contacts.ts)
//   declined  the contact answers "No" (no sign-in needed: routes/public.ts)
//   accepted  the contact answers "Yes" and signs in (routes/contactAccess.ts).
//             If ID checks for contacts are on (Admin → Identity Checks) they
//             must pass a Didit check FIRST (client 12-19, item 12): photo ID
//             + face for someone new, only the face for someone whose ID is
//             already on file (client 12-31). Accepting is refused until a
//             check has passed since the invitation was sent, and the whole
//             thing must be done within IDENTITY_DAYS of the email.
//   id_verified  the contact is verified: at acceptance (new order), or when
//             Didit approves someone who accepted under the old order
//             (lib/identity.ts onApproved → markContactsVerified)
//   expired   the window passed: the invitation is cancelled
//
// Every step is kept in contact_invite_events (the member's record) and the
// member is told by email and in the app.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2.49.8";
import { adminClient } from "./supabaseAdmin.ts";
import {
  EMAIL_CONFIGURED, contactExpiredEmail, contactIdReminderEmail, contactResponseEmail, contactVerifiedEmail, sendEmail,
} from "./email.ts";
import { defaultOrigin } from "./origins.ts";
import { contactAcceptPath, issueContactLink, sameEmail } from "./contactLink.ts";
import { checkCountsForInvite } from "./didit.ts";
import { diditReady, identitySwitches } from "./identitySettings.ts";
import { identityVerifiedAt, lastVerifiedAt, verifiedForInvite } from "./identity.ts";

type DB = SupabaseClient;
export type InviteEvent = "sent" | "accepted" | "declined" | "id_verified" | "expired";
type Kind = "legacy" | "guardian";

export const IDENTITY_DAYS = 7;
/** Reminder goes out when this much of the window is left. */
const REMIND_BEFORE_MS = 2 * 86_400_000;

export interface InviteContact {
  id: string; full_name: string; email: string | null; contact_type: Kind; owner_user_id: string;
  contact_user_id?: string | null;
}

/** Admin → Identity Checks switch "Contacts must verify their ID". Default on. */
export async function contactIdRequired(_db?: DB): Promise<boolean> {
  return (await identitySwitches()).contactsRequired;
}

export { diditReady };

export async function recordInviteEvent(db: DB, contact: InviteContact, event: InviteEvent, o: { actor?: string | null; ip?: string | null; ua?: string | null } = {}) {
  const { error } = await db.from("contact_invite_events").insert({
    contact_id: contact.id, owner_user_id: contact.owner_user_id, contact_name: contact.full_name, contact_email: contact.email,
    contact_type: contact.contact_type, event, actor_user_id: o.actor ?? null,
    ip_address: o.ip ? o.ip.slice(0, 64) : null, user_agent: o.ua ? o.ua.slice(0, 300) : null,
  });
  if (error) console.error("contact_invite_events insert failed:", error.message);
}

const contactsLink = (k: Kind) => `${defaultOrigin()}/dashboard?page=${k === "legacy" ? "contacts-legacy" : "contacts-guardian"}`;
const roleName = (k: Kind) => (k === "legacy" ? "Legacy Contact" : "Guardian Contact");
const fmtDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

async function owner(db: DB, id: string) {
  const { data } = await db.from("users").select("email, full_name").eq("id", id).maybeSingle();
  return data as { email: string | null; full_name: string | null } | null;
}

async function inApp(db: DB, userId: string, title: string, message: string, type: "info" | "success" | "warning", actionUrl: string) {
  const { error } = await db.from("notifications").insert({ user_id: userId, title, message, type, action_url: actionUrl });
  if (error) console.error("contact invite: in-app notification failed:", error.message);
}

async function mail(to: string | null | undefined, msg: ReturnType<typeof contactResponseEmail>, onBehalfOf?: string) {
  if (!to || !EMAIL_CONFIGURED) return false;
  try { await sendEmail({ to, ...msg, onBehalfOf }); return true; }
  catch (err) { console.error("contact invite email failed:", err); return false; }
}

/** Tells the member their contact answered. `verified`: they passed the Didit
 *  check before accepting (the order since 12-19), so this one message says both. */
export async function notifyOwnerAnswer(db: DB, contact: InviteContact, accepted: boolean, idRequired: boolean, verified = false, withdrew = false) {
  const o = await owner(db, contact.owner_user_id);
  const link = contactsLink(contact.contact_type);
  const verb = accepted ? "accepted" : withdrew ? "withdrew from" : "declined";
  const tail = accepted
    ? (verified ? " They verified their identity with Didit first, so they are now verified."
      : idRequired ? ` They have ${IDENTITY_DAYS} days to verify their identity.` : "")
    : " You can name someone else or send the invitation again.";
  await inApp(db, contact.owner_user_id, `${contact.full_name} ${verb} your invitation`,
    `${contact.full_name} ${verb} your invitation to be your ${roleName(contact.contact_type)}.${tail}`,
    accepted ? "success" : "warning", `/dashboard?page=${contact.contact_type === "legacy" ? "contacts-legacy" : "contacts-guardian"}`);
  const msg = contactResponseEmail({
    ownerName: o?.full_name ?? "", contactName: contact.full_name, contactEmail: contact.email ?? "",
    type: contact.contact_type, accepted, when: fmtDate(new Date()), idDays: IDENTITY_DAYS, link, idRequired, verified, withdrew,
  });
  await mail(o?.email, msg);
}

/**
 * Does an open invitation of this person still need a check? Theirs are the
 * ones linked to their sign-in, and the unanswered ones sent to their address.
 */
export async function inviteCheckPassed(user: { id: string; email: string }): Promise<boolean> {
  const db = adminClient();
  const open = () => db.from("contacts").select("email, invite_sent_at").eq("verification_status", "pending").in("contact_type", ["legacy", "guardian"]);
  const address = user.email.trim().replace(/[\\%_]/g, "\\$&");
  const [linked, unanswered] = await Promise.all([
    open().eq("contact_user_id", user.id),
    open().is("contact_user_id", null).ilike("email", `%${address}%`),
  ]);
  if (linked.error || unanswered.error) throw new Error(`open invitations lookup failed: ${(linked.error ?? unanswered.error)!.message}`);
  const sent = [...(linked.data ?? []), ...(unanswered.data ?? []).filter((r) => sameEmail(r.email, user.email))]
    .map((r) => r.invite_sent_at as string | null).filter((v): v is string => !!v)
    .sort((a, b) => Date.parse(b) - Date.parse(a));
  return verifiedForInvite(user.id, sent[0] ?? null);
}

/** A contact passed a check: every accepted invitation of theirs that was sent
 *  before it and waits for it is now verified. */
export async function markContactsVerified(contactUserId: string): Promise<number> {
  const db = adminClient();
  const now = new Date().toISOString();
  const [idAt, lastAt] = await Promise.all([identityVerifiedAt(contactUserId), lastVerifiedAt(contactUserId)]);
  if (!checkCountsForInvite({ idVerifiedAt: idAt, lastVerifiedAt: lastAt, sentAt: null })) return 0;
  const { data, error } = await db.from("contacts")
    .update({ verification_status: "verified", id_verified_at: now, identity_due_at: null })
    .eq("contact_user_id", contactUserId).eq("verification_status", "pending").not("accepted_at", "is", null)
    .in("contact_type", ["legacy", "guardian"])
    .or(`invite_sent_at.is.null,invite_sent_at.lte."${lastAt}"`)
    .select("id, full_name, email, contact_type, owner_user_id");
  if (error) { console.error("contact verify failed:", error.message); return 0; }
  for (const c of (data ?? []) as InviteContact[]) {
    await recordInviteEvent(db, c, "id_verified", { actor: contactUserId });
    const o = await owner(db, c.owner_user_id);
    await inApp(db, c.owner_user_id, `${c.full_name} is verified`,
      `${c.full_name} passed the identity check and is now your verified ${roleName(c.contact_type)}.`, "success",
      `/dashboard?page=${c.contact_type === "legacy" ? "contacts-legacy" : "contacts-guardian"}`);
    await mail(o?.email, contactVerifiedEmail({ ownerName: o?.full_name ?? "", contactName: c.full_name, type: c.contact_type, link: contactsLink(c.contact_type) }));
  }
  return data?.length ?? 0;
}

/** Days a contact gets to accept after our team approved their ID check. */
const AFTER_REVIEW_DAYS = 3;

/**
 * The window must not run out because of our own review queue: while the
 * contact's ID check waits for our team, and for a few days after we approve
 * it, the invitation stays open. Returns the new deadline, or null. Someone who
 * hasn't accepted isn't linked yet, so they are found by the invited address.
 */
async function reviewExtension(db: DB, c: InviteContact & { contact_user_id?: string | null }, now: number): Promise<string | null> {
  let userId = c.contact_user_id ?? null;
  if (!userId && c.email) {
    const { data: u } = await db.from("users").select("id").eq("email", c.email.trim().toLowerCase()).maybeSingle();
    userId = u?.id ?? null;
  }
  if (!userId) return null;
  const { data: check } = await db.from("identity_verifications").select("status, decided_at")
    .eq("user_id", userId).in("status", ["in_review", "approved"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (check?.status === "in_review") return new Date(now + 86_400_000).toISOString();
  const until = Date.parse(check?.decided_at ?? "") + AFTER_REVIEW_DAYS * 86_400_000;
  return check?.status === "approved" && until > now ? new Date(until).toISOString() : null;
}

/**
 * Hourly (internal /messages/deliver): reminds contacts whose window is
 * nearly over, and cancels the invitations whose window has passed. The
 * window (identity_due_at) starts when the invitation is sent (routes/
 * contacts.ts); for someone who accepted under the old order, when they
 * accepted. Either way the invitation is still "pending" (not verified).
 */
export async function runContactInviteSweep(): Promise<{ reminded: number; expired: number }> {
  const db = adminClient();
  const now = Date.now();
  let reminded = 0, expired = 0;

  // Reminders, once, in the last two days.
  const { data: soon } = await db.from("contacts")
    .select("id, full_name, email, contact_type, owner_user_id, contact_user_id, identity_due_at, accepted_at")
    .eq("verification_status", "pending").is("identity_reminded_at", null)
    .gt("identity_due_at", new Date(now).toISOString()).lte("identity_due_at", new Date(now + REMIND_BEFORE_MS).toISOString())
    .limit(200);
  for (const c of (soon ?? []) as (InviteContact & { identity_due_at: string; accepted_at: string | null })[]) {
    const { data: claimed } = await db.from("contacts").update({ identity_reminded_at: new Date().toISOString() })
      .eq("id", c.id).is("identity_reminded_at", null).select("id");
    if (!claimed?.length) continue;
    let to = c.email;
    if (c.contact_user_id) {
      const { data: u } = await db.from("users").select("email").eq("id", c.contact_user_id).maybeSingle();
      to = u?.email ?? to;
    }
    const o = await owner(db, c.owner_user_id);
    const daysLeft = Math.max(1, Math.ceil((new Date(c.identity_due_at).getTime() - now) / 86_400_000));
    // Not accepted yet: only a hash of the first email's link is kept, so the
    // reminder carries a fresh accept link (the old one stops working).
    let link = `${defaultOrigin()}/access?verify=1`;
    if (!c.accepted_at) {
      try { link = `${defaultOrigin()}${contactAcceptPath(await issueContactLink(db, c.id))}?answer=yes`; }
      catch (err) { console.error("contact reminder: could not issue a link", err); continue; }
    }
    if (await mail(to, contactIdReminderEmail({
      contactName: c.full_name, ownerName: o?.full_name || o?.email || "A Final Pass Down member", type: c.contact_type,
      link, daysLeft, accepted: !!c.accepted_at,
    }), c.owner_user_id)) reminded++;
  }

  // Expiry: the window has passed. The invitation is cancelled and the link to
  // the contact's sign-in is removed, so they get no access.
  const { data: due } = await db.from("contacts")
    .select("id, full_name, email, contact_type, owner_user_id, contact_user_id")
    .eq("verification_status", "pending").not("identity_due_at", "is", null)
    .lte("identity_due_at", new Date(now).toISOString())
    .limit(200);
  for (const c of (due ?? []) as (InviteContact & { contact_user_id: string | null })[]) {
    const extended = await reviewExtension(db, c, now);
    if (extended) {
      await db.from("contacts").update({ identity_due_at: extended }).eq("id", c.id).eq("verification_status", "pending");
      continue;
    }
    const { data: done } = await db.from("contacts")
      .update({ verification_status: "expired", expired_at: new Date().toISOString(), contact_user_id: null, accepted_at: null, identity_due_at: null })
      .eq("id", c.id).eq("verification_status", "pending").select("id");
    if (!done?.length) continue;
    expired++;
    await recordInviteEvent(db, c, "expired");
    const o = await owner(db, c.owner_user_id);
    await inApp(db, c.owner_user_id, `Invitation to ${c.full_name} cancelled`,
      `${c.full_name} didn't verify their identity and accept within ${IDENTITY_DAYS} days, so the invitation was cancelled. You can send it again.`, "warning",
      `/dashboard?page=${c.contact_type === "legacy" ? "contacts-legacy" : "contacts-guardian"}`);
    await mail(o?.email, contactExpiredEmail({ ownerName: o?.full_name ?? "", contactName: c.full_name, type: c.contact_type, idDays: IDENTITY_DAYS, link: contactsLink(c.contact_type) }));
  }
  return { reminded, expired };
}
