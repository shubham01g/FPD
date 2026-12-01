// Founders launch gate (migration 20261202130001_founders_launch_gate.sql).
//
// Until launch, the database refuses any new auth user that doesn't carry the
// founders invitation code. Accounts an admin creates from here (admin
// invites, concierge staff, Admin → Onboard user) carry the server token
// instead; only the service role can read it, and the trigger strips it before
// the row is saved.
//
// If the table isn't there (migration not applied yet) this adds nothing, and
// sign-ups work exactly as before.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2.49.8";

export async function launchGateMetadata(db: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await db.from("launch_gate").select("server_token").maybeSingle();
  if (error || !data?.server_token) return {};
  return { launch_gate_token: data.server_token as string };
}
