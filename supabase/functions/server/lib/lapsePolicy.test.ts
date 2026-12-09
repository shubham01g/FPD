// deno test --no-config supabase/functions/server/lib/lapsePolicy.test.ts
import { type LapseRow, longDate, nextCleanupStep } from "./lapsePolicy.ts";

function eq(actual: unknown, expected: unknown, msg: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  expected ${e}\n  actual   ${a}`);
}

const DAY = 86_400_000;
const T0 = new Date("2027-01-01T15:23:00Z");
const at = (days: number) => new Date(T0.getTime() + days * DAY);

function row(p: Partial<LapseRow> = {}): LapseRow {
  return {
    user_id: "u1", reason: "cancelled",
    lapsed_at: T0.toISOString(), delete_after: at(60).toISOString(),
    warned_30_at: null, warned_7_at: null, warned_1_at: null, ...p,
  };
}

Deno.test("waits until 30 days before the deletion date", () => {
  eq(nextCleanupStep(row(), at(0)).kind, "wait", "day 0");
  eq(nextCleanupStep(row(), at(29.9)).kind, "wait", "day 29.9");
  const s = nextCleanupStep(row(), at(30));
  eq(s.kind === "warn" && s.daysLeft, 30, "day 30 sends the 30-day warning");
  eq(s.kind === "warn" && s.deleteAfter.toISOString(), at(60).toISOString(), "on schedule: date unchanged");
});

Deno.test("full timeline: 30, 7, 1 day warnings, then delete", () => {
  let r = row({ warned_30_at: at(30).toISOString() });
  eq(nextCleanupStep(r, at(52)).kind, "wait", "before the 7-day window");
  const s7 = nextCleanupStep(r, at(53));
  eq(s7.kind === "warn" && s7.daysLeft, 7, "7-day warning on day 53");
  r = { ...r, warned_7_at: at(53).toISOString() };
  eq(nextCleanupStep(r, at(58.5)).kind, "wait", "before the 1-day window");
  const s1 = nextCleanupStep(r, at(59));
  eq(s1.kind === "warn" && s1.daysLeft, 1, "1-day warning on day 59");
  r = { ...r, warned_1_at: at(59).toISOString() };
  eq(nextCleanupStep(r, at(59.5)).kind, "wait", "not before the date");
  eq(nextCleanupStep(r, at(60)).kind, "delete", "deleted on day 60");
});

Deno.test("switched on late: every warning still gives its full notice", () => {
  // Lapsed 90 days ago, nothing sent yet.
  const r = row({ delete_after: at(-30).toISOString() });
  const s30 = nextCleanupStep(r, at(0));
  eq(s30.kind === "warn" && s30.daysLeft, 30, "starts with the 30-day warning");
  eq(s30.kind === "warn" && s30.deleteAfter.toISOString(), at(30).toISOString(), "date pushed to 30 days out");
  const r2 = { ...r, warned_30_at: at(0).toISOString(), delete_after: at(30).toISOString() };
  eq(nextCleanupStep(r2, at(1)).kind, "wait", "no 7-day warning the next day");
  eq(nextCleanupStep(r2, at(29)).kind, "warn", "7-day window opened long ago: 7-day warning next");
  const s7 = nextCleanupStep(r2, at(29));
  eq(s7.kind === "warn" && s7.deleteAfter.toISOString(), at(36).toISOString(), "7-day warning pushes the date to 7 days out");
});

Deno.test("never deletes without all three warnings", () => {
  const past = at(-1).toISOString();
  eq(nextCleanupStep(row({ delete_after: past }), at(0)).kind, "warn", "no warnings: warn first");
  eq(nextCleanupStep(row({ delete_after: past, warned_30_at: past }), at(0)).kind, "warn", "one warning: warn again");
  eq(nextCleanupStep(row({ delete_after: past, warned_30_at: past, warned_7_at: past }), at(0)).kind, "warn", "two warnings: warn again");
});

Deno.test("final notice must be at least 20 hours old", () => {
  const r = row({
    delete_after: at(0).toISOString(), warned_30_at: at(-30).toISOString(),
    warned_7_at: at(-7).toISOString(), warned_1_at: new Date(T0.getTime() - 19 * 3_600_000).toISOString(),
  });
  eq(nextCleanupStep(r, at(0)).kind, "wait", "19 hours after the final notice");
  eq(nextCleanupStep(r, new Date(T0.getTime() + 3_600_000)).kind, "delete", "20 hours after");
});

Deno.test("dates read as UTC calendar dates", () => {
  eq(longDate("2027-01-08T23:30:00Z"), "January 8, 2027", "late UTC evening stays on the 8th");
});
