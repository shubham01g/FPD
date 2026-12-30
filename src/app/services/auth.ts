import { currentLanguage, offeredLanguages } from "../i18n/translate";
import { storedReferral } from "../utils/referral";
import { AuthError } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "./supabase";
import { SERVER_BASE } from "./serverBase";

// Without env vars the client points at a placeholder domain, so every auth call
// dies in fetch() with an opaque "Failed to fetch" that tells nobody what to do.
// Fail fast with the actual cause and keep the { data, error } shape callers expect.
const NOT_CONFIGURED_MESSAGE =
  "This site is not connected to Supabase. Set VITE_SUPABASE_URL and " +
  "VITE_SUPABASE_ANON_KEY in the hosting project's environment variables and redeploy.";

function notConfigured() {
  return {
    data: { user: null, session: null },
    error: new AuthError(NOT_CONFIGURED_MESSAGE, 500, "supabase_not_configured"),
  };
}

export interface SignUpDemographics {
  gender?: string;
  birthdate?: string;
  country?: string;
  deviceType?: string;
  referralSource?: string;
  /** The founders invitation code; required until launch (see signupGate). */
  inviteCode?: string;
  /** An invited Legacy / Guardian Contact's invite token: lets them past the
   *  launch gate without the founders code (migration 20261216120001). */
  contactInviteToken?: string;
}

/* Founders launch gate (migration 20261202130001). Until Final Pass Down
   launches, a new account needs the invitation code. The database enforces
   it; this only lets the sign-up page show the message before submitting.
   Never returns the code itself. */
export interface SignupGate {
  open: boolean;
  opensAt: string | null;
  codeOk: boolean;
}

export async function signupGate(code?: string): Promise<SignupGate | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc("signup_gate", { p_code: code ?? null });
  if (error || !data) return null;
  const d = data as { open: boolean; opens_at: string | null; code_ok: boolean };
  return { open: d.open, opensAt: d.opens_at, codeOk: d.code_ok };
}

/** "January 1, 2027", as the date falls in the platform's time zone. */
export function formatLaunchDate(opensAt: string | null | undefined): string {
  const fallback = "January 1, 2027";
  if (!opensAt) return fallback;
  const d = new Date(opensAt);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}

/* Supabase Auth answers any error raised while saving a new user, the launch
   gate's included, with HTTP 500 "Database error saving new user". auth-js
   2.110 treats every 500 as a network failure and turns the message into
   "{}", so the status is what identifies it. */
export function isSignupRefusedByDatabase(err: { message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  return err.status === 500 || /database error saving new user/i.test(err.message ?? "");
}

/* `afterConfirmPath` is where the confirmation email's link lands. Supabase
   signs the user in from the link itself, so landing on /dashboard takes a new
   member straight to the legal consents and then their dashboard, with no second
   sign-in. Without it Supabase falls back to the Site URL (the homepage).
   The page's own origin is used on purpose: the link must come back to the site
   this account was created on. Production's origin is covered by the Redirect
   URLs list in Supabase → Authentication → URL Configuration. */
export async function signUpWithPassword(
  email: string, password: string, fullName: string, demographics?: SignUpDemographics,
  afterConfirmPath = "/dashboard",
) {
  if (!isSupabaseConfigured) return notConfigured();
  return supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}${afterConfirmPath}`,
      data: {
        full_name: fullName,
        // The first emails are written in it. Not sent while there is only
        // English: nobody chose it, and it would stick once others go live.
        language: offeredLanguages().length > 1 ? currentLanguage() : undefined,
        gender: demographics?.gender || undefined,
        birthdate: demographics?.birthdate || undefined,
        country: demographics?.country || undefined,
        device_type: demographics?.deviceType || undefined,
        referral_source: demographics?.referralSource || undefined,
        // The affiliate whose link brought them here (migration 041).
        referral_code: storedReferral() ?? undefined,
        invite_code: demographics?.inviteCode?.trim() || undefined,
        contact_invite_token: demographics?.contactInviteToken || undefined,
      },
    },
  });
}

export async function signInWithPassword(email: string, password: string) {
  if (!isSupabaseConfigured) return notConfigured();
  return supabase.auth.signInWithPassword({ email, password });
}

/* Changing the sign-in email (client item 13). Supabase emails a
   confirmation link and only switches the address once it is clicked
   (with "Secure email change" on, both the old and the new address get a
   link). Migration 045 then copies the new address onto public.users. */
export async function requestEmailChange(newEmail: string) {
  if (!isSupabaseConfigured) return notConfigured();
  return supabase.auth.updateUser({ email: newEmail });
}

/* Forgotten password. Supabase emails a link that opens /reset-password
   with a recovery session; ResetPasswordPage then sets the new password.
   The redirect URL must be listed under Supabase → Authentication → URL
   Configuration → Redirect URLs. */
export async function requestPasswordReset(email: string) {
  if (!isSupabaseConfigured) return notConfigured();
  return supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
}

/* Change the password from Account Settings. Done on the server
   (routes/password.ts), which checks the current password without replacing
   this session and requires the account's 2FA to have been passed. */
export async function changePassword(current: string, next: string): Promise<void> {
  if (!SERVER_BASE) throw new Error("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Your session has expired. Sign in again.");
  const res = await fetch(`${SERVER_BASE}/account/password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ current, next }),
  });
  const body = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok) throw new Error(body?.error ?? `Couldn't change the password (status ${res.status}).`);
}

export async function signOut() {
  return supabase.auth.signOut();
}
