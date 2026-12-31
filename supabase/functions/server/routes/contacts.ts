// Contact invitations for the signed-in account. Mounted at /account/contacts
// behind requireUser.
//
// Adding a Legacy or Guardian Contact has always shown "Verification invite
// sent", but nothing was ever sent — the browser only stamped invite_sent_at on
// the row. This is the send: the contact gets an email telling them who named
// them, what the role means, and a link that connects the role to their own
// sign-in (lib/contactLink.ts, migration 046).
//
// Since 12-16 the email asks "Yes, I accept" / "No, I decline", and every
// answer is kept (lib/contactInvites.ts). A contact who declined, or whose
// invitation expired, can be invited again.
//
// Since 12-19 (item 12) the contact verifies their ID with Didit BEFORE they
// can accept, and the 7 days start when the invitation is sent.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";
import {
  EMAIL_CONFIGURED, EMAIL_NOT_CONFIGURED_MESSAGE, contactInviteEmail, linkOrigin, sendEmail,
} from "../lib/email.ts";
import { contactAcceptPath, issueContactLink } from "../lib/contactLink.ts";
import { IDENTITY_DAYS, contactIdRequired, diditReady, recordInviteEvent } from "../lib/contactInvites.ts";

const contacts = new Hono();

type InvitableType = "legacy" | "guardian";
const INVITABLE: InvitableType[] = ["legacy", "guardian"];

// The recipient address is whatever the account holder typed, so this endpoint
// can mail anyone. One send per contact per minute keeps it from being a loop.
const RESEND_COOLDOWN_SECONDS = 60;

// POST /:id/invite — emails the contact and marks the invite as sent.
contacts.post("/:id/invite", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();

  // The service-role client bypasses RLS, so ownership is checked here.
  const { data: contact, error } = await db
    .from("contacts")
    .select("id, full_name, email, contact_type, verification_status, invite_sent_at, owner_user_id, accepted_at")
    .eq("id", c.req.param("id"))
    .eq("owner_user_id", user.id)
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  if (!contact) return c.json({ error: "Contact not found." }, 404);
  if (!INVITABLE.includes(contact.contact_type)) {
    return c.json({ error: "Invites are only sent to Legacy and Guardian Contacts." }, 400);
  }
  if (!contact.email) return c.json({ error: "This contact has no email address." }, 400);
  if (!EMAIL_CONFIGURED) return c.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, 503);

  if (contact.invite_sent_at) {
    const elapsed = (Date.now() - new Date(contact.invite_sent_at).getTime()) / 1000;
    if (elapsed < RESEND_COOLDOWN_SECONDS) {
      return c.json({ error: "An invite was just sent to this contact. Try again in a minute." }, 429);
    }
  }

  const { data: owner } = await db.from("users").select("full_name").eq("id", user.id).maybeSingle();

  if (contact.verification_status === "verified") {
    return c.json({ error: "This contact has already accepted and verified their identity." }, 409);
  }

  let token: string;
  try {
    token = await issueContactLink(db, contact.id);
  } catch (err) {
    console.error("contact invite: could not store the link", err);
    return c.json({ error: "The invite link could not be created." }, 500);
  }

  const acceptUrl = `${linkOrigin(c.req.header("Origin"))}${contactAcceptPath(token)}`;
  try {
    await sendEmail({
      to: contact.email, onBehalfOf: user.id,
      ...contactInviteEmail({
        contactName: contact.full_name,
        ownerName: owner?.full_name || user.email,
        type: contact.contact_type,
        acceptLink: `${acceptUrl}?answer=yes`,
        declineLink: `${acceptUrl}?answer=no`,
        // The buttons outlive the invitation (30 days), but it is cancelled after IDENTITY_DAYS.
        days: IDENTITY_DAYS,
        idDays: IDENTITY_DAYS,
      }),
    });
  } catch (err) {
    console.error("contact invite email failed:", err);
    return c.json({ error: "The invite email could not be sent." }, 502);
  }

  // A never-invited, declined or expired contact moves to pending (a new
  // invitation); a resend must not knock a rejected contact back.
  const sentAt = new Date().toISOString();
  // A rejected ID (from the old manual review) also starts a new invitation,
  // so the contact can verify with Didit instead.
  const fresh = ["not_sent", "declined", "expired", "rejected"].includes(contact.verification_status);
  const verificationStatus = fresh ? "pending" : contact.verification_status;
  const patch: Record<string, unknown> = { invite_sent_at: sentAt, verification_status: verificationStatus };
  if (fresh) Object.assign(patch, { declined_at: null, expired_at: null, identity_due_at: null, identity_reminded_at: null });
  // The contact has IDENTITY_DAYS from this email to verify and accept, or
  // the invitation is cancelled (lib/contactInvites.ts runContactInviteSweep).
  // Someone who already accepted under the old order keeps their deadline.
  if (!contact.accepted_at && (await contactIdRequired(db)) && diditReady()) {
    Object.assign(patch, { identity_due_at: new Date(Date.now() + IDENTITY_DAYS * 86_400_000).toISOString(), identity_reminded_at: null });
  }
  const { error: updateError } = await db.from("contacts").update(patch).eq("id", contact.id);
  if (updateError) console.error("contact invite: could not record invite_sent_at", updateError);
  await recordInviteEvent(db, contact, "sent", { actor: user.id });

  return c.json({ sent: true, to: contact.email, verificationStatus });
});

export default contacts;
