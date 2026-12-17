// Backs Admin → Email Templates (EmailTemplates.tsx). One row per email the
// platform sends (migrations 052 and 20261216120001).
//
//   GET  /                 every template, with the STANDARD email for it:
//                          the real wording with {{variables}}, a preview with
//                          sample values, and the variables it can use
//   PUT  /:id              save the subject/body (or switch it on/off)
//   POST /:id/preview      render an edited subject/body with sample values
//   POST /:id/test         email that preview to the signed-in admin
//
// A template whose subject is {{subject}} and body {{content}} sends the
// standard email. Anything else replaces it (lib/email.ts applyTemplate).
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import {
  EMAIL_CONFIGURED, EMAIL_NOT_CONFIGURED_MESSAGE, clearTemplateCache, previewTemplate, sendEmail, standardEmail,
} from "../lib/email.ts";

const emailTemplates = new Hono();

const MAX_HTML = 60_000;

// GET /admin/email-templates?category=
emailTemplates.get("/", async (c) => {
  const category = c.req.query("category");
  let q = adminClient().from("email_templates").select("*").order("category").order("name");
  if (category && category !== "All") q = q.eq("category", category);

  const { data, error } = await q;
  if (error) return c.json({ error: error.message }, 500);
  const templates = (data ?? []).map((t: Record<string, unknown>) => {
    const std = standardEmail(String(t.trigger_event ?? t.id));
    const customized = !(String(t.subject ?? "").trim() === "{{subject}}" && String(t.html ?? "").trim() === "{{content}}");
    return { ...t, customized, standard: std };
  });
  return c.json({ templates });
});

// PUT /admin/email-templates/:id — subject/html/is_active
emailTemplates.put("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if ("subject" in body) {
    const s = String(body.subject ?? "").trim();
    if (!s) return c.json({ error: "The subject can't be empty." }, 400);
    patch.subject = s.slice(0, 300);
  }
  if ("html" in body) {
    const h = String(body.html ?? "").trim();
    if (!h) return c.json({ error: "The email body can't be empty." }, 400);
    if (h.length > MAX_HTML) return c.json({ error: "The email body is too long." }, 400);
    if (/<script[\s>]/i.test(h)) return c.json({ error: "Scripts aren't allowed in an email." }, 400);
    patch.html = h;
  }
  if ("is_active" in body) patch.is_active = Boolean(body.is_active);
  if (Object.keys(patch).length === 0) return c.json({ error: "Nothing to save." }, 400);

  const admin = c.get("admin" as never) as { id: string } | undefined;
  patch.updated_by = admin?.id;

  const { data, error } = await adminClient().from("email_templates").update(patch).eq("id", id).select().maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "Template not found" }, 404);
  clearTemplateCache();
  return c.json({ template: data });
});

// POST /admin/email-templates/:id/preview { subject, html }
emailTemplates.post("/:id/preview", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const { data: row } = await adminClient().from("email_templates").select("trigger_event").eq("id", id).maybeSingle();
  if (!row) return c.json({ error: "Template not found" }, 404);
  const html = String(body.html ?? "").slice(0, MAX_HTML).replace(/<script[\s\S]*?<\/script>/gi, "");
  return c.json(previewTemplate(String(row.trigger_event), String(body.subject ?? "{{subject}}"), html || "{{content}}"));
});

// POST /admin/email-templates/:id/test { subject, html } — to the admin's own address.
emailTemplates.post("/:id/test", async (c) => {
  if (!EMAIL_CONFIGURED) return c.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, 503);
  const admin = c.get("admin" as never) as { email?: string } | undefined;
  if (!admin?.email) return c.json({ error: "Your admin account has no email address." }, 400);
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const { data: row } = await adminClient().from("email_templates").select("trigger_event").eq("id", id).maybeSingle();
  if (!row) return c.json({ error: "Template not found" }, 404);
  const html = String(body.html ?? "").slice(0, MAX_HTML).replace(/<script[\s\S]*?<\/script>/gi, "");
  const p = previewTemplate(String(row.trigger_event), String(body.subject ?? "{{subject}}"), html || "{{content}}");
  const text = p.html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  try {
    await sendEmail({ to: admin.email, subject: `[Test] ${p.subject}`, html: p.html, text });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Send failed" }, 502);
  }
  return c.json({ sent: true, to: admin.email });
});

export default emailTemplates;
