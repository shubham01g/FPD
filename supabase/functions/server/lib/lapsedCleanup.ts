// 60-day cleanup of lapsed accounts (Privacy Policy §6; migration
// 20261211120001 explains who counts as lapsed and how the clock works).
//
// Run once a day by pg_cron (POST /internal/accounts/lapsed-cleanup):
//   1. sync_account_lapses() starts the clock for newly lapsed accounts and
//      stops it for any that reactivated or no longer qualify;
//   2. if the switch is off (the default), that's all — Master Admin shows
//      who would be deleted and when;
//   3. if it's on, each account moves at most one step per run: the 30-, 7-
//      and 1-day warning emails, then deletion through deleteUserCompletely
//      (the same tool as the admin Delete User button). A warning that can't
//      be sent stops that account's clock, so nobody is deleted unwarned.
import { adminClient } from "./supabaseAdmin.ts";
import { deleteUserCompletely } from "./deleteUser.ts";
import { EMAIL_CONFIGURED, lapseWarningEmail, sendEmail, SITE_URL } from "./email.ts";
import { readPlatformSection } from "./platformSettings.ts";
import { type LapseRow, longDate, nextCleanupStep } from "./lapsePolicy.ts";

export type { LapseRow } from "./lapsePolicy.ts";

export const RETENTION_SETTINGS_KEY = "platform.retention";
/** Deletions per run: a bug can never wipe more than this in a day. */
export const MAX_DELETIONS_PER_RUN = 10;
const MAX_EMAILS_PER_RUN = 200;
/** deleteUserCompletely only compares this with the target's id. */
const SYSTEM_ACTOR = "system:lapsed-cleanup";

export interface RetentionSettings { autoDelete: boolean; changedAt: string | null; changedBy: string | null }

export async function readRetentionSettings(): Promise<RetentionSettings> {
  const s = await readPlatformSection("retention");
  return {
    autoDelete: s.autoDelete === true,
    changedAt: typeof s.changedAt === "string" ? s.changedAt : null,
    changedBy: typeof s.changedBy === "string" ? s.changedBy : null,
  };
}

export async function writeRetentionSettings(autoDelete: boolean, actor: { id: string | null; email: string | null }): Promise<RetentionSettings> {
  const value: RetentionSettings = { autoDelete, changedAt: new Date().toISOString(), changedBy: actor.email };
  const { error } = await adminClient().from("admin_settings").upsert({
    key: RETENTION_SETTINGS_KEY,
    value: JSON.stringify(value),
    updated_by: actor.id,
    updated_at: value.changedAt,
  }, { onConflict: "key" });
  if (error) throw new Error(`Could not save the cleanup switch: ${error.message}`);
  return value;
}

export async function syncLapses(): Promise<{ tracked: number; added: number; removed: number }> {
  const { data, error } = await adminClient().rpc("sync_account_lapses");
  if (error) throw new Error(`sync_account_lapses failed: ${error.message}`);
  return data as { tracked: number; added: number; removed: number };
}

export interface CleanupSummary {
  autoDelete: boolean;
  tracked: number;
  added: number;
  removed: number;
  warned: number;
  deleted: number;
  errors: number;
  skipped?: string;
}

export async function runLapsedCleanup(now = new Date()): Promise<CleanupSummary> {
  const sync = await syncLapses();
  const settings = await readRetentionSettings();
  const out: CleanupSummary = { autoDelete: settings.autoDelete, ...sync, warned: 0, deleted: 0, errors: 0 };
  if (!settings.autoDelete) return { ...out, skipped: "Automatic deletion is switched off" };
  if (!EMAIL_CONFIGURED) return { ...out, skipped: "Email isn't configured, so no warnings can be sent" };

  const db = adminClient();
  const { data: rows, error } = await db.from("account_lapses")
    .select("user_id, reason, lapsed_at, delete_after, warned_30_at, warned_7_at, warned_1_at")
    .order("delete_after", { ascending: true });
  if (error) throw new Error(`Could not read account_lapses: ${error.message}`);

  const fail = async (userId: string, message: string) => {
    out.errors++;
    console.error(`lapsed cleanup ${userId}: ${message}`);
    await db.from("account_lapses").update({ last_error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq("user_id", userId);
  };

  for (const row of (rows ?? []) as LapseRow[]) {
    const step = nextCleanupStep(row, now);
    if (step.kind === "wait") continue;

    if (step.kind === "warn") {
      if (out.warned >= MAX_EMAILS_PER_RUN) continue;
      const { data: user } = await db.from("users").select("email").eq("id", row.user_id).maybeSingle();
      if (!user?.email) { await fail(row.user_id, "No email address on the account"); continue; }
      try {
        await sendEmail({
          to: user.email,
          ...lapseWarningEmail({
            daysLeft: step.daysLeft,
            deleteOn: longDate(step.deleteAfter),
            lockedOn: longDate(row.lapsed_at),
            reactivateUrl: `${SITE_URL}/login`,
          }),
        });
      } catch (err) {
        await fail(row.user_id, `Warning email failed: ${err instanceof Error ? err.message : err}`);
        continue;
      }
      const stamp = new Date().toISOString();
      const { error: upErr } = await db.from("account_lapses")
        .update({ [step.column]: stamp, delete_after: step.deleteAfter.toISOString(), last_error: null, updated_at: stamp })
        .eq("user_id", row.user_id);
      if (upErr) { await fail(row.user_id, `Could not record the warning: ${upErr.message}`); continue; }
      out.warned++;
      continue;
    }

    // Deletion: check again right now, in case anything changed since sync.
    if (out.deleted >= MAX_DELETIONS_PER_RUN) continue;
    const { data: reason, error: rErr } = await db.rpc("lapse_reason", { p_user: row.user_id });
    if (rErr) { await fail(row.user_id, `Re-check failed: ${rErr.message}`); continue; }
    if (!reason) { await db.from("account_lapses").delete().eq("user_id", row.user_id); continue; }

    const result = await deleteUserCompletely(row.user_id, SYSTEM_ACTOR);
    if (!result.ok) { await fail(row.user_id, `Delete failed: ${result.error}`); continue; }
    out.deleted++;
    const { error: logErr } = await db.from("account_purges").insert({
      user_id: row.user_id, reason: row.reason, lapsed_at: row.lapsed_at,
      delete_after: row.delete_after, warned_1_at: row.warned_1_at,
    });
    if (logErr) console.error(`lapsed cleanup: deleted ${row.user_id} but could not log it: ${logErr.message}`);
    await db.from("audit_logs").insert({
      actor_id: null, actor_email: "system (60-day cleanup)", action: "account.auto_deleted",
      target_type: "users", target_id: row.user_id, severity: "warning",
      metadata: { reason: row.reason, lapsed_at: row.lapsed_at, delete_after: row.delete_after },
    }).then(({ error: aErr }) => { if (aErr) console.error(`lapsed cleanup audit log: ${aErr.message}`); });
  }
  return out;
}
