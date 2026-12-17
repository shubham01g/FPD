// How long an admin's fee waiver (a comped plan, `comp_<userId>`) lasts —
// client 12-16: "Waive Billing Fee needs the ability to choose a time period".
//
//   { duration: "none" }                 no end date (until an admin ends it)
//   { duration: "1m" | "3m" | "6m" | "12m" | "24m" }
//   { duration: "custom", until: "YYYY-MM-DD" }
//
// The end goes on the subscription's current_period_end; the
// comped-plan-expiry cron (expire_comped_plans(), migration 20261216120001)
// ends it then, and the member is asked to choose a paid plan.

const MONTHS: Record<string, number> = { "1m": 1, "3m": 3, "6m": 6, "12m": 12, "24m": 24 };
const MAX_YEARS = 10;

export class CompPeriodError extends Error {}

/** The waiver's end (ISO), or null for no end. Throws CompPeriodError on bad input. */
export function compUntil(body: { duration?: unknown; until?: unknown }, now = new Date()): string | null {
  const d = typeof body.duration === "string" ? body.duration : (body.until ? "custom" : "none");
  if (d === "none" || d === "") return null;
  if (d in MONTHS) {
    const end = new Date(now);
    end.setUTCMonth(end.getUTCMonth() + MONTHS[d]);
    return end.toISOString();
  }
  if (d === "custom") {
    const raw = String(body.until ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) throw new CompPeriodError("Choose the date the waiver ends.");
    // A bare date means the end of that day (UTC), so "until Jan 31" includes Jan 31.
    const end = new Date(raw.length === 10 ? `${raw}T23:59:59Z` : raw);
    if (Number.isNaN(end.getTime())) throw new CompPeriodError("That end date isn't valid.");
    if (end.getTime() <= now.getTime()) throw new CompPeriodError("The end date must be in the future.");
    if (end.getTime() > now.getTime() + MAX_YEARS * 365.25 * 86_400_000) throw new CompPeriodError(`The end date can be at most ${MAX_YEARS} years away.`);
    return end.toISOString();
  }
  throw new CompPeriodError("Unknown waiver length.");
}

/** Subscription fields for a comp row with this end. */
export function compPeriodFields(until: string | null, now = new Date()) {
  return {
    current_period_start: now.toISOString(),
    current_period_end: until,
    cancel_at_period_end: until !== null,
    cancel_at: until,
  };
}
