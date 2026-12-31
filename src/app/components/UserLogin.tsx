import React, { useState } from "react";
import { Eye, EyeOff, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { FpdLogo } from "./FpdLogo";
import { signInWithPassword, signOut, requestPasswordReset } from "../services/auth";
import {
  type TwoFAMethod,
  getNativeChallengeState, challengeFactor, verifyChallenge, verifyFactor,
  getLocalTwoFactorSettings, getTwoFactorState, startEmailCode, checkEmailCode, redeemBackupCode,
} from "../services/twoFactor";
import { TwoFactorChallenge } from "./twofa/TwoFactorChallenge";
import { useAuth } from "../context/AuthContext";
import { FPD_EMAIL } from "../utils/fpdEmails";

interface UserLoginProps {
  onLogin: () => void;
  /** Left out on the Partner Portal sign-in: a business never signs up there. */
  onGoSignup?: () => void;
  /** "partner": the Partner Portal sign-in (/partner/login, client fix list 2026-12-16 item 4). */
  variant?: "member" | "partner";
  onBackToSite: () => void;
  /** Shown above the form when the screen opens, e.g. for an expired email link. */
  notice?: string;
  /** Partner sign-in: "Apply to become a partner" (the /partner application). */
  onApplyPartner?: () => void;
  /** Partner sign-in opened while this browser is signed in to an account that
   *  isn't a partner: say so, and offer to sign that account out. */
  signedInAs?: string;
  onSignOutOther?: () => void | Promise<void>;
}

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

/** What the account still owes before the session counts as signed in. */
interface Challenge {
  method: TwoFAMethod;
  factorId?: string;
  challengeId?: string;
  destination?: string | null;
}

export function UserLogin({ onLogin, onGoSignup, onBackToSite, notice, variant = "member", onApplyPartner, signedInAs, onSignOutOther }: UserLoginProps) {
  const partner = variant === "partner";
  const { refreshTwoFactor } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(notice ?? "");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError("Enter a valid email address."); return; }
    setLoading(true);
    const { error: resetError } = await requestPasswordReset(email);
    setLoading(false);
    // Supabase answers the same for unknown addresses, so this never reveals
    // whether an account exists. Only rate limits or outages come back here.
    if (resetError) { setError(resetError.message); return; }
    setResetSent(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) { setError("Please enter your email and password."); return; }
    setLoading(true);

    const { error: signInError } = await signInWithPassword(email, password);
    if (signInError) { setLoading(false); setError(signInError.message); return; }

    // The password only got us to aal1. Everything below decides whether this
    // account owes a second factor before it counts as signed in.
    try {
      const native = await getNativeChallengeState();

      if (native.status === "orphaned") {
        await signOut();
        setLoading(false);
        setError(`Two-step verification is required on this account but no method is set up. Email ${FPD_EMAIL.techSupport} to reset it.`);
        return;
      }

      if (native.status === "challenge") {
        // A phone factor only sends its SMS when the challenge opens, so that
        // has to happen before the code box appears.
        const challengeId = native.type === "phone" ? await challengeFactor(native.factorId) : undefined;
        setLoading(false);
        setChallenge({
          method: native.type === "totp" ? "authenticator" : "sms",
          factorId: native.factorId,
          challengeId,
          destination: null,
        });
        return;
      }

      // No native factor outstanding. Email OTP has no aal2 to check, so ask
      // the server whether this session has cleared its gate.
      const settings = await getLocalTwoFactorSettings();
      if (settings.enabled && settings.method === "email_otp"
          && !(await getTwoFactorState()).gateCleared) {
        await startEmailCode();
        setLoading(false);
        setChallenge({ method: "email_otp", destination: email });
        return;
      }
    } catch (err) {
      // Never let a failure here fall through to a signed-in dashboard.
      await signOut();
      setLoading(false);
      setError(err instanceof Error ? err.message : "Could not complete sign-in. Try again.");
      return;
    }

    setLoading(false);
    onLogin();
  };

  const verifyChallengeCode = async (code: string) => {
    if (!challenge) return;
    if (challenge.method === "email_otp") {
      await checkEmailCode(code, "login");
    } else if (challenge.method === "sms") {
      await verifyChallenge(challenge.factorId!, challenge.challengeId!, code);
    } else {
      await verifyFactor(challenge.factorId!, code);
    }
    // Clearing an email OTP writes a server-side record rather than changing
    // the session, so the context has to be told to look again.
    await refreshTwoFactor();
    onLogin();
  };

  const resendChallengeCode = async () => {
    if (!challenge) return;
    if (challenge.method === "email_otp") {
      await startEmailCode();
    } else if (challenge.method === "sms") {
      setChallenge({ ...challenge, challengeId: await challengeFactor(challenge.factorId!) });
    }
  };

  const useBackupCode = async (code: string) => {
    await redeemBackupCode(code);
    // Redeeming tears the factor down, so the account is now unprotected.
    await refreshTwoFactor();
    toast.warning("Two-step verification has been turned off. Set it up again from Account Settings.");
    onLogin();
  };

  const cancelChallenge = async () => {
    await signOut();
    setChallenge(null);
    setPassword("");
    setError("");
  };

  return (
    <div className="min-h-screen flex" style={{ background: "#030710", fontFamily: "var(--font-body)" }}>
      <div className="hidden lg:flex flex-col justify-between w-1/2 p-12 relative overflow-hidden"
        style={{ background: "linear-gradient(145deg,#0A0F2E 0%,#030710 100%)", borderRight: "1px solid rgba(91,167,214,0.15)" }}>
        <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(91,167,214,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(91,167,214,0.04) 1px,transparent 1px)", backgroundSize: "50px 50px" }} />
        <div style={{ position:"absolute", top:"15%", left:"10%", width:400, height:400, borderRadius:"50%", background:"radial-gradient(circle,rgba(91,167,214,0.1) 0%,transparent 70%)", pointerEvents:"none" }} />
        <div style={{ position:"absolute", bottom:"10%", right:"5%", width:300, height:300, borderRadius:"50%", background:"radial-gradient(circle,rgba(91,110,225,0.07) 0%,transparent 70%)", pointerEvents:"none" }} />

        <div className="relative">
          <div className="mb-16">
            <FpdLogo width={240} glow style={{ marginBottom:14 }}/>
            <div style={{ color:"#34456A", fontSize:11, letterSpacing:"0.15em", ...MONO }}>{partner ? "PARTNER PORTAL" : "YOUR DIGITAL LEGACY VAULT"}</div>
          </div>
          <h1 data-i18n="sign-in" style={{ fontFamily:"var(--font-display)", fontSize:"clamp(2.5rem,5vw,3.8rem)", color:"#E8EDF5", lineHeight:1.15, marginBottom:20 }}>
            {partner ? <>Partner<br /><span style={{ color:"#6FAE8B" }}>Portal</span></> : <>Welcome<br /><span style={{ color:"#6FAE8B" }}>Back</span></>}
          </h1>
          <p style={{ color:"#6B7FA8", fontSize:19, lineHeight:1.8, maxWidth:380 }}>
            {partner
              ? "Sign in to your partner dashboard: your referral link, referred accounts, earnings, payouts and company profile."
              : "Sign in to access your documents, contacts, and everything you've entrusted to Final Pass Down."}
          </p>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        {challenge ? (
          <TwoFactorChallenge
            method={challenge.method}
            destination={challenge.destination}
            onVerify={verifyChallengeCode}
            onResend={challenge.method === "authenticator" ? undefined : resendChallengeCode}
            onUseBackupCode={useBackupCode}
            onCancel={cancelChallenge}
          />
        ) : forgot ? (
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 style={{ fontFamily:"var(--font-display)", fontSize:35.5, color:"#E8EDF5", marginBottom:8 }}>Reset your password</h2>
            <p style={{ color:"#6B7FA8", fontSize:17.5 }}>
              {resetSent
                ? "If an account exists for that address, we've emailed a link to set a new password. It expires in one hour. Check your spam folder if it doesn't arrive."
                : "Enter the email you sign in with and we'll send you a link to set a new password."}
            </p>
          </div>
          {error && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-5" style={{ background:"rgba(252,129,129,0.1)", border:"1px solid rgba(252,129,129,0.25)" }}>
              <AlertCircle size={15} color="#FC8181"/>
              <span style={{ color:"#FC8181", fontSize:16 }}>{error}</span>
            </div>
          )}
          {!resetSent && (
            <form onSubmit={handleForgot} className="space-y-4">
              <div>
                <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>EMAIL</label>
                <input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@email.com" autoComplete="email"
                  className="w-full px-4 py-3.5 rounded-xl"
                  style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
              </div>
              <button type="submit" disabled={loading} className="w-full py-4 rounded-xl font-bold text-sm mt-2"
                style={{ background: loading ? "rgba(91,167,214,0.2)" : "linear-gradient(135deg,#5BA7D6,#6F9E94)", color: loading ? "#6FAE8B" : "#04080F", fontSize:19, cursor: loading ? "not-allowed" : "pointer" }}>
                {loading ? "Sending..." : "Email me a reset link"}
              </button>
            </form>
          )}
          <button onClick={() => { setForgot(false); setError(""); }} className="w-full mt-6 text-center text-sm" style={{ color:"#6FAE8B" }}>
            ← Back to sign in
          </button>
        </div>
        ) : (
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <FpdLogo width={200} style={{ marginBottom:8 }}/>
            {partner && <div style={{ color:"#6FAE8B", fontSize:12.5, letterSpacing:"0.15em", fontWeight:700, ...MONO }}>PARTNER PORTAL</div>}
          </div>

          {partner && signedInAs && (
            <div className="px-4 py-3 rounded-xl mb-6" style={{ background:"rgba(217,165,94,0.10)", border:"1px solid rgba(217,165,94,0.35)", color:"#F0D2A2", fontSize:15.5, lineHeight:1.6 }}>
              This browser is signed in as <strong>{signedInAs}</strong>, which isn't a partner sign-in.
              {onSignOutOther && (
                <button type="button" onClick={() => void onSignOutOther()} style={{ display:"block", marginTop:6, color:"#F0D2A2", textDecoration:"underline", background:"none", border:"none", padding:0, cursor:"pointer", fontSize:15.5 }}>
                  Sign out, then sign in with your partner login
                </button>
              )}
            </div>
          )}

          <div className="mb-8">
            <h2 style={{ fontFamily:"var(--font-display)", fontSize:35.5, color:"#E8EDF5", marginBottom:8 }}>{partner ? "Partner Sign In" : "Sign In"}</h2>
            <p style={{ color:"#6B7FA8", fontSize:17.5 }}>
              {partner ? "Use the email and password from your partner welcome email. First time? Use the temporary password; you'll choose your own next." : "Access your Final Pass Down account."}
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-5" style={{ background:"rgba(252,129,129,0.1)", border:"1px solid rgba(252,129,129,0.25)" }}>
              <AlertCircle size={15} color="#FC8181"/>
              <span style={{ color:"#FC8181", fontSize:16 }}>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>EMAIL</label>
              <input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@email.com"
                className="w-full px-4 py-3.5 rounded-xl"
                style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
            </div>
            <div>
              <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>PASSWORD</label>
              <div className="relative">
                <input type={showPw?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••••"
                  className="w-full px-4 py-3.5 rounded-xl pr-12"
                  style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
                <button type="button" onClick={()=>setShowPw(!showPw)} className="absolute right-4 top-1/2 -translate-y-1/2" style={{ color:"#6B7FA8" }}>
                  {showPw ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
            </div>
            <div style={{ textAlign:"right", marginTop:-4 }}>
              <button type="button" onClick={() => { setForgot(true); setError(""); setResetSent(false); }}
                style={{ color:"#6FAE8B", fontSize:14, textDecoration:"underline", background:"none", border:"none", cursor:"pointer" }}>
                Forgot password?
              </button>
            </div>
            <button type="submit" disabled={loading} className="w-full py-4 rounded-xl font-bold text-sm mt-2"
              style={{ background: loading ? "rgba(91,167,214,0.2)" : "linear-gradient(135deg,#5BA7D6,#6F9E94)", color: loading ? "#6FAE8B" : "#04080F", fontSize:19, boxShadow: loading ? "none" : "0 0 30px rgba(91,167,214,0.35)", cursor: loading ? "not-allowed" : "pointer" }}>
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {onGoSignup && (
            <button onClick={onGoSignup} className="w-full mt-5 text-center text-sm" style={{ color:"#6FAE8B" }}>
              Don't have an account? <span style={{ textDecoration:"underline" }}>Create one</span>
            </button>
          )}
          {partner && (
            <p className="mt-5 text-center" style={{ color:"#6B7FA8", fontSize:14.5 }}>
              No login yet? It's emailed once your partner account is activated. Questions: {FPD_EMAIL.partnerships}
            </p>
          )}
          {partner && onApplyPartner && (
            <button onClick={onApplyPartner} className="w-full mt-4 text-center text-sm" style={{ color:"#6FAE8B" }}>
              Not a partner yet? <span style={{ textDecoration:"underline" }}>Apply to become a partner</span>
            </button>
          )}

          <button onClick={onBackToSite} className="mt-8 w-full text-center text-sm" style={{ color:"#4A5A7A" }}>
            ← Back to finalpassdown.com
          </button>
        </div>
        )}
      </div>
    </div>
  );
}
