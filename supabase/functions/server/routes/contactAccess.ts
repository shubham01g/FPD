// The Access Portal — what a Legacy or Guardian Contact sees of the accounts
// that named them (migration 046). Mounted at /account/access behind
// requireUser: the caller is the CONTACT, signed in with their own login.
//
//   GET  /invite/:token        can the signed-in user accept this invite?
//   POST /invite/:token        accept it: link the contact row to this login
//                              and tell the member. When contacts must verify
//                              their ID, only once they passed a Didit check
//                              for this invitation: ID + face the first time,
//                              only the face after that (client 12-31)
//   POST /:ownerId/claim       a verified Legacy Contact starts a claim on the
//                              owner's passing (client 12-19, item 15)
//   GET  /owners               every account that named this login, and
//                              whether access is open yet
//   GET  /:ownerId/sections    the sections and document folders open to them
//   GET  /:ownerId/section/:key   that section's rows, read-only
//   GET  /:ownerId/documents   the documents open to them
//   GET  /:ownerId/documents/:docId/url[?download=1]   a short-lived signed URL
//   GET  /:ownerId/export      Legacy only: every section + document links,
//                              for the "Download everything" archive
//
// Every data call re-checks the grant with the service role:
//   guardian  contact verified; only the folders in allowed_folder_ids
//             (lib/accessSections.ts maps folders to sections); view only,
//             never a download link
//   legacy    an approved claim on this contact AND a paid continuation fee
//             that an admin activated and that has not expired; everything
//
// Nothing here writes owner data. Encrypted vault fields come back as
// "encrypted" markers — the passphrase never leaves the owner's browser.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";
import { maskEmail, sameEmail, sha256Hex } from "../lib/contactLink.ts";
import {
  IDENTITY_DAYS, contactIdRequired, diditReady, markContactsVerified, notifyOwnerAnswer, recordInviteEvent,
} from "../lib/contactInvites.ts";
import { claimLinkExpiry, newClaimToken, nextClaimRef, openClaimFor } from "../lib/legacyClaims.ts";
import { EMAIL_CONFIGURED, MAILBOX, claimStartedOwnerEmail, claimStartedTeamEmail, sendEmail } from "../lib/email.ts";
import { defaultOrigin } from "../lib/origins.ts";
import { approveIfSamePerson, referenceFor, settledCheck, verifiedForInvite } from "../lib/identity.ts";
import { formatRow, ownerColumn, sectionsFor, type PortalRow } from "../lib/accessSections.ts";
import { stripe, stripeMode } from "../lib/stripe.ts";
import { billingPaused, returnOrigin } from "../lib/billingConfig.ts";
import { CatalogError, productPrice } from "../lib/billing/catalog.ts";
import { getOrCreateCustomer } from "../lib/billing/customers.ts";

const access = new Hono();

const VIEW_URL_SECONDS = 300;

type DB = ReturnType<typeof adminClient>;
type Kind = "legacy" | "guardian";
type Status = "active" | "awaiting_verification" | "awaiting_claim" | "awaiting_activation" | "expired" | "rejected";

interface Grant {
  contactId: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string | null;
  kind: Kind;
  status: Status;
  folders: string[];
  expiresAt: string | null;
  /** Legacy only: the owner's continuation fee is paid (it may still await activation). */
  feePaid?: boolean;
  /** Accepted, but the ID check is still to do: the invitation is cancelled after this. */
  identityDueAt: string | null;
  /** Accepted, but no approved ID check yet, and contacts must have one. Also
   *  true for someone who accepted before the ID check was switched on: they
   *  have no deadline, and can verify from "Shared with me". */
  identityNeeded: boolean;
  /** Legacy only (client 12-19, item 15): this verified contact may start a
   *  claim on the owner's passing — no claim is open or approved yet. */
  canStartClaim?: boolean;
  /** Legacy only: this contact's own claim still waiting for their documents. */
  claimToken?: string | null;
  /** Legacy only: a claim on this owner is with the review team. */
  claimInReview?: boolean;
}

interface ContactRow {
  id: string; owner_user_id: string; contact_type: Kind; verification_status: string; identity_due_at: string | null;
  allowed_folder_ids: string[] | null; owner: { full_name: string | null; email: string; deceased_at: string | null } | null;
}

/** Every grant this login holds, with its current status. */
async function grantsFor(db: DB, userId: string): Promise<Grant[]> {
  const { data: rows, error } = await db.from("contacts")
    .select("id, owner_user_id, contact_type, verification_status, identity_due_at, allowed_folder_ids, owner:owner_user_id(full_name, email, deceased_at)")
    .eq("contact_user_id", userId)
    .in("contact_type", ["legacy", "guardian"])
    .returns<ContactRow[]>();
  if (error) throw error;
  const contacts = (rows ?? []).filter((r) => r.owner_user_id !== userId);
  if (!contacts.length) return [];

  const legacyIds = contacts.filter((r) => r.contact_type === "legacy").map((r) => r.id);
  const legacyOwners = [...new Set(contacts.filter((r) => r.contact_type === "legacy").map((r) => r.owner_user_id))];
  const [claims, fees, paidFees, idRequired] = await Promise.all([
    // Every claim on these owners (any contact), to know whether one is open.
    legacyOwners.length
      ? db.from("legacy_claims").select("contact_id, owner_user_id, status, token").in("owner_user_id", legacyOwners)
      : Promise.resolve({ data: [] as { contact_id: string; owner_user_id: string; status: string; token: string }[] }),
    legacyOwners.length
      ? db.from("legacy_continuation_fees").select("user_id, status, activated_at, expires_at")
        .in("user_id", legacyOwners).eq("status", "paid").not("activated_at", "is", null)
        .order("activated_at", { ascending: false })
      : Promise.resolve({ data: [] as { user_id: string; expires_at: string | null }[] }),
    // Paid at all (activated or not): decides whether the contact is offered
    // "pay the fee" or told it's waiting for Final Pass Down to activate it.
    legacyOwners.length
      ? db.from("legacy_continuation_fees").select("user_id").in("user_id", legacyOwners).eq("status", "paid")
      : Promise.resolve({ data: [] as { user_id: string }[] }),
    contactIdRequired(db),
  ]);
  const ownersWithPaidFee = new Set((paidFees.data ?? []).map((f) => f.user_id));

  const now = Date.now();
  return contacts.map((r) => {
    const base = {
      contactId: r.id, ownerId: r.owner_user_id, kind: r.contact_type,
      ownerName: r.owner?.full_name || r.owner?.email || "A Final Pass Down member",
      ownerEmail: r.owner?.email ?? null,
      folders: r.allowed_folder_ids ?? [], expiresAt: null as string | null,
      identityDueAt: r.verification_status === "pending" ? r.identity_due_at : null,
      identityNeeded: r.verification_status === "pending" && idRequired && diditReady(),
    };
    if (r.contact_type === "guardian") {
      const status: Status = r.verification_status === "verified" ? "active"
        : r.verification_status === "rejected" ? "rejected" : "awaiting_verification";
      return { ...base, status };
    }
    const mine = (claims.data ?? []).filter((c) => c.contact_id === r.id);
    if (!mine.some((c) => c.status === "approved")) {
      const onOwner = (claims.data ?? []).filter((c) => c.owner_user_id === r.owner_user_id);
      const waitingOnMe = mine.find((c) => c.status === "link_sent" || c.status === "awaiting_docs");
      return {
        ...base, folders: [], status: "awaiting_claim" as Status,
        canStartClaim: r.verification_status === "verified" && !onOwner.some((c) => c.status !== "rejected"),
        claimToken: waitingOnMe?.token ?? null,
        claimInReview: onOwner.some((c) => c.status === "pending_review"),
      };
    }
    const fee = (fees.data ?? []).find((f) => f.user_id === r.owner_user_id);
    if (!fee) return { ...base, folders: [], status: "awaiting_activation" as Status, feePaid: ownersWithPaidFee.has(r.owner_user_id) };
    const expired = fee.expires_at !== null && new Date(fee.expires_at).getTime() <= now;
    return { ...base, folders: [], expiresAt: fee.expires_at, status: (expired ? "expired" : "active") as Status };
  });
}

/** The one open grant for this owner, preferring Legacy over Guardian. */
async function openGrant(db: DB, userId: string, ownerId: string): Promise<Grant | null> {
  const open = (await grantsFor(db, userId)).filter((g) => g.ownerId === ownerId && g.status === "active");
  return open.find((g) => g.kind === "legacy") ?? open[0] ?? null;
}

/** The owner's File Cabinet folders, for naming custom folders and for
 *  following a granted folder down into its subfolders. */
async function ownerFolders(db: DB, ownerId: string) {
  const { data } = await db.from("vault_folders").select("id, name, parent_id, parent_category").eq("user_id", ownerId);
  return (data ?? []) as { id: string; name: string; parent_id: string | null; parent_category: string | null }[];
}

/** Folder ids (built-in category ids and vault_folders ids) a Guardian may open. */
function expandFolders(granted: string[], folders: { id: string; parent_id: string | null; parent_category: string | null }[]): Set<string> {
  const open = new Set(granted);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (open.has(f.id)) continue;
      if ((f.parent_category && open.has(f.parent_category)) || (f.parent_id && open.has(f.parent_id))) {
        open.add(f.id);
        grew = true;
      }
    }
  }
  return open;
}

interface DocRow {
  id: string; name: string; description: string | null; category: string; folder_id: string | null;
  file_path: string; file_type: string; file_size_bytes: number; uploaded_at: string;
}

async function documentsFor(db: DB, grant: Grant): Promise<DocRow[]> {
  const { data, error } = await db.from("vault_documents")
    .select("id, name, description, category, folder_id, file_path, file_type, file_size_bytes, uploaded_at")
    .eq("user_id", grant.ownerId)
    .order("uploaded_at", { ascending: false })
    .returns<DocRow[]>();
  if (error) throw error;
  // The PIN-locked Secret Vault is the owner's alone: it is never shared with
  // a Legacy or Guardian contact (owner decision, 2026-11-10). Both the
  // category and the "<uid>/secret/" storage path count, as in
  // is_secret_vault_path() (migration 049).
  const shareable = (data ?? []).filter((d) => d.category !== "secret" && d.file_path.split("/")[1] !== "secret");
  if (grant.kind === "legacy") return shareable;
  const open = expandFolders(grant.folders, await ownerFolders(db, grant.ownerId));
  return shareable.filter((d) => open.has(d.category) || (d.folder_id !== null && open.has(d.folder_id)));
}

const notOpen = (c: { json: (b: unknown, s: number) => Response }) =>
  c.json({ error: "You don't have access to this account, or it isn't open yet." }, 403);

// ── Invite acceptance ───────────────────────────────────────────────────

type InviteProblem = "invalid" | "expired" | "own_account" | "linked_other" | "declined" | "cancelled" | "id_required" | "wrong_account" | "already_connected";

async function inspectInvite(db: DB, token: string, user: AuthedUser) {
  if (!/^[0-9a-f]{64}$/.test(token)) return { row: null, problem: "invalid" as InviteProblem };
  const { data } = await db.from("contacts")
    .select("id, full_name, email, contact_type, owner_user_id, contact_user_id, verification_status, invite_token_expires_at, invite_sent_at, identity_due_at, owner:owner_user_id(full_name, email)")
    .eq("invite_token_hash", await sha256Hex(token))
    .in("contact_type", ["legacy", "guardian"])
    .maybeSingle<{
      id: string; full_name: string; email: string | null; contact_type: Kind; owner_user_id: string; contact_user_id: string | null;
      verification_status: string; invite_token_expires_at: string | null; invite_sent_at: string | null; identity_due_at: string | null;
      owner: { full_name: string | null; email: string } | null;
    }>();
  if (!data) return { row: null, problem: "invalid" as InviteProblem };
  if (data.owner_user_id === user.id) return { row: data, problem: "own_account" as InviteProblem };
  if (data.verification_status === "declined") return { row: data, problem: "declined" as InviteProblem };
  // The 7-day window passed (lib/contactInvites.ts): only a new invitation reopens it.
  if (data.verification_status === "expired") return { row: data, problem: "cancelled" as InviteProblem };
  if (data.contact_user_id && data.contact_user_id !== user.id) return { row: data, problem: "linked_other" as InviteProblem };
  if (data.invite_token_expires_at && new Date(data.invite_token_expires_at).getTime() <= Date.now()) {
    return { row: data, problem: "expired" as InviteProblem };
  }
  if (data.contact_user_id !== user.id) {
    // Only the person it was sent to may answer: any signed-in account used to
    // be able to accept someone else's invitation (client 12-27).
    if (!sameEmail(data.email, user.email)) return { row: data, problem: "wrong_account" as InviteProblem };
    // The same role for the same member twice would show two identical cards.
    const { data: held } = await db.from("contacts").select("id")
      .eq("owner_user_id", data.owner_user_id).eq("contact_type", data.contact_type).eq("contact_user_id", user.id)
      .neq("id", data.id).neq("verification_status", "rejected").limit(1).maybeSingle();
    if (held) return { row: data, problem: "already_connected" as InviteProblem };
  }
  return { row: data, problem: null };
}

access.get("/invite/:token", async (c) => {
  const user = c.get("user") as AuthedUser;
  const { row, problem } = await inspectInvite(adminClient(), c.req.param("token"), user);
  if (problem || !row) return c.json({ ok: false, problem: problem ?? "invalid", invitedEmail: maskEmail(row?.email) });
  // Their ID waits only because it's on another account of their own: settle it now.
  const settled = await settledCheck(user.id);
  if (settled) await approveIfSamePerson(settled).catch((err) => console.error("contact invite: ID re-check failed", err));
  return c.json({
    ok: true,
    kind: row.contact_type,
    contactName: row.full_name,
    ownerName: row.owner?.full_name || row.owner?.email || "A Final Pass Down member",
    alreadyAccepted: row.contact_user_id === user.id,
    verified: row.verification_status === "verified",
    idDays: IDENTITY_DAYS,
    idRequired: (await contactIdRequired()) && diditReady(),
    // They passed a check since this invitation was sent: nothing left to verify.
    idOnFile: await verifiedForInvite(user.id, row.invite_sent_at),
    // Their ID was scanned before, so the check is only a selfie (client 12-31).
    faceOnly: !!(await referenceFor(user, "contact_invite")),
    identityDueAt: row.verification_status === "pending" ? row.identity_due_at : null,
  });
});

access.post("/invite/:token", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();
  const { row, problem } = await inspectInvite(db, c.req.param("token"), user);
  if (problem || !row) return c.json({ ok: false, problem: problem ?? "invalid", invitedEmail: maskEmail(row?.email) }, 400);

  // ID check (Admin → Identity Checks → "Contacts must verify their ID").
  // Since 12-19 the order is: sign in → verify with Didit → accept. So the
  // answer is refused until this login has passed a check since the invitation
  // was sent (only the face when their ID is already on file, client 12-31); a
  // check still in review waits for our team's decision. Only when Didit is
  // set up, or nobody could ever pass it.
  const idRequired = (await contactIdRequired(db)) && diditReady();
  const alreadyVerified = row.verification_status === "verified";
  const checked = alreadyVerified || await verifiedForInvite(user.id, row.invite_sent_at);
  if (idRequired && !checked) return c.json({ ok: false, problem: "id_required" as InviteProblem }, 409);

  const firstAnswer = row.contact_user_id !== user.id;
  const now = new Date();
  const patch: Record<string, unknown> = {
    contact_user_id: user.id, accepted_at: now.toISOString(), invite_token_hash: null, invite_token_expires_at: null,
  };
  // Verified at acceptance: the check was done just before.
  const verifiedNow = idRequired && !alreadyVerified;
  if (verifiedNow) {
    Object.assign(patch, { verification_status: "verified", id_verified_at: now.toISOString(), identity_due_at: null, identity_reminded_at: null });
  } else if (!idRequired && (row.verification_status === "not_sent" || row.verification_status === "expired")) {
    patch.verification_status = "pending";
  }

  // Spend the link, and only if nobody else linked the row in the meantime.
  const { data: linked, error } = await db.from("contacts")
    .update(patch)
    .eq("id", row.id)
    .or(`contact_user_id.is.null,contact_user_id.eq.${user.id}`)
    .select("id");
  if (error) return c.json({ error: error.message }, 500);
  if (!linked?.length) return c.json({ ok: false, problem: "linked_other" }, 400);

  const contact = { id: row.id, full_name: row.full_name, email: row.email, contact_type: row.contact_type, owner_user_id: row.owner_user_id };
  if (firstAnswer) {
    const meta = { actor: user.id, ip: (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() || null, ua: c.req.header("user-agent") ?? null };
    await recordInviteEvent(db, contact, "accepted", meta);
    if (verifiedNow) await recordInviteEvent(db, contact, "id_verified", meta);
    // One message to the member: accepted (and verified).
    await notifyOwnerAnswer(db, contact, true, idRequired, verifiedNow);
  }
  // Other invitations this person accepted under the old order and still
  // owe the check for are verified by the same check.
  if (idRequired) await markContactsVerified(user.id);

  return c.json({
    ok: true, idRequired: false, verified: alreadyVerified || verifiedNow, identityDueAt: null, idDays: IDENTITY_DAYS,
  });
});

// ── The legacy contact pays the continuation fee ────────────────────────
// POST /account/access/:ownerId/checkout-fee
// Only for a legacy contact whose claim on this owner is APPROVED and whose
// owner has no paid fee. The fee is the owner's (metadata userId = owner, so
// the webhook writes the legacy_continuation_fees row for the owner, exactly
// as when the owner pays); the contact pays with their own card and is
// recorded as paid_by_user_id. An admin then activates it as usual.
access.post("/:ownerId/checkout-fee", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const ownerId = c.req.param("ownerId");
  if (!stripeMode()) return c.json({ error: "Card payments are being set up. Please try again shortly." }, 503);
  if (billingPaused()) return c.json({ error: "Billing is being updated. Please try again in a few minutes." }, 503);
  const origin = returnOrigin(c);
  if (!origin) return c.json({ error: "Billing return address is not configured (APP_URL)" }, 500);

  const db = adminClient();
  try {
    const grant = (await grantsFor(db, user.id)).find((g) => g.ownerId === ownerId && g.kind === "legacy");
    if (!grant) return c.json({ error: "You aren't a legacy contact for this account." }, 403);
    if (grant.status !== "awaiting_activation") {
      return c.json({ error: grant.status === "awaiting_claim" ? "The fee can be paid once a claim is approved." : "Nothing to pay for this account." }, 409);
    }
    if (grant.feePaid) return c.json({ error: "The Legacy Continuation Fee is already paid. Final Pass Down will activate access shortly." }, 409);

    const { data: payer } = await db.from("users").select("email, full_name").eq("id", user.id).maybeSingle();
    const { product: row, priceId } = await productPrice("continuation_fee");
    const customer = await getOrCreateCustomer(user.id, payer?.email ?? user.email, payer?.full_name ?? null);
    const metadata = {
      userId: ownerId, payerUserId: user.id, productSlug: row.slug,
      purchaseType: "continuation_fee", paidByType: "legacy_contact",
    };
    const session = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
      customer,
      client_reference_id: ownerId,
      adaptive_pricing: { enabled: false },
      payment_method_types: ["card", "link"],
      allow_promotion_codes: false,
      mode: "payment",
      line_items: [{ price: priceId, quantity: 1 }],
      metadata,
      payment_intent_data: { metadata },
      invoice_creation: { enabled: true, invoice_data: { metadata } },
      success_url: `${origin}/access?payment=success`,
      cancel_url: `${origin}/access?payment=cancelled`,
    });
    return c.json({ url: session.url });
  } catch (err) {
    if (err instanceof CatalogError) return c.json({ error: err.message }, err.status);
    console.error("contact fee checkout:", err);
    return c.json({ error: err instanceof Error ? err.message : "Couldn't open checkout" }, 502);
  }
});

// ── A Legacy Contact starts a claim (client 12-19, item 15) ─────────────
// POST /account/access/:ownerId/claim → { token, claimRef }
// The second way to report a passing, next to an admin marking the account
// deceased. Only a Legacy Contact who accepted and passed the ID check, and
// only while no claim on this account is open or approved. The account is NOT
// frozen here: the documents the contact uploads on the claim page
// (/legacy-claim/:token) are reviewed first, and approving the claim freezes
// it (routes/legacy.ts). The account holder is emailed at once, so a false
// report reaches them, and so is the claims team.
access.post("/:ownerId/claim", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const ownerId = c.req.param("ownerId");
  const db = adminClient();
  const { data: ct, error } = await db.from("contacts")
    .select("id, full_name, email, phone, relationship, verification_status, owner:owner_user_id(full_name, email)")
    .eq("contact_user_id", user.id).eq("owner_user_id", ownerId).eq("contact_type", "legacy")
    .limit(1).maybeSingle<{
      id: string; full_name: string; email: string | null; phone: string | null; relationship: string | null; verification_status: string;
      owner: { full_name: string | null; email: string | null } | null;
    }>();
  if (error) return c.json({ error: error.message }, 500);
  if (!ct || ownerId === user.id) return c.json({ error: "You aren't a Legacy Contact for this account." }, 403);
  if (ct.verification_status !== "verified") {
    return c.json({ error: "Please accept the invitation and verify your identity first." }, 409);
  }

  const open = await openClaimFor(db, ownerId);
  if (open) {
    // Their own claim still waiting for documents: carry on with it.
    if (open.contact_id === ct.id && (open.status === "link_sent" || open.status === "awaiting_docs")) {
      return c.json({ token: open.token, existing: true });
    }
    return c.json({ error: "A claim on this account is already open. Final Pass Down will contact you." }, 409);
  }
  const { count: approved } = await db.from("legacy_claims").select("id", { count: "exact", head: true })
    .eq("owner_user_id", ownerId).eq("status", "approved");
  if ((approved ?? 0) > 0) return c.json({ error: "A claim on this account has already been approved." }, 409);

  const claimantEmail = String(user.email || ct.email || "");
  const { data: claim, error: insErr } = await db.from("legacy_claims").insert({
    claim_ref: await nextClaimRef(db),
    owner_user_id: ownerId,
    contact_id: ct.id,
    token: newClaimToken(),
    token_expires_at: claimLinkExpiry(),
    claimant_name: ct.full_name,
    claimant_email: claimantEmail,
    claimant_phone: ct.phone,
    claimant_relationship: ct.relationship,
    opened_by: "contact",
  }).select("id, claim_ref, token").single();
  if (insErr || !claim) return c.json({ error: insErr?.message ?? "Couldn't start the claim" }, 500);

  const ownerName = ct.owner?.full_name || ct.owner?.email || "the account holder";
  await db.from("legacy_claim_events").insert({
    claim_id: claim.id, actor: ct.full_name, type: "claimant",
    event: `Claim started by Legacy Contact ${ct.full_name} from Shared with me. The account is not frozen until the claim is approved.`,
  });

  if (EMAIL_CONFIGURED) {
    const sends: Promise<unknown>[] = [
      sendEmail({
        to: MAILBOX.claims,
        ...claimStartedTeamEmail({ claimRef: claim.claim_ref, contactName: ct.full_name, contactEmail: claimantEmail, ownerName, link: `${defaultOrigin()}/admin` }),
      }),
    ];
    if (ct.owner?.email) {
      sends.push(sendEmail({
        to: ct.owner.email,
        ...claimStartedOwnerEmail({ name: ct.owner.full_name ?? "", contactName: ct.full_name }),
      }));
    }
    for (const r of await Promise.allSettled(sends)) if (r.status === "rejected") console.error("claim started email failed:", r.reason);
  }

  return c.json({ token: claim.token, claimRef: claim.claim_ref }, 201);
});

// ── A contact removes themselves (client 12-27) ─────────────────────────
// POST /account/access/:ownerId/leave/:kind
// Deleting a contact in your own account never removes a card that comes from
// somebody else's: only that member could. Now the contact can. The member is
// told and can invite them again. Not while a claim on the account is open or
// approved: the review team relies on that contact.
access.post("/:ownerId/leave/:kind", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const ownerId = c.req.param("ownerId"), kind = c.req.param("kind");
  if (kind !== "legacy" && kind !== "guardian") return c.json({ error: "Unknown role." }, 400);
  const db = adminClient();
  const { data: rows, error } = await db.from("contacts").select("id, full_name, email, contact_type, owner_user_id")
    .eq("contact_user_id", user.id).eq("owner_user_id", ownerId).eq("contact_type", kind);
  if (error) return c.json({ error: error.message }, 500);
  const mine = (rows ?? []) as { id: string; full_name: string; email: string | null; contact_type: Kind; owner_user_id: string }[];
  if (!mine.length) return c.json({ error: "You aren't a contact for this account any more." }, 404);
  if (kind === "legacy") {
    const { data: claims, error: claimErr } = await db.from("legacy_claims").select("id")
      .eq("owner_user_id", ownerId).neq("status", "rejected").limit(1);
    if (claimErr) return c.json({ error: claimErr.message }, 500);
    if (claims?.length) return c.json({ error: "There is a claim on this account, so you can't remove yourself here. Contact Final Pass Down support." }, 409);
  }
  const { data: done, error: updErr } = await db.from("contacts").update({
    verification_status: "declined", declined_at: new Date().toISOString(), contact_user_id: null, accepted_at: null,
    invite_token_hash: null, invite_token_expires_at: null, id_verified_at: null, identity_due_at: null,
  }).in("id", mine.map((r) => r.id)).eq("contact_user_id", user.id).select("id");
  if (updErr) return c.json({ error: updErr.message }, 500);
  const meta = { actor: user.id, ip: (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() || null, ua: c.req.header("user-agent") ?? null };
  for (const r of mine.filter((m) => done?.some((d) => d.id === m.id))) {
    await recordInviteEvent(db, r, "declined", meta);
    await notifyOwnerAnswer(db, r, false, false, false, true);
  }
  return c.json({ ok: true });
});

// ── Portal ──────────────────────────────────────────────────────────────

access.get("/owners", async (c) => {
  const user = c.get("user") as AuthedUser;
  try {
    const grants = await grantsFor(adminClient(), user.id);
    return c.json({ owners: grants.map(({ contactId: _c, folders: _f, ...g }) => g) });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

access.get("/:ownerId/sections", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();
  const grant = await openGrant(db, user.id, c.req.param("ownerId"));
  if (!grant) return notOpen(c);

  const sections = sectionsFor(grant.kind, grant.folders).map((s) => ({ key: s.key, label: s.label }));
  return c.json({
    owner: { id: grant.ownerId, name: grant.ownerName },
    kind: grant.kind,
    expiresAt: grant.expiresAt,
    canDownload: grant.kind === "legacy",
    sections,
  });
});

type SectionSpecT = ReturnType<typeof sectionsFor>[number];

/** One section's rows for this grant, formatted, with photo URLs signed for
 *  `photoSeconds`. Shared by the portal view and the Legacy export. */
async function loadSection(db: DB, grant: Grant, spec: SectionSpecT, photoSeconds: number) {
  const groups: { label: string; rows: PortalRow[] }[] = [];
  for (const t of spec.tables) {
    let q = db.from(t.table).select("*").eq(ownerColumn(t.table), grant.ownerId);
    if (t.only) q = q.in(t.only.column, t.only.values);
    const { data, error } = await q;
    // A table this deployment doesn't have yet is skipped, not fatal.
    if (error) { console.error(`access: ${t.table}`, error.message); continue; }
    const rows = ((data ?? []) as Record<string, unknown>[])
      .filter((r) => !t.hide?.(r))
      .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
      .map((r) => formatRow(r, grant.ownerId, t.label));
    if (rows.length) groups.push({ label: t.label, rows });
  }

  // One signing request for every photo in the section.
  const paths = [...new Set(groups.flatMap((g) => g.rows.flatMap((r) => r.photoPaths)))];
  const photos: Record<string, string> = {};
  if (paths.length) {
    const { data } = await db.storage.from("record-photos").createSignedUrls(paths, photoSeconds);
    for (const s of data ?? []) if (s.path && s.signedUrl) photos[s.path] = s.signedUrl;
  }
  return {
    section: { key: spec.key, label: spec.label },
    groups: groups.map((g) => ({
      label: g.label,
      rows: g.rows.map(({ photoPaths, ...r }) => ({ ...r, photos: photoPaths.map((p) => photos[p]).filter(Boolean) })),
    })),
  };
}

access.get("/:ownerId/section/:key", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();
  const grant = await openGrant(db, user.id, c.req.param("ownerId"));
  if (!grant) return notOpen(c);
  const spec = sectionsFor(grant.kind, grant.folders).find((s) => s.key === c.req.param("key"));
  if (!spec) return notOpen(c);
  return c.json(await loadSection(db, grant, spec, VIEW_URL_SECONDS * 12));
});

// GET /:ownerId/export — everything an activated Legacy Contact receives, in
// one call, for the "Download everything" archive the portal builds in the
// browser (services/contactExport.ts): every section's records and a
// download link for every document. Legacy only (guardians are view-only);
// the Secret Vault is never included (documentsFor drops it). Links last an
// hour so a large archive can finish downloading.
access.get("/:ownerId/export", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const db = adminClient();
  const grant = await openGrant(db, user.id, c.req.param("ownerId"));
  if (!grant) return notOpen(c);
  if (grant.kind !== "legacy") return c.json({ error: "Only a Legacy Contact with active access can download the vault." }, 403);

  const EXPORT_SECONDS = 3600;
  const sections = [];
  for (const spec of sectionsFor(grant.kind, grant.folders)) sections.push(await loadSection(db, grant, spec, EXPORT_SECONDS));

  const [docs, folders] = await Promise.all([documentsFor(db, grant), ownerFolders(db, grant.ownerId)]);
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const urls = new Map<string, string>();
  // Signed per document so each carries its own download filename.
  for (const d of docs) {
    const { data } = await db.storage.from("vault-documents").createSignedUrl(d.file_path, EXPORT_SECONDS, { download: d.name });
    if (data?.signedUrl) urls.set(d.id, data.signedUrl);
  }
  return c.json({
    owner: { id: grant.ownerId, name: grant.ownerName },
    exportedAt: new Date().toISOString(),
    sections,
    documents: docs.map((d) => ({
      id: d.id, name: d.name, folder: (d.folder_id && folderName.get(d.folder_id)) || d.category,
      sizeBytes: d.file_size_bytes, url: urls.get(d.id) ?? null,
    })),
  });
});

access.get("/:ownerId/documents", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();
  const grant = await openGrant(db, user.id, c.req.param("ownerId"));
  if (!grant) return notOpen(c);
  const [docs, folders] = await Promise.all([documentsFor(db, grant), ownerFolders(db, grant.ownerId)]);
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  return c.json({
    documents: docs.map((d) => ({
      id: d.id, name: d.name, description: d.description, fileType: d.file_type,
      sizeBytes: d.file_size_bytes, uploadedAt: d.uploaded_at,
      folder: (d.folder_id && folderName.get(d.folder_id)) || d.category,
    })),
  });
});

access.get("/:ownerId/documents/:docId/url", async (c) => {
  const user = c.get("user") as AuthedUser;
  const db = adminClient();
  const grant = await openGrant(db, user.id, c.req.param("ownerId"));
  if (!grant) return notOpen(c);
  const doc = (await documentsFor(db, grant)).find((d) => d.id === c.req.param("docId"));
  if (!doc) return notOpen(c);

  // Guardians are view-only: never a Content-Disposition: attachment link.
  const download = c.req.query("download") === "1" && grant.kind === "legacy";
  const { data, error } = await db.storage.from("vault-documents")
    .createSignedUrl(doc.file_path, VIEW_URL_SECONDS, download ? { download: doc.name } : undefined);
  if (error || !data) return c.json({ error: "The document could not be opened." }, 500);
  return c.json({ url: data.signedUrl, expiresIn: VIEW_URL_SECONDS });
});

export default access;
