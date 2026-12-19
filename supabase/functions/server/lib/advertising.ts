// Sponsor banners (client list 12-19, item 33), ported from Legacy Parenting:
// first-party banners at fixed places on the website, in the member app and
// in the Partner Portal, run from Admin → Advertising.
//
// The member agreement promises that account details, usage logs and metadata
// never reach advertisers, so nothing in here knows who anyone is: banners are
// picked by placement only, and views and clicks are counted against a hash
// of a random per-tab id (migration 20261219140001).
import { adminClient } from "./supabaseAdmin.ts";
import { sha256Hex } from "./contactLink.ts";

/** Every place a banner can show (components/ads/AdBanner.tsx has the same
 *  ids). Never on sign-in, sign-up, checkout or legal pages, the Secret
 *  Vault, medical, money or legacy pages, Shared with me, messages to loved
 *  ones, or the admin portal. */
export const AD_PLACEMENTS = [
  { id: "site-home", area: "Website", label: "Home page, under the opening banner" },
  { id: "site-how-it-works", area: "Website", label: "How It Works page, between sections" },
  { id: "site-features", area: "Website", label: "Features page, between sections" },
  { id: "site-security", area: "Website", label: "Security page, between sections" },
  { id: "site-pricing", area: "Website", label: "Pricing page, under the plans" },
  { id: "site-affiliates", area: "Website", label: "Affiliate Program page, under the opening banner" },
  { id: "site-partners", area: "Website", label: "Business Partnerships page, under the opening banner" },
  { id: "site-footer", area: "Website", label: "Above the footer on every page except Home" },
  { id: "app-dashboard", area: "Member app", label: "Dashboard, top" },
  { id: "app-calendar", area: "Member app", label: "Life Calendar, top" },
  { id: "app-reminders", area: "Member app", label: "Reminders, top" },
  { id: "app-affiliate", area: "Member app", label: "Affiliate Program, top" },
  { id: "app-lifestyle", area: "Member app", label: "Travel Planner, Favorite Places, Pet Records, Warranties and Utilities, top" },
  { id: "partner-top", area: "Partner Portal", label: "Top of every page" },
] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number]["id"];
const PLACEMENT_IDS = new Set<string>(AD_PLACEMENTS.map((p) => p.id));
export const isPlacement = (v: unknown): v is AdPlacement => typeof v === "string" && PLACEMENT_IDS.has(v);

export const AD_BUCKET = "sponsor-images";
export const MAX_ROTATION_WEIGHT = 20;
/** What an uploaded banner image is called (routes/adminAdvertising.ts makes the name). */
export const IMAGE_KEY = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

// ── Settings (admin_settings 'advertising') ─────────────────────────────

export interface AdSettings {
  /** The master switch: off hides every banner everywhere at once. */
  enabled: boolean;
  /** Shown on a banner whose campaign has no label of its own. */
  defaultSponsorLabel: string;
  /** Placements switched off. Anything not listed is on. */
  placementsOff: AdPlacement[];
}
const SETTINGS_KEY = "advertising";

export function parseAdSettings(raw: string | null | undefined): AdSettings {
  let saved: Partial<AdSettings> | null = null;
  try { saved = raw ? JSON.parse(raw) as Partial<AdSettings> : null; } catch { /* unreadable: the defaults */ }
  return {
    enabled: typeof saved?.enabled === "boolean" ? saved.enabled : true,
    defaultSponsorLabel: typeof saved?.defaultSponsorLabel === "string" && saved.defaultSponsorLabel.trim() ? saved.defaultSponsorLabel : "Sponsored",
    placementsOff: Array.isArray(saved?.placementsOff) ? saved.placementsOff.filter(isPlacement) : [],
  };
}

export async function getAdSettings(): Promise<AdSettings> {
  const { data, error } = await adminClient().from("admin_settings").select("value").eq("key", SETTINGS_KEY).maybeSingle();
  if (error) throw new Error(`advertising settings: ${error.message}`);
  return parseAdSettings(data?.value as string | undefined);
}

export async function saveAdSettings(value: AdSettings, adminId: string): Promise<void> {
  const { error } = await adminClient().from("admin_settings").upsert(
    { key: SETTINGS_KEY, value: JSON.stringify(value), updated_by: adminId, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(`advertising settings: ${error.message}`);
}

// ── Rules ───────────────────────────────────────────────────────────────

/** A banner may only send people to a plain https address: no javascript:, no data:, no login in the link. */
export function isSafeDestination(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".");
}

export function deviceType(userAgent: string): "desktop" | "tablet" | "mobile" {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) return "mobile";
  return "desktop";
}

/** Picks one at random, each counted as many times as its rotation weight (1–20). */
export function pickWeighted<T extends { rotation_weight: number }>(rows: T[], random: () => number = Math.random): T | null {
  const weights = rows.map((r) => Math.min(Math.max(Math.trunc(r.rotation_weight) || 1, 1), MAX_ROTATION_WEIGHT));
  let at = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < rows.length; i++) {
    at -= weights[i];
    if (at < 0) return rows[i];
  }
  return rows.at(-1) ?? null;
}

export interface CampaignRow {
  id: string; advertiser_id: string; name: string; status: string; enabled: boolean; starts_at: string; ends_at: string;
  placements: string[]; priority: number; rotation_weight: number; headline: string; description: string; call_to_action: string;
  sponsor_label: string; destination_url: string; alt_text: string; desktop_image: string | null; mobile_image: string | null;
  impression_goal: number | null; contract_value_cents: number | null;
  advertisers: { name: string; status: string } | null;
}

/** "Scheduled" goes live by itself when its start arrives, the same as "active". */
const RUNNING = ["scheduled", "active"];

/** Can this campaign show right now? The master and placement switches come on top. */
export function isLive(c: Pick<CampaignRow, "enabled" | "status" | "starts_at" | "ends_at" | "advertisers">, now = Date.now()): boolean {
  return c.enabled && RUNNING.includes(c.status) && Date.parse(c.starts_at) <= now && Date.parse(c.ends_at) > now
    && !!c.advertisers && !["paused", "archived"].includes(c.advertisers.status);
}

export const placementOn = (s: AdSettings, p: AdPlacement) => s.enabled && !s.placementsOff.includes(p);

export const imageUrl = (key: string | null): string | null =>
  key ? adminClient().storage.from(AD_BUCKET).getPublicUrl(key).data.publicUrl : null;

/** The banner to show at a placement, or null (switched off, or nothing live
 *  there). The 20 live campaigns with the highest priority share the rotation. */
export async function serveAd(placement: AdPlacement) {
  const settings = await getAdSettings();
  if (!placementOn(settings, placement)) return null;
  const now = new Date().toISOString();
  const { data, error } = await adminClient().from("ad_campaigns").select("*, advertisers!inner(name, status)")
    .eq("enabled", true).in("status", RUNNING).is("deleted_at", null).lte("starts_at", now).gt("ends_at", now)
    .contains("placements", [placement]).not("advertisers.status", "in", "(paused,archived)")
    .order("priority", { ascending: false }).order("created_at", { ascending: true }).limit(20);
  if (error) throw new Error(`ad campaigns: ${error.message}`);
  const c = pickWeighted((data ?? []) as unknown as CampaignRow[]);
  if (!c || !isSafeDestination(c.destination_url)) return null;
  return {
    id: c.id, placement,
    advertiserName: c.advertisers?.name ?? "",
    headline: c.headline, description: c.description, callToAction: c.call_to_action,
    sponsorLabel: c.sponsor_label || settings.defaultSponsorLabel,
    destinationUrl: c.destination_url, altText: c.alt_text,
    desktopImage: imageUrl(c.desktop_image), mobileImage: imageUrl(c.mobile_image),
  };
}

/** Counts a view or click, if that banner can really be showing there. */
export async function recordAdEvent(o: { campaignId: string; type: "impression" | "click"; placement: AdPlacement; sessionId: string; userAgent: string }): Promise<boolean> {
  if (!placementOn(await getAdSettings(), o.placement)) return false;
  const db = adminClient();
  const { data: found, error: readError } = await db.from("ad_campaigns").select("enabled, status, starts_at, ends_at, placements, advertisers(name, status)")
    .eq("id", o.campaignId).is("deleted_at", null).maybeSingle();
  if (readError) throw new Error(`ad event: ${readError.message}`);
  const row = found as unknown as CampaignRow | null;
  if (!row || !isLive(row) || !row.placements.includes(o.placement)) return false;
  const { data, error } = await db.rpc("record_ad_event", {
    p_campaign: o.campaignId, p_type: o.type, p_placement: o.placement,
    p_session_hash: await sha256Hex(`fpd-sponsor:${o.sessionId}`), p_device: deviceType(o.userAgent),
  });
  if (error) throw new Error(`ad event: ${error.message}`);
  return data === true;
}
