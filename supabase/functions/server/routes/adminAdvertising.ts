// Admin → Advertising (lib/advertising.ts, client list 12-19 item 33),
// mounted at /admin/sponsors and gated by the "advertising" module
// (index.tsx). Every change lands in the Audit Log, which is also where this
// screen's History comes from.
//
//   GET    /                    settings, totals, campaigns, advertisers, placements, history
//   PUT    /settings            master switch, default label, placement switches
//   POST   /advertisers         PUT, DELETE /advertisers/:id
//   POST   /images              a one-time upload link for a banner image
//   POST   /campaigns           PUT, PATCH (on/off), DELETE /campaigns/:id
import { Hono, type Context } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import type { AdminUser } from "../middleware/adminAuth.ts";
import {
  AD_BUCKET, AD_PLACEMENTS, getAdSettings, IMAGE_KEY, imageUrl, isLive, isPlacement, isSafeDestination, MAX_ROTATION_WEIGHT,
  placementOn, saveAdSettings, type AdSettings, type CampaignRow,
} from "../lib/advertising.ts";

const advertising = new Hono();

const CAMPAIGN_STATUSES = ["draft", "scheduled", "active", "paused", "completed", "archived"];
const ADVERTISER_STATUSES = ["prospect", "active", "paused", "archived"];
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type Body = Record<string, unknown>;
class Invalid extends Error {}

const adminOf = (c: Context) => c.get("admin" as never) as AdminUser;
async function bodyOf(c: Context): Promise<Body> {
  const b = await c.req.json().catch(() => null);
  return b && typeof b === "object" ? b as Body : {};
}
/** What the History tab and the Audit Log say about a change. */
const note = (c: Context, event: string, meta: Body = {}) => c.set("auditMeta" as never, { event, ...meta } as never);

function text(b: Body, key: string, label: string, max: number, required = false): string {
  const v = typeof b[key] === "string" ? (b[key] as string).trim() : "";
  if (required && !v) throw new Invalid(`${label} is needed.`);
  if (v.length > max) throw new Invalid(`${label} can be up to ${max} characters.`);
  return v;
}
function whole(b: Body, key: string, label: string, min: number, max: number): number | null {
  const v = b[key];
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new Invalid(`${label} must be a whole number from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}.`);
  }
  return v;
}
function oneOf(b: Body, key: string, label: string, allowed: string[], fallback: string): string {
  const v = b[key] ?? fallback;
  if (typeof v !== "string" || !allowed.includes(v)) throw new Invalid(`${label} isn't valid.`);
  return v;
}

/** Runs a handler; a validation problem is a 400 with its own words. */
const guarded = (fn: (c: Context) => Promise<Response>) => async (c: Context) => {
  try {
    return await fn(c);
  } catch (err) {
    if (err instanceof Invalid) return c.json({ error: err.message }, 400);
    console.error("advertising:", err);
    return c.json({ error: "That didn't work. Please try again." }, 500);
  }
};
const GONE = { campaign: "That campaign is no longer here.", advertiser: "That advertiser is no longer here." };

// ── Overview ────────────────────────────────────────────────────────────

advertising.get("/", guarded(async (c) => {
  const db = adminClient();
  const [settings, campaigns, advertisers, metrics, history] = await Promise.all([
    getAdSettings(),
    db.from("ad_campaigns").select("*, advertisers(name, status)").is("deleted_at", null).order("updated_at", { ascending: false }).limit(500),
    db.from("advertisers").select("id, name, status, website, contact_name, contact_email, notes").is("deleted_at", null).order("name"),
    db.rpc("ad_metrics"),
    db.from("audit_logs").select("id, actor_email, metadata, created_at").eq("target_type", "sponsors").order("created_at", { ascending: false }).limit(50),
  ]);
  for (const r of [campaigns, advertisers, metrics, history]) if (r.error) throw new Error(r.error.message);

  type Metric = { campaign_id: string | null; placement: string | null; impressions: number; clicks: number; reach: number };
  const counted = (metrics.data ?? []) as Metric[];
  const figures = (m?: Metric) => {
    const impressions = Number(m?.impressions ?? 0), clicks = Number(m?.clicks ?? 0);
    return { impressions, clicks, reach: Number(m?.reach ?? 0), ctr: impressions ? (clicks / impressions) * 100 : 0 };
  };
  const perPlacement = new Map<string, { impressions: number; clicks: number }>();
  for (const m of counted) {
    if (!m.placement) continue;
    const p = perPlacement.get(m.placement) ?? { impressions: 0, clicks: 0 };
    perPlacement.set(m.placement, { impressions: p.impressions + Number(m.impressions), clicks: p.clicks + Number(m.clicks) });
  }

  const list = ((campaigns.data ?? []) as unknown as CampaignRow[]).map((k) => ({
    id: k.id, name: k.name, advertiserId: k.advertiser_id, advertiser: k.advertisers?.name ?? "", status: k.status, enabled: k.enabled,
    startsAt: k.starts_at, endsAt: k.ends_at, placements: k.placements, priority: k.priority, rotationWeight: k.rotation_weight,
    headline: k.headline, description: k.description, callToAction: k.call_to_action, sponsorLabel: k.sponsor_label,
    destinationUrl: k.destination_url, altText: k.alt_text,
    desktopImage: k.desktop_image ? { key: k.desktop_image, url: imageUrl(k.desktop_image) } : null,
    mobileImage: k.mobile_image ? { key: k.mobile_image, url: imageUrl(k.mobile_image) } : null,
    impressionGoal: k.impression_goal, contractValueCents: k.contract_value_cents,
    // Showing right now in at least one place.
    live: isLive(k) && k.placements.some((p) => isPlacement(p) && placementOn(settings, p)),
    ...figures(counted.find((m) => m.campaign_id === k.id && !m.placement)),
  }));

  return c.json({
    settings,
    metrics: { campaigns: list.length, live: list.filter((k) => k.live).length, ...figures(counted.find((m) => !m.campaign_id)) },
    campaigns: list,
    advertisers: (advertisers.data ?? []).map((a) => ({
      id: a.id, name: a.name, status: a.status, website: a.website ?? "", contactName: a.contact_name ?? "", contactEmail: a.contact_email ?? "",
      notes: a.notes, campaigns: list.filter((k) => k.advertiserId === a.id).length,
    })),
    placements: AD_PLACEMENTS.map((p) => ({
      ...p, live: placementOn(settings, p.id) ? list.filter((k) => k.live && k.placements.includes(p.id)).length : 0,
      ...(perPlacement.get(p.id) ?? { impressions: 0, clicks: 0 }),
    })),
    history: (history.data ?? []).filter((h) => (h.metadata as Body | null)?.event)
      .map((h) => ({ id: h.id, by: h.actor_email, at: h.created_at, meta: h.metadata })),
  });
}));

// ── Settings ────────────────────────────────────────────────────────────

advertising.put("/settings", guarded(async (c) => {
  const b = await bodyOf(c);
  const before = await getAdSettings();
  const next: AdSettings = {
    enabled: typeof b.enabled === "boolean" ? b.enabled : before.enabled,
    defaultSponsorLabel: "defaultSponsorLabel" in b ? text(b, "defaultSponsorLabel", "The default label", 40, true) : before.defaultSponsorLabel,
    placementsOff: Array.isArray(b.placementsOff) ? [...new Set(b.placementsOff.filter(isPlacement))] : before.placementsOff,
  };
  await saveAdSettings(next, adminOf(c).id);
  const changed: string[] = [];
  if (next.enabled !== before.enabled) changed.push(`all advertising ${next.enabled ? "on" : "off"}`);
  if (next.defaultSponsorLabel !== before.defaultSponsorLabel) changed.push(`default label “${next.defaultSponsorLabel}”`);
  for (const p of AD_PLACEMENTS) {
    const on = !next.placementsOff.includes(p.id);
    if (on === before.placementsOff.includes(p.id)) changed.push(`${p.area}: ${p.label} ${on ? "on" : "off"}`);
  }
  note(c, "settings_changed", { changed });
  return c.json({ settings: next });
}));

// ── Advertisers ─────────────────────────────────────────────────────────

function advertiserFrom(b: Body) {
  const website = text(b, "website", "The website", 500), email = text(b, "contactEmail", "The contact email", 254);
  if (website && !isSafeDestination(website)) throw new Invalid("The website must be a full https:// address.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Invalid("That contact email doesn't look right.");
  return {
    name: text(b, "name", "The advertiser's name", 120, true), status: oneOf(b, "status", "The status", ADVERTISER_STATUSES, "active"),
    website: website || null, contact_name: text(b, "contactName", "The contact name", 120) || null, contact_email: email || null,
    notes: text(b, "notes", "The notes", 2000),
  };
}

advertising.post("/advertisers", guarded(async (c) => {
  const row = advertiserFrom(await bodyOf(c)), by = adminOf(c).id;
  const { data, error } = await adminClient().from("advertisers").insert({ ...row, created_by: by, updated_by: by }).select("id").single();
  if (error) throw new Error(error.message);
  note(c, "advertiser_added", { name: row.name });
  return c.json({ id: data.id }, 201);
}));

advertising.put("/advertisers/:id", guarded(async (c) => {
  const row = advertiserFrom(await bodyOf(c));
  const { data, error } = await adminClient().from("advertisers").update({ ...row, updated_by: adminOf(c).id, updated_at: new Date().toISOString() })
    .eq("id", c.req.param("id")!).is("deleted_at", null).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return c.json({ error: GONE.advertiser }, 404);
  note(c, "advertiser_saved", { name: row.name });
  return c.json({ id: data.id });
}));

// Only once none of its campaigns is left running (archive or remove them first).
advertising.delete("/advertisers/:id", guarded(async (c) => {
  const db = adminClient(), id = c.req.param("id")!;
  const { count, error: countError } = await db.from("ad_campaigns").select("id", { count: "exact", head: true })
    .eq("advertiser_id", id).is("deleted_at", null).neq("status", "archived");
  if (countError) throw new Error(countError.message);
  if (count) return c.json({ error: "This advertiser still has campaigns. Archive or remove them first." }, 409);
  const { data, error } = await db.from("advertisers").update({ deleted_at: new Date().toISOString(), updated_by: adminOf(c).id })
    .eq("id", id).is("deleted_at", null).select("name").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return c.json({ error: GONE.advertiser }, 404);
  note(c, "advertiser_removed", { name: data.name });
  return c.json({ ok: true });
}));

// ── Banner images ───────────────────────────────────────────────────────

// The browser sends the file straight to storage with this one-time link; the
// bucket itself refuses anything but PNG, JPEG and WebP up to 5 MB. Saving the
// campaign then checks that the file arrived.
advertising.post("/images", guarded(async (c) => {
  const b = await bodyOf(c);
  const ext = IMAGE_TYPES[String(b.mime)];
  if (!ext) throw new Invalid("Use a PNG, JPEG or WebP image.");
  if (typeof b.sizeBytes !== "number" || b.sizeBytes <= 0 || b.sizeBytes > MAX_IMAGE_BYTES) throw new Invalid("Banner images can be up to 5 MB.");
  const key = `${crypto.randomUUID()}.${ext}`;
  const { data, error } = await adminClient().storage.from(AD_BUCKET).createSignedUploadUrl(key);
  if (error || !data) throw new Error(error?.message ?? "no upload link");
  return c.json({ key, token: data.token, url: imageUrl(key), bucket: AD_BUCKET }, 201);
}));

// ── Campaigns ───────────────────────────────────────────────────────────

function campaignFrom(b: Body) {
  const starts = Date.parse(String(b.startsAt ?? "")), ends = Date.parse(String(b.endsAt ?? ""));
  if (Number.isNaN(starts)) throw new Invalid("Pick a start date.");
  if (Number.isNaN(ends)) throw new Invalid("Pick an end date.");
  if (ends <= starts) throw new Invalid("The end must be after the start.");
  const placements: string[] = Array.isArray(b.placements) ? [...new Set(b.placements.filter(isPlacement))] : [];
  if (!placements.length) throw new Invalid("Choose at least one place to show it.");
  const destination = text(b, "destinationUrl", "The link", 2000, true);
  if (!isSafeDestination(destination)) throw new Invalid("The link must be a full https:// address.");
  const image = (key: string): string | null => {
    const v = b[key];
    if (v === null || v === undefined || v === "") return null;
    if (typeof v !== "string" || !IMAGE_KEY.test(v)) throw new Invalid("That image isn't valid. Choose it again.");
    return v;
  };
  return {
    name: text(b, "name", "The campaign name", 160, true), advertiser_id: typeof b.advertiserId === "string" ? b.advertiserId : "",
    status: oneOf(b, "status", "The status", CAMPAIGN_STATUSES, "draft"), enabled: b.enabled !== false,
    starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(), placements,
    priority: whole(b, "priority", "Priority", -1000, 1000) ?? 0,
    rotation_weight: whole(b, "rotationWeight", "Share of turns", 1, MAX_ROTATION_WEIGHT) ?? 1,
    headline: text(b, "headline", "A headline", 120, true), description: text(b, "description", "The description", 300),
    call_to_action: text(b, "callToAction", "The button text", 40) || "Learn more", sponsor_label: text(b, "sponsorLabel", "The sponsor label", 40),
    destination_url: destination, alt_text: text(b, "altText", "The image description", 250, true),
    desktop_image: image("desktopImage"), mobile_image: image("mobileImage"),
    impression_goal: whole(b, "impressionGoal", "The view goal", 1, 1_000_000_000),
    contract_value_cents: whole(b, "contractValueCents", "The contract value", 0, 1_000_000_000),
  };
}
type CampaignInput = ReturnType<typeof campaignFrom>;

/** Refuses an advertiser that is gone and an image that never finished uploading. */
async function checkRefs(k: CampaignInput, alreadyThere: (string | null)[] = []) {
  const db = adminClient();
  const { data: adv } = /^[0-9a-f-]{36}$/i.test(k.advertiser_id)
    ? await db.from("advertisers").select("id").eq("id", k.advertiser_id).is("deleted_at", null).maybeSingle() : { data: null };
  if (!adv) throw new Invalid("Pick an advertiser.");
  for (const key of [k.desktop_image, k.mobile_image]) {
    if (key && !alreadyThere.includes(key) && !(await db.storage.from(AD_BUCKET).exists(key)).data) {
      throw new Invalid("A banner image didn't finish uploading. Choose it again.");
    }
  }
}

advertising.post("/campaigns", guarded(async (c) => {
  const row = campaignFrom(await bodyOf(c)), by = adminOf(c).id;
  await checkRefs(row);
  const { data, error } = await adminClient().from("ad_campaigns").insert({ ...row, created_by: by, updated_by: by }).select("id").single();
  if (error) throw new Error(error.message);
  note(c, "campaign_added", { name: row.name });
  return c.json({ id: data.id }, 201);
}));

/** How the History names each field that changed. */
const FIELD_LABELS: [keyof CampaignInput, string][] = [
  ["name", "name"], ["advertiser_id", "advertiser"], ["status", "status"], ["enabled", "on/off"], ["starts_at", "start"], ["ends_at", "end"],
  ["placements", "places"], ["priority", "priority"], ["rotation_weight", "share of turns"], ["headline", "headline"], ["description", "description"],
  ["call_to_action", "button text"], ["sponsor_label", "sponsor label"], ["destination_url", "link"], ["alt_text", "image description"],
  ["desktop_image", "computer image"], ["mobile_image", "phone image"], ["impression_goal", "view goal"], ["contract_value_cents", "contract value"],
];

advertising.put("/campaigns/:id", guarded(async (c) => {
  const db = adminClient(), id = c.req.param("id")!;
  const row = campaignFrom(await bodyOf(c));
  const { data: before, error: readError } = await db.from("ad_campaigns").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!before) return c.json({ error: GONE.campaign }, 404);
  await checkRefs(row, [before.desktop_image, before.mobile_image]);
  const { error } = await db.from("ad_campaigns").update({ ...row, updated_by: adminOf(c).id, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  const same = (key: keyof CampaignInput) => key === "starts_at" || key === "ends_at"
    ? Date.parse(before[key]) === Date.parse(row[key]) : JSON.stringify(before[key]) === JSON.stringify(row[key]);
  note(c, "campaign_saved", { name: row.name, changed: FIELD_LABELS.filter(([key]) => !same(key)).map(([, label]) => label) });
  // A replaced image isn't used anywhere else.
  const unused = [before.desktop_image, before.mobile_image].filter((k) => k && k !== row.desktop_image && k !== row.mobile_image) as string[];
  if (unused.length) {
    const { error: cleanup } = await db.storage.from(AD_BUCKET).remove(unused);
    if (cleanup) console.error("banner image cleanup:", cleanup.message);
  }
  return c.json({ id });
}));

advertising.patch("/campaigns/:id", guarded(async (c) => {
  const b = await bodyOf(c);
  if (typeof b.enabled !== "boolean") throw new Invalid("Say whether it is on or off.");
  const { data, error } = await adminClient().from("ad_campaigns").update({ enabled: b.enabled, updated_by: adminOf(c).id, updated_at: new Date().toISOString() })
    .eq("id", c.req.param("id")!).is("deleted_at", null).select("name").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return c.json({ error: GONE.campaign }, 404);
  note(c, b.enabled ? "campaign_on" : "campaign_off", { name: data.name });
  return c.json({ ok: true });
}));

// Leaves the screen and stops showing; its counted views and clicks stay.
advertising.delete("/campaigns/:id", guarded(async (c) => {
  const { data, error } = await adminClient().from("ad_campaigns")
    .update({ deleted_at: new Date().toISOString(), enabled: false, updated_by: adminOf(c).id })
    .eq("id", c.req.param("id")!).is("deleted_at", null).select("name").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return c.json({ error: GONE.campaign }, 404);
  note(c, "campaign_removed", { name: data.name });
  return c.json({ ok: true });
}));

export default advertising;
