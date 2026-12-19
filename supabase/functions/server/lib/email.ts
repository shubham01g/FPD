// SendGrid v3 sender — the one place the edge function sends email from.
import { defaultOrigin, isTrustedLinkOrigin, originOf } from "./origins.ts";
//
// The key is an Edge Function secret, never in the repo:
//   npx supabase secrets set SENDGRID_API_KEY=SG.... --project-ref <ref>
// Optional overrides: EMAIL_FROM (default noreply@finalpassdown.com) and
// EMAIL_FROM_NAME. EMAIL_FROM must be on the domain authenticated in SendGrid
// (Settings → Sender Authentication) or messages land in spam.
//
// Until the key is set EMAIL_CONFIGURED is false and callers return a clear
// 503 instead of throwing — same shape as PUSH_CONFIGURED in notifications.ts.
//
// Every email is built from a TEMPLATE: render(v, r) turns the email's
// variables into its subject, heading and body. `v` holds the values made
// safe for HTML, `r` the raw text (for the subject). Admin → Email Templates
// shows the same render with {{variable}} placeholders, so an admin edits
// the real wording; an edited row in email_templates replaces the subject
// and/or body at send time with the variables filled in (applyTemplate).

const SENDGRID_SEND_URL = "https://api.sendgrid.com/v3/mail/send";
const API_KEY = Deno.env.get("SENDGRID_API_KEY");

export const APP_NAME = "Final Pass Down";
export const SITE_URL = "https://finalpassdown.com";
const FROM_EMAIL = Deno.env.get("EMAIL_FROM") || "noreply@finalpassdown.com";
const FROM_NAME = Deno.env.get("EMAIL_FROM_NAME") || APP_NAME;
// Royal Vault Blue (theme.css --primary).
const BRAND = "#5B6EE1";
const NAVY = "#0B1530";

export const EMAIL_CONFIGURED = Boolean(API_KEY);
/** The address mail is sent from (shown in System → Settings). */
export const EMAIL_FROM_ADDRESS = FROM_EMAIL;

/** The team mailboxes. Mail still goes out from FROM_EMAIL; these are where a
 *  reply lands, so each kind of email answers to the team that handles it.
 *  The app keeps the same list in src/app/utils/fpdEmails.ts. */
export const MAILBOX = {
  support: "support@finalpassdown.com",
  verify: "verify@finalpassdown.com",
  claims: "claims@finalpassdown.com",
  admin: "admin@finalpassdown.com",
} as const;
const PARTNERSHIPS = "partnerships@finalpassdown.com";

export const EMAIL_NOT_CONFIGURED_MESSAGE =
  "Email sending isn't set up on this deployment. Set SENDGRID_API_KEY as an Edge Function secret.";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** SendGrid category, for filtering in the Activity feed. */
  category?: string;
  /** Where a reply goes. Defaults to support. */
  replyTo?: string;
  /** Files to attach; `content` is base64. */
  attachments?: { filename: string; content: string; type: string }[];
  /** The email's variables, HTML-safe (for an admin-edited body). */
  vars?: Record<string, string>;
  /** The same variables as plain text (for an admin-edited subject). */
  rawVars?: Record<string, string>;
  /** The footer's contact address. */
  mailbox?: string;
}

type Msg = Omit<EmailMessage, "to">;
type Vars = Record<string, string>;
interface Rendered { subject: string; title: string; body: string; mailbox?: string }

/** Escapes text supplied by people (names, an admin's note) for the HTML part. */
function esc(s: string): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Keys ending in _html already hold HTML; everything else is escaped. */
function htmlVars(raw: Vars): Vars {
  const out: Vars = {};
  for (const [k, val] of Object.entries(raw)) out[k] = k.endsWith("_html") ? String(val ?? "") : esc(String(val ?? ""));
  return out;
}

/** Fills {{name}} placeholders. Unknown names are left as they are. */
function fill(s: string, vars: Vars): string {
  return s.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k: string) => (k in vars ? vars[k] : m));
}

/** The heading block an email body starts with (part of the editable body). */
function headingHtml(title: string): string {
  return `<h1 style="margin:0 0 16px;font-size:22px;">${title}</h1>`;
}

/** Plain-text part made from the HTML (so an edited body keeps both in step). */
function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h1|h2|h3|li|div|tr)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<a [^>]*href="mailto:([^"]+)"[^>]*>[\s\S]*?<\/a>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/&copy;/g, "©")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function frame(innerHtml: string, contact: string = MAILBOX.support): string {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e3e5e8;">
<tr><td style="background:${NAVY};padding:24px 36px;border-radius:12px 12px 0 0;border-bottom:3px solid ${BRAND};"><span style="font-size:20px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">${APP_NAME}</span></td></tr>
<tr><td style="padding:32px 36px;color:#1f2328;">${innerHtml}</td></tr>
<tr><td style="padding:20px 36px;border-top:1px solid #e3e5e8;color:#6e7781;font-size:12px;">Questions? Reply to this email or write to <a href="mailto:${contact}" style="color:#6e7781;">${contact}</a>.<br>&copy; ${new Date().getFullYear()} ${APP_NAME} &middot; ${SITE_URL.replace("https://", "")}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Builds a message from a template and its raw variables. */
function build(category: string, raw: Vars, render: (v: Vars, r: Vars) => Rendered, opts: { replyTo?: string; text?: string } = {}): Msg {
  const v = htmlVars(raw);
  const out = render(v, raw);
  const body = headingHtml(out.title) + out.body;
  const mailbox = out.mailbox ?? MAILBOX.support;
  return {
    subject: out.subject, category, replyTo: opts.replyTo ?? mailbox,
    html: frame(body, mailbox), text: opts.text ?? htmlToText(body),
    vars: v, rawVars: raw, mailbox,
  };
}

const P = (html: string) => `<p style="margin:0 0 16px;line-height:1.6;">${html}</p>`;
const SMALL = (html: string) => `<p style="margin:0 0 6px;color:#6e7781;font-size:13px;">${html}</p>`;

function buttonHtml(href: string, label: string): string {
  return `<p style="margin:0 0 20px;"><a href="${href}" style="display:inline-block;padding:12px 22px;background:${BRAND};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">${label}</a></p>
      <p style="margin:0 0 20px;color:#6e7781;font-size:13px;word-break:break-all;">Or open this link: ${href}</p>`;
}

/* ── Admin → Email Templates (migration 052) ─────────────────────────────
   Cached for a minute per category so a burst of sends doesn't query the
   table each time. A row whose subject is {{subject}} and body {{content}}
   is the standard email. */
type TemplateRow = { subject: string; html: string; is_active: boolean } | null;
const templateCache = new Map<string, { at: number; row: TemplateRow }>();

async function templateFor(category: string): Promise<TemplateRow> {
  const hit = templateCache.get(category);
  if (hit && Date.now() - hit.at < 60_000) return hit.row;
  let row: TemplateRow = null;
  try {
    const { adminClient } = await import("./supabaseAdmin.ts");
    const { data } = await adminClient().from("email_templates")
      .select("subject, html, is_active").eq("trigger_event", category).eq("is_active", true).limit(1).maybeSingle();
    row = data ?? null;
  } catch { row = null; }
  templateCache.set(category, { at: Date.now(), row });
  return row;
}

/** Forget cached templates (after an admin saves one). */
export function clearTemplateCache() { templateCache.clear(); }

/**
 * Applies an admin-edited template:
 *   subject  {{subject}} = the standard subject; any {{variable}} is filled.
 *   body     {{content}} = the standard body (old-style wrapper), or a full
 *            body with {{variables}} (what the editor saves). A body that
 *            isn't one of those is ignored, so a mistake can't send an empty
 *            or broken email.
 */
export async function applyTemplate(msg: EmailMessage): Promise<EmailMessage> {
  if (!msg.category) return msg;
  const t = await templateFor(msg.category);
  if (!t) return msg;
  return applyTemplateRow(msg, t);
}

export function applyTemplateRow(msg: EmailMessage, t: { subject: string; html: string }): EmailMessage {
  const raw = { ...(msg.rawVars ?? {}), subject: msg.subject, app_name: APP_NAME };
  const html = { ...(msg.vars ?? {}), app_name: APP_NAME };
  const subject = t.subject?.trim() ? fill(t.subject, raw).replace(/\s+/g, " ").trim().slice(0, 250) || msg.subject : msg.subject;

  let out = { ...msg, subject };
  const body = (t.html ?? "").trim();
  if (body && body !== "{{content}}") {
    if (body.includes("{{content}}")) {
      out = { ...out, html: fill(body.replace("{{content}}", msg.html), html) };
    } else if (msg.vars) {
      const inner = fill(body, html);
      out = { ...out, html: frame(inner, msg.mailbox ?? MAILBOX.support), text: htmlToText(inner) };
    }
  }
  return out;
}

/** Sends one email. Throws on any non-2xx (SendGrid answers 202 on success). */
export async function sendEmail(original: EmailMessage): Promise<void> {
  if (!EMAIL_CONFIGURED) throw new Error(EMAIL_NOT_CONFIGURED_MESSAGE);
  const msg = await applyTemplate(original);

  const res = await fetch(SENDGRID_SEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: msg.to }] }],
      from: { email: FROM_EMAIL, name: FROM_NAME },
      reply_to: { email: msg.replyTo ?? MAILBOX.support, name: FROM_NAME },
      subject: msg.subject,
      // SendGrid requires text/plain before text/html.
      content: [
        { type: "text/plain", value: msg.text },
        { type: "text/html", value: msg.html },
      ],
      categories: msg.category ? [msg.category] : undefined,
      attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content, type: a.type, disposition: "attachment" })),
      // Rewritten links in a security email look like phishing.
      tracking_settings: {
        click_tracking: { enable: false, enable_text: false },
        open_tracking: { enable: false },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`SendGrid send failed (${res.status}): ${await res.text()}`);
  }
}

// ── Security ────────────────────────────────────────────────────────────

const T_otp = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.code} is your ${APP_NAME} verification code`,
  title: "Your verification code",
  mailbox: MAILBOX.verify,
  body: `
      <p style="margin:0 0 20px;line-height:1.6;">Enter this code in ${APP_NAME} to confirm it's you.</p>
      <div style="margin:0 0 20px;padding:20px;background:#f4f5f7;border-radius:10px;text-align:center;">
        <span style="font-size:32px;font-weight:700;letter-spacing:10px;color:${BRAND};font-family:monospace;">${v.code}</span>
      </div>
      <p style="margin:0 0 12px;color:#6e7781;font-size:13px;">This code expires in ${v.minutes} minutes and can only be used once.</p>
      <p style="margin:0;color:#6e7781;font-size:13px;">If you didn't try to sign in, someone may know your password. Change it right away.</p>`,
});
export function otpEmail(code: string, minutes: number): Msg {
  return build("otp", { code, minutes: String(minutes) }, T_otp);
}

export function testEmail(): Msg {
  return build("test", {}, () => ({
    subject: `SendGrid test — ${APP_NAME}`, title: "It works",
    body: P("If you're reading this, SendGrid is configured correctly."),
  }));
}

const T_vault_reset = (v: Vars): Rendered => ({
  subject: `Reset your vault passphrase — ${APP_NAME}`,
  title: "Reset your vault passphrase",
  body: `
      ${P(`Someone — hopefully you — asked to reset the vault passphrase on your ${APP_NAME} account.`)}
      <p style="margin:0 0 20px;padding:14px 16px;background:#fdf1f1;border-radius:8px;line-height:1.6;color:#8a2c2c;">Resetting permanently erases the passwords saved in Password Manager and Auto Pay &amp; Subs. Nobody can recover them, including us. Titles, usernames, amounts and dates are kept, and you will choose a new passphrase.</p>
      ${buttonHtml(v.link, "Reset vault passphrase")}
      <p style="margin:0;color:#6e7781;font-size:13px;">This link works once, expires in ${v.minutes} minutes, and only works while you are signed in to ${APP_NAME}. If you didn't ask for this, ignore this email — nothing changes.</p>`,
});
/** Link to reset a forgotten vault passphrase (routes/vaultReset.ts). */
export function vaultResetEmail(o: { link: string; minutes: number }): Msg {
  return build("vault_reset", { link: o.link, minutes: String(o.minutes) }, T_vault_reset);
}

const T_admin_invite = (v: Vars): Rendered => ({
  subject: `You're invited to the ${APP_NAME} admin portal`,
  title: "Admin portal invitation",
  mailbox: MAILBOX.admin,
  body: `
      ${P(`Hi ${v.name},`)}
      <p style="margin:0 0 20px;line-height:1.6;">${v.invited_by} has invited you to the ${APP_NAME} admin portal as ${v.role}.</p>
      ${buttonHtml(v.link, "Accept invitation")}
      <p style="margin:0;color:#6e7781;font-size:13px;">This invitation expires in 72 hours. If you were not expecting it, you can ignore this email.</p>`,
});
/** Invitation to join the admin portal. */
export function adminInviteEmail(o: { name: string; roleLabel: string; link: string; invitedBy: string }): Msg {
  return build("admin_invite", { name: o.name, role: o.roleLabel, link: o.link, invited_by: o.invitedBy }, T_admin_invite);
}

// ── Generic notices ─────────────────────────────────────────────────────

const T_notice = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.heading} — ${APP_NAME}`,
  title: v.heading,
  mailbox: r.mailbox || MAILBOX.support,
  body: `
      ${P(`Dear ${v.name},`)}
      ${v.message_html}
      ${v.button_html}
      ${v.footnote ? `<p style="margin:0;color:#6e7781;font-size:13px;">${v.footnote}</p>` : ""}`,
});
/** A plain notice with an optional button (Concierge Portal emails and more). */
export function noticeEmail(o: {
  name: string; heading: string; paragraphs: string[]; button?: { href: string; label: string } | null;
  replyTo?: string; category: string; footnote?: string;
}): Msg {
  return build(o.category, {
    name: o.name || "there", heading: o.heading,
    message_html: o.paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.6;white-space:pre-wrap;">${esc(p)}</p>`).join(""),
    button_html: o.button ? buttonHtml(esc(o.button.href), esc(o.button.label)) : "",
    footnote: o.footnote ?? "",
    mailbox: o.replyTo ?? MAILBOX.support,
  }, T_notice, { replyTo: o.replyTo ?? MAILBOX.support });
}

const T_review = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.heading} — ${APP_NAME}`,
  title: v.heading,
  mailbox: r.mailbox || MAILBOX.support,
  body: `
      ${P(`Dear ${v.name},`)}
      ${P(v.lead)}
      ${v.reason ? `<p style="margin:0 0 16px;padding:12px 14px;background:#f6f7f9;border-radius:8px;line-height:1.6;"><strong>Reason:</strong> ${v.reason}</p>` : ""}
      <p style="margin:0;color:#6e7781;font-size:13px;">${v.next}</p>`,
});
/** The outcome of a review (legacy claim or ID verification). */
export function reviewDecisionEmail(o: {
  name: string; heading: string; lead: string; detail?: string | null; next: string; mailbox: string; category: string;
}): Msg {
  return build(o.category, {
    name: o.name || "there", heading: o.heading, lead: o.lead, reason: o.detail ?? "", next: o.next, mailbox: o.mailbox,
  }, T_review, { replyTo: o.mailbox });
}

const T_alert = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.prefix} ${r.title}`,
  title: v.title,
  mailbox: r.mailbox || MAILBOX.admin,
  body: v.lines_html,
});
const linesHtml = (lines: string[]) => lines.map((l) => `<p style="margin:0 0 10px;line-height:1.5;">${esc(l)}</p>`).join("");
/** A legacy claim needs a person. Goes to the claims mailbox. */
export function claimAlertEmail(o: { title: string; lines: string[] }): Msg {
  return build("legacy_claim_alert", { prefix: "[Claims]", title: o.title, lines_html: linesHtml(o.lines), mailbox: MAILBOX.claims }, T_alert);
}
/** Something in billing needs a person. Goes to the admin mailbox. */
export function billingAlertEmail(o: { title: string; lines: string[] }): Msg {
  return build("billing_admin_alert", { prefix: "[Billing]", title: o.title, lines_html: linesHtml(o.lines), mailbox: MAILBOX.admin }, T_alert);
}
/** System Health: a service is down, or an incident changed (staff). */
export function systemHealthAlertEmail(o: { title: string; lines: string[] }): Msg {
  return build("system_health_alert", { prefix: "[System Health]", title: o.title, lines_html: linesHtml(o.lines), mailbox: MAILBOX.admin }, T_alert);
}

// ── Legacy ──────────────────────────────────────────────────────────────

const T_claim_link = (v: Vars, r: Vars): Rendered => ({
  subject: r.more_docs === "yes" ? `More documents needed for claim ${r.claim_ref}` : `Your secure claim link — ${APP_NAME}`,
  title: r.more_docs === "yes" ? "More documents needed" : "Legacy access claim",
  mailbox: MAILBOX.claims,
  body: `
      ${P(`Dear ${v.claimant_name},`)}
      ${P(v.lead)}
      ${v.note ? `<p style="margin:0 0 20px;padding:14px 16px;background:#f4f5f7;border-radius:8px;line-height:1.6;white-space:pre-wrap;">${v.note}</p>` : ""}
      ${buttonHtml(v.link, v.button_label)}
      ${SMALL(`This link is unique to you and expires on ${v.expires}. Do not share it.`)}
      <p style="margin:0;color:#6e7781;font-size:13px;">Claim reference: ${v.claim_ref}</p>`,
});
/** The secure Legacy Claim Portal link, sent to a legacy contact. */
export function claimLinkEmail(o: {
  claimantName: string; deceasedName: string; claimRef: string; link: string; expires: string;
  note?: string | null; moreDocs?: boolean;
}): Msg {
  const lead = o.moreDocs
    ? `Our team needs additional documents to continue reviewing your claim (${o.claimRef}) on ${o.deceasedName}'s ${APP_NAME} account.`
    : `We are sorry for your loss. You were named as a legacy contact on ${o.deceasedName}'s ${APP_NAME} account. Use the secure link below to submit the documents needed to claim access.`;
  return build("legacy_claim", {
    claimant_name: o.claimantName, deceased_name: o.deceasedName, claim_ref: o.claimRef, link: o.link, expires: o.expires,
    note: o.note ?? "", lead, button_label: o.moreDocs ? "Add documents" : "Open the claim portal", more_docs: o.moreDocs ? "yes" : "no",
  }, T_claim_link);
}

const T_access_live = (v: Vars): Rendered => ({
  subject: `Your Legacy Vault access is open — ${APP_NAME}`,
  title: "Your Legacy Vault access is open",
  mailbox: MAILBOX.claims,
  body: `
      ${P(`Dear ${v.contact_name},`)}
      ${P(`Your Legacy Contact access to ${v.owner_name}'s ${APP_NAME} vault is now open. You can view what they left for you until ${v.until}.`)}
      <p style="margin:0 0 20px;line-height:1.6;">${v.how}</p>
      ${buttonHtml(v.link, "Open the Legacy Vault")}
      <p style="margin:0;color:#6e7781;font-size:13px;">Saved passwords stay encrypted with the owner's own passphrase and can't be shown yet. Everything else is view-only.</p>`,
});
/** Sent to each approved claimant when an admin activates the continuation fee. */
export function accessLiveEmail(o: { contactName: string; ownerName: string; link: string; needsAccept: boolean; until: string }): Msg {
  const how = o.needsAccept
    ? `Open the link below, then sign in to ${APP_NAME} or create a sign-in. That connects your access to your sign-in, and from then on it is under "Shared with me".`
    : `Sign in to ${APP_NAME} with your usual sign-in and open "Shared with me".`;
  return build("legacy_access_live", { contact_name: o.contactName, owner_name: o.ownerName, link: o.link, until: o.until, how }, T_access_live);
}

// ── Contacts (Legacy / Guardian invitations) ───────────────────────────

const roleName = (t: "legacy" | "guardian") => (t === "legacy" ? "Legacy Contact" : "Guardian Contact");

const T_contact_invite = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.owner_name} named you as their ${r.role}: please accept or decline`,
  title: `You've been named a ${v.role}`,
  mailbox: MAILBOX.verify,
  body: `
      ${P(`Hi ${v.contact_name},`)}
      ${P(`${v.owner_name} has named you as their ${v.role} on ${APP_NAME}.`)}
      ${P(v.role_meaning)}
      <p style="margin:0 0 12px;line-height:1.6;font-weight:600;">Do you accept this invitation?</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr>
        <td style="padding-right:10px;"><a href="${v.accept_link}" style="display:inline-block;padding:12px 26px;background:${BRAND};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Yes, I accept</a></td>
        <td><a href="${v.decline_link}" style="display:inline-block;padding:11px 24px;background:#ffffff;color:#1f2328;text-decoration:none;border-radius:8px;font-weight:600;border:1px solid #c9ced6;">No, I decline</a></td>
      </tr></table>
      <p style="margin:0 0 16px;padding:14px 16px;background:#f4f5f7;border-radius:8px;line-height:1.6;"><strong>If you accept:</strong> we put security first. After pressing Yes you sign in (or create a free sign-in) and verify your identity with a quick scan of your photo ID (passport, driving licence or national ID card) and a selfie, through our verification partner Didit. Then you confirm that you accept. Please verify right away: you have <strong>${v.id_days} days</strong> from this email to finish, or the invitation is cancelled.</p>
      ${P(`Either way, ${v.owner_name} is told your answer, and it is kept on record.`)}
      ${SMALL(`These buttons work for ${v.days} days. If you don't know ${v.owner_name}, choose "No, I decline" or ignore this email.`)}
      <p style="margin:0;color:#6e7781;font-size:13px;word-break:break-all;">Accept link: ${v.accept_link}</p>`,
});
/** Tells someone they were named a Legacy or Guardian Contact and asks them
 *  to accept or decline (client 12-16). Since 12-19 the contact signs in and
 *  passes a Didit ID check before accepting, all within `idDays` of this email. */
export function contactInviteEmail(o: {
  contactName: string; ownerName: string; type: "legacy" | "guardian"; acceptLink: string; declineLink: string; days: number; idDays: number;
}): Msg {
  const role_meaning = o.type === "legacy"
    ? "A Legacy Contact is the person trusted to receive access to their vault after their passing. Nothing is shared with you today."
    : "A Guardian Contact is someone trusted with view-only access to the folders they choose to share, such as medical or household records.";
  return build("contact_invite", {
    contact_name: o.contactName, owner_name: o.ownerName, role: roleName(o.type), role_meaning,
    accept_link: o.acceptLink, decline_link: o.declineLink, days: String(o.days), id_days: String(o.idDays),
  }, T_contact_invite);
}

const T_contact_response = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.contact_name} ${r.answer} your ${r.role} invitation`,
  title: `${v.contact_name} ${v.answer} your invitation`,
  body: `
      ${P(`Hi ${v.owner_name},`)}
      ${P(`${v.contact_name} (${v.contact_email}) ${v.answer} your invitation to be your ${v.role} on ${v.when}.`)}
      ${P(v.next)}
      ${buttonHtml(v.link, "Open my contacts")}
      <p style="margin:0;color:#6e7781;font-size:13px;">Every answer is kept in your contact's history.</p>`,
});
/** To the member: their contact accepted or declined the invitation. */
export function contactResponseEmail(o: {
  ownerName: string; contactName: string; contactEmail: string; type: "legacy" | "guardian"; accepted: boolean; when: string; idDays: number; link: string; idRequired?: boolean;
  /** Accepted after passing the Didit check (the order since 12-19). */
  verified?: boolean;
}): Msg {
  const next = o.accepted && o.verified
    ? `They verified their identity with Didit before accepting, so they are now your verified ${roleName(o.type)}.`
    : o.accepted && o.idRequired === false
    ? "Their answer is saved on the contact, and they are now linked to your account."
    : o.accepted
    ? `They now have ${o.idDays} days to verify their identity with a photo ID and selfie. We'll tell you when they've finished, or if the invitation is cancelled because they didn't.`
    : "You can name someone else, or send the invitation again if they change their mind.";
  return build("contact_invite_response", {
    owner_name: o.ownerName || "there", contact_name: o.contactName, contact_email: o.contactEmail,
    role: roleName(o.type), answer: o.accepted ? "accepted" : "declined", when: o.when, next, link: o.link,
  }, T_contact_response);
}

const T_contact_verified = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.contact_name} is verified as your ${r.role}`,
  title: `${v.contact_name} is verified`,
  body: `
      ${P(`Hi ${v.owner_name},`)}
      ${P(`${v.contact_name} passed the identity check and is now your verified ${v.role}.`)}
      ${buttonHtml(v.link, "Open my contacts")}`,
});
/** To the member: their contact passed the Didit check. */
export function contactVerifiedEmail(o: { ownerName: string; contactName: string; type: "legacy" | "guardian"; link: string }): Msg {
  return build("contact_invite_verified", {
    owner_name: o.ownerName || "there", contact_name: o.contactName, role: roleName(o.type), link: o.link,
  }, T_contact_verified);
}

const T_contact_expired = (v: Vars, r: Vars): Rendered => ({
  subject: `Your invitation to ${r.contact_name} was cancelled`,
  title: "Invitation cancelled",
  body: `
      ${P(`Hi ${v.owner_name},`)}
      ${P(`${v.contact_name} didn't verify their identity and accept your invitation to be your ${v.role} within ${v.id_days} days, so the invitation was cancelled.`)}
      ${P("You can send the invitation again from your contacts, or name someone else.")}
      ${buttonHtml(v.link, "Open my contacts")}`,
});
/** To the member: the 7-day ID window passed and the invitation was cancelled. */
export function contactExpiredEmail(o: { ownerName: string; contactName: string; type: "legacy" | "guardian"; idDays: number; link: string }): Msg {
  return build("contact_invite_expired", {
    owner_name: o.ownerName || "there", contact_name: o.contactName, role: roleName(o.type), id_days: String(o.idDays), link: o.link,
  }, T_contact_expired);
}

const T_contact_id_reminder = (v: Vars): Rendered => ({
  subject: `Reminder: verify your identity — ${APP_NAME}`,
  title: "Please finish your identity check",
  mailbox: MAILBOX.verify,
  body: `
      ${P(`Hi ${v.contact_name},`)}
      ${P(v.lead)}
      <p style="margin:0 0 20px;line-height:1.6;font-weight:600;">${v.deadline}</p>
      ${buttonHtml(v.link, "Verify my identity")}`,
});
/** To the contact: a reminder before the 7-day ID window closes. */
export function contactIdReminderEmail(o: { contactName: string; ownerName: string; type: "legacy" | "guardian"; link: string; daysLeft: number; accepted?: boolean }): Msg {
  const deadline = o.daysLeft <= 1
    ? "This is the last day. If it isn't done by tomorrow, the invitation is cancelled."
    : `You have ${o.daysLeft} days left. After that the invitation is cancelled.`;
  // Accepted under the old order (before 12-19): only the ID check is left.
  const lead = o.accepted
    ? `You accepted ${o.ownerName}'s invitation to be their ${roleName(o.type)}. To finish, verify your identity with a photo ID and a selfie. It takes about two minutes.`
    : `${o.ownerName} named you as their ${roleName(o.type)}. To accept, sign in, verify your identity with a photo ID and a selfie (about two minutes), then confirm. This link replaces the one in the first email.`;
  return build("contact_id_reminder", {
    contact_name: o.contactName, owner_name: o.ownerName, role: roleName(o.type), link: o.link, deadline, lead,
  }, T_contact_id_reminder);
}

// ── Messages ────────────────────────────────────────────────────────────

const T_loved_one = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.recipient_name ? `${r.recipient_name}, ` : ""}a message from ${r.sender_name}`,
  title: v.title || "A message for you",
  body: `
      <p style="margin:0 0 20px;line-height:1.6;">${v.lead}</p>
      ${buttonHtml(v.link, "Open the message")}
      <p style="margin:0;color:#6e7781;font-size:13px;">This private link works for ${v.days} days. Please don't forward this email: anyone with the link can open the message.</p>`,
});
/** A Message to Loved Ones reaching its recipient (lib/messageDelivery.ts). */
export function lovedOneMessageEmail(o: {
  senderName: string; recipientName: string; title: string; medium: string; link: string; days: number; afterPassing: boolean;
}): Msg {
  const kind = o.medium === "video" ? "a video message" : o.medium === "voice" ? "a voice message" : "a letter";
  const lead = o.afterPassing
    ? `${o.senderName} recorded ${kind} for you before they passed, and asked ${APP_NAME} to deliver it to you now.`
    : `${o.senderName} left ${kind} for you with ${APP_NAME}, to be delivered today.`;
  return build("loved_one_message", {
    sender_name: o.senderName, recipient_name: o.recipientName, title: o.title, link: o.link, days: String(o.days), lead,
  }, T_loved_one);
}

const T_receipts = (v: Vars, r: Vars): Rendered => ({
  subject: `${r.period} receipts from ${r.owner}`,
  title: `${v.period} receipts`,
  body: `
      ${P(v.lead)}
      ${v.csv ? P(v.csv) : ""}
      ${v.images_html}
      <p style="margin:0;color:#6e7781;font-size:13px;">Questions about these receipts? Reply to this email to reach ${v.owner_email}.</p>`,
});
/** A month of receipts sent to the owner's accountant (routes/receipts.ts). */
export function receiptPackageEmail(o: {
  ownerName: string; ownerEmail: string; period: string; count: number; total: string;
  images: { label: string; url: string }[]; linkDays: number; csvAttached: boolean;
}): Msg {
  const owner = o.ownerName || o.ownerEmail;
  const lead = `${owner} shared their ${o.period} receipts with you through ${APP_NAME}: ${o.count} receipt${o.count === 1 ? "" : "s"}, ${o.total} in total.`;
  const images_html = o.images.length
    ? `<p style="margin:0 0 8px;line-height:1.6;">The receipt images below can be opened for ${o.linkDays} days.</p><ul style="margin:0 0 16px;padding-left:18px;line-height:1.8;">${o.images.map((i) => `<li><a href="${esc(i.url)}" style="color:${BRAND};">${esc(i.label)}</a></li>`).join("")}</ul>`
    : "";
  return build("receipt_package", {
    owner, owner_email: o.ownerEmail, period: o.period, lead, csv: o.csvAttached ? "A spreadsheet (CSV) of every receipt is attached." : "", images_html,
  }, T_receipts, { replyTo: o.ownerEmail });
}

// ── Partners ────────────────────────────────────────────────────────────

const T_partner_welcome = (v: Vars): Rendered => ({
  subject: `Your ${APP_NAME} partner dashboard is ready`,
  title: "Your partner dashboard is ready",
  mailbox: PARTNERSHIPS,
  body: `
      ${P(`Dear ${v.contact_name},`)}
      ${P(`${v.organization} is now a ${APP_NAME} partner. You start on Tier ${v.tier}: ${v.rate}% of what every member you refer pays for their plan, for as long as they stay subscribed. Your tier rises automatically at 51 and 101 active accounts.`)}
      ${P("Your partner dashboard has your referral link, the accounts you've referred, your earnings, your payouts and your company profile.")}
      ${v.login_html}
      ${buttonHtml(v.link, "Open my partner dashboard")}
      <p style="margin:0;color:#6e7781;font-size:13px;">You don't need a member account: this sign-in opens your partner dashboard only.</p>`,
});
/** The partner's welcome: dashboard link and how to sign in. With a
 *  temporary password when the account was just created for them. */
export function partnerWelcomeEmail(o: {
  contactName: string; organization: string; tier: number; rate: number; link: string;
  loginEmail: string; tempPassword?: string | null;
}): Msg {
  const login_html = o.tempPassword
    ? `<div style="margin:0 0 20px;padding:16px 18px;background:#f4f5f7;border-radius:10px;line-height:1.8;">
        <div style="font-weight:700;margin-bottom:4px;">Your login</div>
        <div>Email: <strong>${esc(o.loginEmail)}</strong></div>
        <div>Temporary password: <strong style="font-family:monospace;font-size:15px;">${esc(o.tempPassword)}</strong></div>
        <div style="color:#6e7781;font-size:13px;margin-top:6px;">You'll choose your own password the first time you sign in. Keep this email private.</div>
      </div>`
    : P(`Sign in with <strong>${esc(o.loginEmail)}</strong> and the password you already use for ${APP_NAME}.`);
  return build("partnership_welcome", {
    contact_name: o.contactName || o.organization, organization: o.organization, tier: String(o.tier), rate: String(o.rate),
    link: o.link, login_html,
  }, T_partner_welcome, { replyTo: PARTNERSHIPS });
}

// ── Links ───────────────────────────────────────────────────────────────

/** Where links in outgoing mail point: the page it was sent from, so a link
 *  issued on a staging or preview site leads back to that same site, but
 *  only when that page is one of ours (lib/origins.ts). The Origin header is
 *  set by the caller, so trusting any value let anyone make our mail server
 *  send invite links that point at their own domain. */
export function linkOrigin(originHeader: string | undefined): string {
  return isTrustedLinkOrigin(originHeader) ? originOf(originHeader)! : defaultOrigin();
}

// ── Billing ─────────────────────────────────────────────────────────────
// Stripe sends receipts. These are the few billing emails the app sends
// itself, each once per event (lib/billing/notify.ts).

const T_payment_failed = (v: Vars, r: Vars): Rendered => ({
  subject: `Payment failed for ${r.product}`,
  title: "Your payment didn't go through",
  body: `
      ${P(`We couldn't take the ${v.amount} payment for ${v.product}. Your account stays open while we retry the card over the next few days.`)}
      <p style="margin:0 0 20px;line-height:1.6;">Please update your card so nothing is interrupted.</p>
      ${buttonHtml(v.link, "Update payment method")}`,
});
/** A renewal payment failed. Stripe retries the card on its own schedule. */
export function paymentFailedEmail(o: { productName: string; amount: string; manageUrl: string }): Msg {
  return build("billing_payment_failed", { product: o.productName, amount: o.amount, link: o.manageUrl }, T_payment_failed);
}

const T_overage = (v: Vars): Rendered => ({
  subject: "Storage overage payment failed",
  title: "Storage overage payment failed",
  body: `
      <p style="margin:0 0 20px;line-height:1.6;">We couldn't take the ${v.amount} storage overage payment. Until it's paid, new uploads are limited to your plan's included storage. Everything already stored is safe.</p>
      ${buttonHtml(v.link, "Pay or update card")}`,
});
/** A storage overage invoice was declined; uploads beyond the plan stop. */
export function overageDeclinedEmail(o: { amount: string; manageUrl: string }): Msg {
  return build("billing_overage_declined", { amount: o.amount, link: o.manageUrl }, T_overage);
}

const T_renewal = (v: Vars, r: Vars): Rendered => ({
  subject: `Your ${r.product} renews on ${r.date}`,
  title: "Upcoming renewal",
  body: `
      ${P(`${v.product} renews on ${v.date}, and your card will be charged ${v.amount}.`)}
      <p style="margin:0 0 20px;line-height:1.6;">If you'd like to cancel, you can do it any time before then in Usage &amp; Billing → Manage billing. Cancelling stops the renewal; your plan stays active until the end of the current year.</p>
      ${buttonHtml(v.link, "Manage billing")}`,
});
/** Sent ahead of an annual renewal (invoice.upcoming). */
export function renewalReminderEmail(o: { productName: string; amount: string; date: string; manageUrl: string }): Msg {
  return build("billing_renewal_reminder", { product: o.productName, amount: o.amount, date: o.date, link: o.manageUrl }, T_renewal);
}

const T_lapse = (v: Vars, r: Vars): Rendered => ({
  subject: r.days_left === "1"
    ? `Final notice: your ${APP_NAME} vault will be deleted tomorrow`
    : `Your ${APP_NAME} vault will be deleted on ${r.delete_on}`,
  title: r.days_left === "1" ? "Final notice: your vault will be deleted tomorrow" : "Your vault is scheduled for deletion",
  body: `
      ${P(`Your ${APP_NAME} plan has ended, and your vault has been locked since ${v.locked_on}. As our Privacy Policy explains, a vault that isn't renewed is permanently deleted after a grace period.`)}
      <p style="margin:0 0 16px;line-height:1.6;font-weight:600;">Your vault and everything in it will be permanently deleted on ${v.delete_on} (${v.when}). This can't be undone.</p>
      <p style="margin:0 0 20px;line-height:1.6;">Everything is still there. To keep it, choose a plan before then.</p>
      ${buttonHtml(v.link, "Keep my vault")}`,
});
/** Privacy Policy §6: a lapsed vault is deleted after its grace period. Sent
 *  30, 7 and 1 day before (lib/lapsedCleanup.ts). */
export function lapseWarningEmail(o: { daysLeft: 30 | 7 | 1; deleteOn: string; lockedOn: string; reactivateUrl: string }): Msg {
  return build("retention_lapse_warning", {
    days_left: String(o.daysLeft), delete_on: o.deleteOn, locked_on: o.lockedOn, link: o.reactivateUrl,
    when: o.daysLeft === 1 ? "tomorrow" : `in ${o.daysLeft} days`,
  }, T_lapse);
}

// ── The catalog Admin → Email Templates reads ──────────────────────────
// Each entry renders the real email with {{variable}} placeholders, so the
// editor starts from the wording members actually receive.

const ph = (names: string[]): Vars => Object.fromEntries(names.map((n) => [n, `{{${n}}}`]));
type CatalogEntry = { render: (v: Vars, r: Vars) => Rendered; vars: string[]; note?: string; sample?: Vars };
const NOTICE_VARS = ["name", "heading", "message_html", "button_html", "footnote"];
const NOTICE_NOTE = "This email is sent for several events. {{message_html}} holds each event's own wording and {{button_html}} its button; edit the words around them.";
const LINK = (p: string) => `${SITE_URL}${p}`;

export const EMAIL_CATALOG: Record<string, CatalogEntry> = {
  otp: { render: T_otp, vars: ["code", "minutes"], sample: { code: "482910", minutes: "10" } },
  vault_reset: { render: T_vault_reset, vars: ["link", "minutes"], sample: { link: LINK("/vault-reset/…"), minutes: "30" } },
  admin_invite: { render: T_admin_invite, vars: ["name", "role", "link", "invited_by"], sample: { name: "Alex Rivera", role: "Support Agent", link: LINK("/admin/invite/…"), invited_by: "Final Pass Down admin" } },
  contact_invite: {
    render: T_contact_invite,
    vars: ["contact_name", "owner_name", "role", "role_meaning", "accept_link", "decline_link", "days", "id_days"],
    sample: { contact_name: "Sarah Johnson", owner_name: "James Doe", role: "Legacy Contact", role_meaning: "A Legacy Contact is the person trusted to receive access to their vault after their passing. Nothing is shared with you today.", accept_link: LINK("/contact-accept/…?answer=yes"), decline_link: LINK("/contact-accept/…?answer=no"), days: "30", id_days: "7" },
  },
  contact_invite_response: {
    render: T_contact_response, vars: ["owner_name", "contact_name", "contact_email", "role", "answer", "when", "next", "link"],
    sample: { owner_name: "James Doe", contact_name: "Sarah Johnson", contact_email: "sarah@example.com", role: "Legacy Contact", answer: "accepted", when: "Dec 16, 2026", next: "They verified their identity with Didit before accepting, so they are now your verified Legacy Contact.", link: LINK("/dashboard?page=contacts-legacy") },
  },
  contact_invite_verified: {
    render: T_contact_verified, vars: ["owner_name", "contact_name", "role", "link"],
    sample: { owner_name: "James Doe", contact_name: "Sarah Johnson", role: "Legacy Contact", link: LINK("/dashboard?page=contacts-legacy") },
  },
  contact_invite_expired: {
    render: T_contact_expired, vars: ["owner_name", "contact_name", "role", "id_days", "link"],
    sample: { owner_name: "James Doe", contact_name: "Sarah Johnson", role: "Legacy Contact", id_days: "7", link: LINK("/dashboard?page=contacts-legacy") },
  },
  contact_id_reminder: {
    render: T_contact_id_reminder, vars: ["contact_name", "owner_name", "role", "link", "deadline", "lead"],
    sample: { contact_name: "Sarah Johnson", owner_name: "James Doe", role: "Legacy Contact", link: LINK("/contact-accept/example?answer=yes"), deadline: "You have 2 days left. After that the invitation is cancelled.", lead: "James Doe named you as their Legacy Contact. To accept, sign in, verify your identity with a photo ID and a selfie (about two minutes), then confirm. This link replaces the one in the first email." },
  },
  legacy_claim: {
    render: T_claim_link, vars: ["claimant_name", "deceased_name", "claim_ref", "link", "expires", "note", "lead", "button_label", "more_docs"],
    sample: { claimant_name: "Sarah Johnson", deceased_name: "James Doe", claim_ref: "CLM-1042", link: LINK("/legacy-claim/…"), expires: "Jan 15, 2027", note: "", lead: "We are sorry for your loss. You were named as a legacy contact on James Doe's Final Pass Down account. Use the secure link below to submit the documents needed to claim access.", button_label: "Open the claim portal", more_docs: "no" },
  },
  legacy_access_live: {
    render: T_access_live, vars: ["contact_name", "owner_name", "link", "until", "how"],
    sample: { contact_name: "Sarah Johnson", owner_name: "James Doe", link: LINK("/access"), until: "Dec 16, 2028", how: "Sign in to Final Pass Down with your usual sign-in and open \"Shared with me\"." },
  },
  loved_one_message: {
    render: T_loved_one, vars: ["sender_name", "recipient_name", "title", "link", "days", "lead"],
    sample: { sender_name: "James Doe", recipient_name: "Emma", title: "For your 18th birthday", link: LINK("/message/…"), days: "30", lead: "James Doe left a letter for you with Final Pass Down, to be delivered today." },
  },
  receipt_package: {
    render: T_receipts, vars: ["owner", "owner_email", "period", "lead", "csv", "images_html"],
    sample: { owner: "James Doe", owner_email: "james@example.com", period: "November 2026", lead: "James Doe shared their November 2026 receipts with you through Final Pass Down: 12 receipts, $1,284.50 in total.", csv: "A spreadsheet (CSV) of every receipt is attached.", images_html: "" },
  },
  partnership_welcome: {
    render: T_partner_welcome, vars: ["contact_name", "organization", "tier", "rate", "link", "login_html"],
    sample: { contact_name: "Rebecca Hayes", organization: "Greenfield Law Offices", tier: "1", rate: "20", link: LINK("/partner/login"), login_html: `<div style="margin:0 0 20px;padding:16px 18px;background:#f4f5f7;border-radius:10px;line-height:1.8;"><div style="font-weight:700;margin-bottom:4px;">Your login</div><div>Email: <strong>rebecca@example.com</strong></div><div>Temporary password: <strong style="font-family:monospace;font-size:15px;">Kp7x-Mq2v-T9wz</strong></div></div>` },
  },
  billing_payment_failed: { render: T_payment_failed, vars: ["product", "amount", "link"], sample: { product: "Family Archive plan", amount: "$24.99", link: LINK("/dashboard?page=storage-usage") } },
  billing_overage_declined: { render: T_overage, vars: ["amount", "link"], sample: { amount: "$4.20", link: LINK("/dashboard?page=storage-usage") } },
  billing_renewal_reminder: { render: T_renewal, vars: ["product", "amount", "date", "link"], sample: { product: "Family Archive (yearly)", amount: "$249.90", date: "Jan 1, 2027", link: LINK("/dashboard?page=storage-usage") } },
  retention_lapse_warning: { render: T_lapse, vars: ["days_left", "delete_on", "locked_on", "link", "when"], sample: { days_left: "7", delete_on: "Jan 30, 2027", locked_on: "Dec 1, 2026", link: LINK("/dashboard"), when: "in 7 days" } },
  legacy_claim_alert: { render: T_alert, vars: ["prefix", "title", "lines_html", "mailbox"], note: "Staff alert. {{lines_html}} holds the details of each event.", sample: { prefix: "[Claims]", title: "Claimant locked out of the security check", lines_html: "<p>Claim CLM-1042 needs a person.</p>", mailbox: MAILBOX.claims } },
  billing_admin_alert: { render: T_alert, vars: ["prefix", "title", "lines_html", "mailbox"], note: "Staff alert. {{lines_html}} holds the details of each event.", sample: { prefix: "[Billing]", title: "Dispute opened", lines_html: "<p>A $24.99 charge was disputed.</p>", mailbox: MAILBOX.admin } },
  system_health_alert: { render: T_alert, vars: ["prefix", "title", "lines_html", "mailbox"], note: "Staff alert. {{lines_html}} holds the details of each event.", sample: { prefix: "[System Health]", title: "Stripe is down", lines_html: "<p>Stripe failed 2 checks in a row.</p>", mailbox: MAILBOX.admin } },
  id_decision: { render: T_review, vars: ["name", "heading", "lead", "reason", "next", "mailbox"], note: "Sent when an ID is verified or refused; {{lead}} and {{reason}} change with the decision.", sample: { name: "Sarah Johnson", heading: "Your ID was verified", lead: "Our team verified your ID.", reason: "", next: "You don't need to do anything else.", mailbox: MAILBOX.verify } },
  claim_decision: { render: T_review, vars: ["name", "heading", "lead", "reason", "next", "mailbox"], note: "Sent when a legacy claim is approved or refused; {{lead}} and {{reason}} change with the decision.", sample: { name: "Sarah Johnson", heading: "Your legacy claim was approved", lead: "Your claim was approved.", reason: "", next: "We'll email you when access opens.", mailbox: MAILBOX.claims } },
};
// Every category sent through noticeEmail().
for (const c of ["concierge_session", "concierge_message", "concierge_waiver", "identity-verification", "partner_invite", "wl_invite",
  "reminder_digest", "storage_alert", "disaster-recovery", "concierge-staff", "announcement"]) {
  EMAIL_CATALOG[c] = {
    render: T_notice, vars: NOTICE_VARS, note: NOTICE_NOTE,
    sample: { name: "James Doe", heading: "Example notice", message_html: "<p style=\"margin:0 0 16px;line-height:1.6;\">This is where the event's own message goes.</p>", button_html: buttonHtml(LINK("/dashboard"), "Open Final Pass Down"), footnote: "" },
  };
}

/** The standard email for a category, with {{placeholders}} (editor) and
 *  with sample values (preview). Null when the category isn't catalogued. */
export function standardEmail(category: string): { subject: string; body: string; preview: string; previewSubject: string; variables: string[]; note: string | null } | null {
  const e = EMAIL_CATALOG[category];
  if (!e) return null;
  const p = ph(e.vars);
  const out = e.render(p, p);
  const sample = { ...p, ...(e.sample ?? {}) };
  const s = e.render(htmlVars(sample), sample);
  return {
    subject: out.subject,
    body: headingHtml(out.title) + out.body,
    preview: frame(headingHtml(s.title) + s.body, s.mailbox ?? MAILBOX.support),
    previewSubject: s.subject,
    variables: [...e.vars, "app_name"],
    note: e.note ?? null,
  };
}

/** A body (with placeholders) filled with a category's sample values and
 *  framed, for the editor's preview of an edited template. */
export function previewTemplate(category: string, subject: string, body: string): { subject: string; html: string } {
  const e = EMAIL_CATALOG[category];
  const sample: Vars = { ...(e ? ph(e.vars) : {}), ...(e?.sample ?? {}), app_name: APP_NAME };
  const std = e ? e.render(htmlVars(sample), sample) : null;
  const rawFill = { ...sample, subject: std?.subject ?? "" };
  const inner = body.trim() === "{{content}}" && std ? headingHtml(std.title) + std.body : fill(body.replace("{{content}}", std ? headingHtml(std.title) + std.body : ""), htmlVars(sample));
  return { subject: fill(subject, rawFill), html: frame(inner, std?.mailbox ?? MAILBOX.support) };
}
