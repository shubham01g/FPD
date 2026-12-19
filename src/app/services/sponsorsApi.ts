/* Sponsor banners (client 12-19, item 33).
   Showing one: the public, anonymous half (server: routes/sponsors.ts). No
   sign-in token is ever sent, so the server can't tell who is looking.
   Managing them: Admin → Advertising (server: routes/adminAdvertising.ts). */
import { adminApi } from "./adminApi";
import { SERVER_BASE } from "./serverBase";
import { supabase } from "./supabase";

/** Same ids as AD_PLACEMENTS in the server's lib/advertising.ts. */
export type AdPlacement =
  | "site-home" | "site-how-it-works" | "site-features" | "site-security" | "site-pricing"
  | "site-affiliates" | "site-partners" | "site-footer"
  | "app-dashboard" | "app-calendar" | "app-reminders" | "app-affiliate" | "app-lifestyle"
  | "partner-top";

export interface AdContent {
  advertiserName: string;
  headline: string;
  description: string;
  callToAction: string;
  sponsorLabel: string;
  altText: string;
  desktopImage: string | null;
  mobileImage: string | null;
}
export interface ServedAd extends AdContent { id: string; destinationUrl: string }

/** The banner for a place, or null. Never throws: a page is fine without one. */
export async function fetchAd(placement: AdPlacement, signal: AbortSignal): Promise<ServedAd | null> {
  if (!SERVER_BASE) return null;
  try {
    const res = await fetch(`${SERVER_BASE}/public/sponsors?placement=${placement}`, { signal });
    return res.ok ? ((await res.json()) as { ad: ServedAd | null }).ad ?? null : null;
  } catch {
    return null;
  }
}

/* A random id for this browser tab, so one visitor counts once. It is never
   linked to an account, and the server keeps only a hash of it. */
const SESSION_KEY = "fpd.sponsor-tab";
let memoryId: string | null = null;
function tabId(): string {
  try {
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (saved) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return (memoryId ??= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  }
}

/** Counts a view or a click. Fire and forget; survives the tab moving on. */
export function countAd(type: "impression" | "click", campaignId: string, placement: AdPlacement): void {
  if (!SERVER_BASE) return;
  void fetch(`${SERVER_BASE}/public/sponsors/event`, {
    method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, campaignId, placement, sessionId: tabId() }),
  }).catch(() => undefined);
}

// ── Admin → Advertising ──────────────────────────────────────────────────

export type CampaignStatus = "draft" | "scheduled" | "active" | "paused" | "completed" | "archived";
export type AdvertiserStatus = "prospect" | "active" | "paused" | "archived";
export interface AdImage { key: string; url: string }
interface AdNumbers { impressions: number; clicks: number; reach: number; ctr: number }

export interface AdSettings { enabled: boolean; defaultSponsorLabel: string; placementsOff: AdPlacement[] }
export interface AdminCampaign extends AdNumbers {
  id: string; name: string; advertiserId: string; advertiser: string; status: CampaignStatus; enabled: boolean;
  startsAt: string; endsAt: string; placements: AdPlacement[]; priority: number; rotationWeight: number;
  headline: string; description: string; callToAction: string; sponsorLabel: string; destinationUrl: string; altText: string;
  desktopImage: AdImage | null; mobileImage: AdImage | null; impressionGoal: number | null; contractValueCents: number | null;
  /** Showing right now in at least one place. */
  live: boolean;
}
export interface AdvertiserInput { name: string; status: AdvertiserStatus; website: string; contactName: string; contactEmail: string; notes: string }
export interface AdminAdvertiser extends AdvertiserInput { id: string; campaigns: number }
export interface AdminPlacement { id: AdPlacement; area: string; label: string; live: number; impressions: number; clicks: number }
export interface AdHistoryRow { id: string; by: string | null; at: string; meta: { event: string; name?: string; changed?: string[] } }
export interface AdminAdvertising {
  settings: AdSettings;
  metrics: AdNumbers & { campaigns: number; live: number };
  campaigns: AdminCampaign[];
  advertisers: AdminAdvertiser[];
  placements: AdminPlacement[];
  history: AdHistoryRow[];
}
export interface CampaignInput {
  name: string; advertiserId: string; status: CampaignStatus; enabled: boolean; startsAt: string; endsAt: string; placements: AdPlacement[];
  priority: number; rotationWeight: number; headline: string; description: string; callToAction: string; sponsorLabel: string;
  destinationUrl: string; altText: string; desktopImage: string | null; mobileImage: string | null;
  impressionGoal: number | null; contractValueCents: number | null;
}

export const adminAds = {
  overview: () => adminApi.get<AdminAdvertising>("/sponsors"),
  saveSettings: (s: Partial<AdSettings>) => adminApi.put<{ settings: AdSettings }>("/sponsors/settings", s),
  saveAdvertiser: (id: string | null, a: AdvertiserInput) =>
    id ? adminApi.put<{ id: string }>(`/sponsors/advertisers/${id}`, a) : adminApi.post<{ id: string }>("/sponsors/advertisers", a),
  removeAdvertiser: (id: string) => adminApi.del(`/sponsors/advertisers/${id}`),
  saveCampaign: (id: string | null, k: CampaignInput) =>
    id ? adminApi.put<{ id: string }>(`/sponsors/campaigns/${id}`, k) : adminApi.post<{ id: string }>("/sponsors/campaigns", k),
  switchCampaign: (id: string, enabled: boolean) => adminApi.patch(`/sponsors/campaigns/${id}`, { enabled }),
  removeCampaign: (id: string) => adminApi.del(`/sponsors/campaigns/${id}`),
};

export const AD_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Sends a banner image to storage and returns where it landed. */
export async function uploadAdImage(file: File): Promise<AdImage> {
  if (!AD_IMAGE_TYPES.includes(file.type)) throw new Error("Use a PNG, JPEG or WebP image.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Banner images can be up to 5 MB.");
  const { key, token, url, bucket } = await adminApi.post<AdImage & { token: string; bucket: string }>("/sponsors/images", { mime: file.type, sizeBytes: file.size });
  const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(key, token, file, { contentType: file.type });
  if (error) throw new Error("The image didn't upload. Please try again.");
  return { key, url };
}
