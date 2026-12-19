// Sponsor banners for the website, the member app and the Partner Portal
// (lib/advertising.ts). Public and anonymous on purpose: the browser sends no
// sign-in token, so nothing here can tell who is looking.
//
// The address says "sponsors" because some browser extensions block any
// address with "ads" or "advertising" in it, which would also break the
// admin screen (/admin/sponsors).
//
//   GET  /public/sponsors?placement=…   { ad } or { ad: null }
//   POST /public/sponsors/event         { type, campaignId, placement, sessionId }
import { Hono } from "npm:hono";
import { isPlacement, recordAdEvent, serveAd } from "../lib/advertising.ts";

const sponsors = new Hono();
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

sponsors.get("/", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const placement = c.req.query("placement");
  if (!isPlacement(placement)) return c.json({ ad: null, error: "Unknown placement" }, 400);
  try {
    return c.json({ ad: await serveAd(placement) });
  } catch (err) {
    // A page never breaks because a banner couldn't be picked.
    console.error("sponsor banner:", err);
    return c.json({ ad: null });
  }
});

// A view is sent once at least half of the banner has been on screen for a
// second; a click as the advertiser's page opens in a new tab.
sponsors.post("/event", async (c) => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  const type = b?.type, placement = b?.placement;
  const campaignId = typeof b?.campaignId === "string" ? b.campaignId : "";
  const sessionId = typeof b?.sessionId === "string" ? b.sessionId.slice(0, 120) : "";
  if ((type !== "impression" && type !== "click") || !UUID.test(campaignId) || !isPlacement(placement) || !sessionId) {
    return c.json({ error: "Invalid event" }, 400);
  }
  try {
    return c.json({ counted: await recordAdEvent({ campaignId, type, placement, sessionId, userAgent: c.req.header("user-agent") ?? "" }) });
  } catch (err) {
    console.error("sponsor event:", err);
    return c.json({ counted: false }, 500);
  }
});

export default sponsors;
