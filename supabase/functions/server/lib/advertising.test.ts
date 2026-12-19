// Run: deno test --no-config --no-check --allow-read --allow-env supabase/functions/server/lib/advertising.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { AD_PLACEMENTS, deviceType, IMAGE_KEY, isLive, isSafeDestination, parseAdSettings, pickWeighted, placementOn } from "./advertising.ts";

Deno.test("banners only link to plain https addresses", () => {
  assert(isSafeDestination("https://example.com/offer?a=1"));
  for (const bad of ["http://example.com", "javascript:alert(1)", "data:text/html,x", "https://user:pw@example.com", "https://localhost", "example.com", ""]) {
    assert(!isSafeDestination(bad), bad);
  }
});

Deno.test("turns follow the weights, within 1 to 20", () => {
  const rows = [{ id: "a", rotation_weight: 1 }, { id: "b", rotation_weight: 3 }];
  assertEquals([0, 0.24, 0.26, 0.99].map((r) => pickWeighted(rows, () => r)!.id), ["a", "a", "b", "b"]);
  // 999 counts as 20 and 0 as 1, so "b" still gets 1 turn in 21.
  assertEquals(pickWeighted([{ id: "a", rotation_weight: 999 }, { id: "b", rotation_weight: 0 }], () => 0.96)!.id, "b");
  assertEquals(pickWeighted([]), null);
});

Deno.test("a campaign is live only when everything lines up", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  const k = { enabled: true, status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z", advertisers: { name: "A", status: "active" } };
  assert(isLive(k, now));
  assert(isLive({ ...k, status: "scheduled" }, now), "scheduled starts by itself");
  for (const off of [
    { enabled: false }, { status: "draft" }, { status: "paused" }, { status: "archived" }, { starts_at: "2026-12-20T00:00:00Z" }, { ends_at: "2026-12-19T12:00:00Z" },
    { advertisers: { name: "A", status: "paused" } }, { advertisers: null },
  ]) assert(!isLive({ ...k, ...off }, now), JSON.stringify(off));
});

Deno.test("settings survive anything saved, and each switch works", () => {
  const fresh = { enabled: true, defaultSponsorLabel: "Sponsored", placementsOff: [] };
  assertEquals(parseAdSettings(null), fresh);
  assertEquals(parseAdSettings("not json"), fresh);
  assertEquals(parseAdSettings("null"), fresh);
  const s = parseAdSettings(JSON.stringify({ enabled: true, defaultSponsorLabel: "Partner", placementsOff: ["site-home", "gone"] }));
  assertEquals(s, { enabled: true, defaultSponsorLabel: "Partner", placementsOff: ["site-home"] });
  assert(!placementOn(s, "site-home"));
  assert(placementOn(s, "site-footer"));
  assert(!placementOn({ ...s, enabled: false }, "site-footer"));
});

Deno.test("devices", () => {
  assertEquals(deviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"), "mobile");
  assertEquals(deviceType("Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile"), "mobile");
  assertEquals(deviceType("Mozilla/5.0 (Linux; Android 15; SM-X710)"), "tablet");
  assertEquals(deviceType("Mozilla/5.0 (Windows NT 10.0)"), "desktop");
});

Deno.test("image names can't point outside the bucket", () => {
  assert(IMAGE_KEY.test(`${crypto.randomUUID()}.png`));
  for (const bad of ["../x.png", "a/b.png", `${crypto.randomUUID()}.svg`, ""]) assert(!IMAGE_KEY.test(bad), bad);
});

// The browser keeps its own copy of the ids (it can't import server code).
Deno.test("the website and the server know the same places", async () => {
  const src = await Deno.readTextFile(new URL("../../../../src/app/services/sponsorsApi.ts", import.meta.url));
  const type = src.slice(src.indexOf("export type AdPlacement"), src.indexOf("export interface AdContent"));
  assertEquals([...type.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).sort(), AD_PLACEMENTS.map((p) => p.id as string).sort());
});
