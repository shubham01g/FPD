// The pure rules of the 60-day cleanup (lib/lapsedCleanup.ts), kept free of
// imports so they can be unit-tested: when each warning goes out, when an
// account may be deleted, and how dates are written in the emails.

const DAY = 24 * 60 * 60 * 1000;
/** The last warning must be at least this old before deletion. */
export const FINAL_NOTICE_MIN_MS = 20 * 60 * 60 * 1000;

export interface LapseRow {
  user_id: string;
  reason: "cancelled" | "starter_ended";
  lapsed_at: string;
  delete_after: string;
  warned_30_at: string | null;
  warned_7_at: string | null;
  warned_1_at: string | null;
  last_error?: string | null;
}

export type CleanupStep =
  | { kind: "warn"; daysLeft: 30 | 7 | 1; column: "warned_30_at" | "warned_7_at" | "warned_1_at"; deleteAfter: Date }
  | { kind: "delete" }
  | { kind: "wait" };

/** What this run should do for one account. Each warning is sent once its
 *  window opens and pushes delete_after out so the member gets the full
 *  notice even if the switch was turned on late; deletion needs all three. */
export function nextCleanupStep(row: LapseRow, now: Date): CleanupStep {
  const t = now.getTime();
  const due = new Date(row.delete_after).getTime();
  const later = (days: number) => new Date(Math.max(due, t + days * DAY));
  if (!row.warned_30_at) {
    return t >= due - 30 * DAY ? { kind: "warn", daysLeft: 30, column: "warned_30_at", deleteAfter: later(30) } : { kind: "wait" };
  }
  if (!row.warned_7_at) {
    return t >= due - 7 * DAY ? { kind: "warn", daysLeft: 7, column: "warned_7_at", deleteAfter: later(7) } : { kind: "wait" };
  }
  if (!row.warned_1_at) {
    return t >= due - 1 * DAY ? { kind: "warn", daysLeft: 1, column: "warned_1_at", deleteAfter: later(1) } : { kind: "wait" };
  }
  if (t >= due && t - new Date(row.warned_1_at).getTime() >= FINAL_NOTICE_MIN_MS) return { kind: "delete" };
  return { kind: "wait" };
}

/** "January 8, 2027" — dates in the emails are UTC calendar dates. */
export function longDate(iso: string | Date): string {
  return new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
}
