import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, AlertCircle, CheckCircle2, Lock } from "lucide-react";
import { FpdLogo } from "./FpdLogo";
import { birthdateProblem } from "../utils/age";
import {
  signUpWithPassword, signupGate, formatLaunchDate, isSignupRefusedByDatabase, type SignupGate,
} from "../services/auth";

interface UserSignupProps {
  onSignedUp: () => void;
  onGoLogin: () => void;
  onBackToSite: () => void;
  /** Where the confirmation email's link should land, signed in. */
  afterConfirmPath?: string;
}

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

const COUNTRIES = [
  "United States", "Canada", "United Kingdom", "Australia", "Ireland",
  "Germany", "France", "Spain", "Mexico", "India", "Other",
];
const REFERRAL_SOURCES = [
  { id: "search",   label: "Search engine" },
  { id: "social",   label: "Social media" },
  { id: "friend",   label: "Friend or family" },
  { id: "advisor",  label: "Financial / legal advisor" },
  { id: "ad",       label: "Online ad" },
  { id: "other",    label: "Other" },
];

function detectDeviceType(): "mobile" | "tablet" | "desktop" {
  const ua = navigator.userAgent;
  if (/iPad|Android(?!.*Mobile)|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone|iPod/i.test(ua)) return "mobile";
  return "desktop";
}

const fieldStyle: React.CSSProperties = {
  background: "rgba(91,167,214,0.06)", border: "1px solid rgba(91,167,214,0.25)",
  color: "#E8EDF5", fontSize: 17.5, outline: "none",
  // Native popups (select list, date picker) follow this, not the page theme.
  colorScheme: "dark",
};

export function UserSignup({ onSignedUp, onGoLogin, onBackToSite, afterConfirmPath }: UserSignupProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmEmailSent, setConfirmEmailSent] = useState(false);

  // Founders launch gate: until launch a new account needs the invitation
  // code. A link like /signup?code=founders50 fills it in. `gate` is
  // undefined while loading and null if it couldn't be read; the field shows
  // in both cases and the database has the final say.
  const [inviteCode, setInviteCode] = useState(
    () => new URLSearchParams(window.location.search).get("code") ?? "",
  );
  const [gate, setGate] = useState<SignupGate | null | undefined>(undefined);
  const [invitationOnly, setInvitationOnly] = useState(false);
  useEffect(() => { signupGate().then(setGate); }, []);
  // Someone invited as a Legacy or Guardian Contact signs up from their
  // invite link; the invitation stands in for the founders code (the
  // database checks it is a live one).
  const contactInviteToken = afterConfirmPath?.match(/^\/contact-accept\/([0-9a-f]{64})$/)?.[1];
  const gateOpen = gate?.open === true || !!contactInviteToken;
  const gateKnownClosed = gate && !contactInviteToken ? !gate.open : false;
  const launchDate = formatLaunchDate(gate?.opensAt);

  // On a phone the submit button is a long scroll below the messages, so
  // bring whichever one just appeared into view.
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (invitationOnly || error) messageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [invitationOnly, error]);

  // Optional demographics — used only for aggregate admin analytics, never
  // required to create an account.
  const [gender, setGender] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [country, setCountry] = useState("");
  const [referralSource, setReferralSource] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInvitationOnly(false);
    if (gateKnownClosed && !inviteCode.trim()) { setInvitationOnly(true); return; }
    if (!fullName || !email || !password) { setError("Please fill in every field."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    const ageProblem = birthdateProblem(birthdate);
    if (ageProblem) { setError(ageProblem); return; }
    setLoading(true);

    // Whether we know the code is right (or not needed), so a refusal from
    // the database below can be told apart from a wrong code.
    let codeConfirmed = gateOpen;
    if (gateKnownClosed) {
      const check = await signupGate(inviteCode);
      if (check && !check.codeOk) { setLoading(false); setInvitationOnly(true); return; }
      codeConfirmed = Boolean(check?.codeOk);
    }

    const { data, error: signUpError } = await signUpWithPassword(email, password, fullName, {
      gender: gender || undefined,
      birthdate: birthdate || undefined,
      country: country || undefined,
      deviceType: detectDeviceType(),
      referralSource: referralSource || undefined,
      inviteCode: gateOpen ? undefined : inviteCode,
      contactInviteToken,
    }, afterConfirmPath);
    setLoading(false);
    if (signUpError) {
      // The launch gate refusing the account comes back as a bare HTTP 500.
      if (isSignupRefusedByDatabase(signUpError)) {
        if (contactInviteToken) { setError("This invitation link is no longer valid. Ask the person who invited you to send it again."); return; }
        if (!codeConfirmed) { setInvitationOnly(true); return; }
        setError("We couldn't create your account just now. Please try again in a moment.");
        return;
      }
      setError(signUpError.message);
      return;
    }

    if (data.session) { onSignedUp(); return; }
    // Email confirmation is required before a session exists.
    setConfirmEmailSent(true);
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
            <div style={{ color:"#34456A", fontSize:11, letterSpacing:"0.15em", ...MONO }}>YOUR DIGITAL LEGACY VAULT</div>
          </div>
          <h1 style={{ fontFamily:"var(--font-display)", fontSize:"clamp(2.5rem,5vw,3.8rem)", color:"#E8EDF5", lineHeight:1.15, marginBottom:20 }}>
            My Life.<br /><span style={{ color:"#6FAE8B" }}>My Way.</span>
          </h1>
          <p style={{ color:"#6B7FA8", fontSize:19, lineHeight:1.8, maxWidth:380 }}>
            Create your account to start securing your documents, final wishes, and legacy contacts.
          </p>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <FpdLogo width={200} style={{ marginBottom:8 }}/>
          </div>

          {confirmEmailSent ? (
            <div className="text-center">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
                style={{ background:"rgba(111,174,139,0.12)", border:"1px solid rgba(111,174,139,0.3)" }}>
                <CheckCircle2 size={28} color="#6FAE8B"/>
              </div>
              <h2 style={{ fontFamily:"var(--font-display)", fontSize:30, color:"#E8EDF5", marginBottom:8 }}>Check your email</h2>
              <p style={{ color:"#6B7FA8", fontSize:17.5, marginBottom:24 }}>
                We sent a confirmation link to <strong style={{ color:"#B8C8E0" }}>{email}</strong>. Open it and you'll go straight into your account. There's no need to sign in again.
              </p>
              <button onClick={onGoLogin} className="w-full text-center text-sm" style={{ color:"#6FAE8B", fontSize:16 }}>
                Already confirmed on another device? Sign in
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <h2 style={{ fontFamily:"var(--font-display)", fontSize:35.5, color:"#E8EDF5", marginBottom:8 }}>Create Your Account</h2>
                <p style={{ color:"#6B7FA8", fontSize:17.5 }}>Start building your Final Pass Down vault.</p>
              </div>

              <div ref={messageRef} style={{ scrollMarginTop: 16 }}/>
              {invitationOnly && (
                <div role="alert" className="flex items-start gap-3 px-4 py-4 rounded-xl mb-5" style={{ background:"rgba(217,165,94,0.1)", border:"1px solid rgba(217,165,94,0.35)" }}>
                  <Lock size={18} color="#D9A55E" style={{ flexShrink:0, marginTop:3 }}/>
                  <div>
                    <div style={{ color:"#E8C48E", fontSize:18, fontWeight:700, marginBottom:2 }}>Only by invitation</div>
                    <div style={{ color:"#C9B08A", fontSize:16 }}>Final Pass Down launches {launchDate}.</div>
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-center gap-3 px-4 py-3 rounded-xl mb-5" style={{ background:"rgba(252,129,129,0.1)", border:"1px solid rgba(252,129,129,0.25)" }}>
                  <AlertCircle size={15} color="#FC8181"/>
                  <span style={{ color:"#FC8181", fontSize:16 }}>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {!gateOpen && (
                  <div>
                    <label htmlFor="fpd-invite-code" style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>INVITATION CODE</label>
                    <input id="fpd-invite-code" type="text" value={inviteCode}
                      onChange={e => { setInviteCode(e.target.value); setInvitationOnly(false); }}
                      placeholder="Enter your invitation code" autoComplete="off" autoCapitalize="none" spellCheck={false}
                      className="w-full px-4 py-3.5 rounded-xl"
                      style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
                    <p style={{ color:"#4A5A7A", fontSize:14, marginTop:6 }}>
                      Final Pass Down launches {launchDate}. Until then, new accounts are by invitation only.
                    </p>
                  </div>
                )}
                <div>
                  <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>FULL NAME</label>
                  <input type="text" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="James Doe"
                    className="w-full px-4 py-3.5 rounded-xl"
                    style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
                </div>
                <div>
                  <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>EMAIL</label>
                  <input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@email.com"
                    className="w-full px-4 py-3.5 rounded-xl"
                    style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
                </div>
                <div>
                  <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>PASSWORD</label>
                  <div className="relative">
                    <input type={showPw?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"
                      className="w-full px-4 py-3.5 rounded-xl pr-12"
                      style={{ background:"rgba(91,167,214,0.06)", border:"1px solid rgba(91,167,214,0.25)", color:"#E8EDF5", fontSize:17.5, outline:"none" }}/>
                    <button type="button" onClick={()=>setShowPw(!showPw)} className="absolute right-4 top-1/2 -translate-y-1/2" style={{ color:"#6B7FA8" }}>
                      {showPw ? <EyeOff size={16}/> : <Eye size={16}/>}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="fpd-birthdate" style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>DATE OF BIRTH</label>
                  <input id="fpd-birthdate" type="date" value={birthdate} onChange={e=>setBirthdate(e.target.value)} max={new Date().toISOString().slice(0,10)}
                    aria-describedby="fpd-age-note" className="w-full px-4 py-3.5 rounded-xl" style={fieldStyle}/>
                  <p id="fpd-age-note" style={{ color:"#8A9AB8", fontSize:14, marginTop:6 }}>You must be 18 years of age or older to join Final Pass Down.</p>
                </div>
                <div className="pt-2">
                  <div style={{ color:"#4A5A7A", fontSize:13, ...MONO, marginBottom:10 }}>OPTIONAL — HELPS US IMPROVE THE PRODUCT</div>
                  {/* One column on phones: two per row cut off "Prefer not to say"
                      and the date, and misaligned the two-line label's select. */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>GENDER</label>
                      <select value={gender} onChange={e=>setGender(e.target.value)} className="w-full px-4 py-3.5 rounded-xl fpd-select-dark" style={fieldStyle}>
                        <option value="">Prefer not to say</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="nonbinary">Non-binary</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>COUNTRY</label>
                      <select data-i18n="address" value={country} onChange={e=>setCountry(e.target.value)} className="w-full px-4 py-3.5 rounded-xl fpd-select-dark" style={fieldStyle}>
                        <option value="">Select...</option>
                        {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ color:"#6B7FA8", fontSize:14, ...MONO, display:"block", marginBottom:6 }}>HOW DID YOU HEAR ABOUT US?</label>
                      <select value={referralSource} onChange={e=>setReferralSource(e.target.value)} className="w-full px-4 py-3.5 rounded-xl fpd-select-dark" style={fieldStyle}>
                        <option value="">Select...</option>
                        {REFERRAL_SOURCES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
                <button type="submit" disabled={loading} className="w-full py-4 rounded-xl font-bold text-sm mt-2"
                  style={{ background: loading ? "rgba(91,167,214,0.2)" : "linear-gradient(135deg,#5BA7D6,#6F9E94)", color: loading ? "#6FAE8B" : "#04080F", fontSize:19, boxShadow: loading ? "none" : "0 0 30px rgba(91,167,214,0.35)", cursor: loading ? "not-allowed" : "pointer" }}>
                  {loading ? "Creating account..." : "Create Account"}
                </button>
                <p style={{ color:"#6B7FA8", fontSize:14, lineHeight:1.6, textAlign:"center" }}>
                  Before your vault opens you'll be asked to read and accept our{" "}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" style={{ color:"#8FB8E0", textDecoration:"underline" }}>Terms of Service</a>,{" "}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color:"#8FB8E0", textDecoration:"underline" }}>Privacy Policy</a> and{" "}
                  <a href="/refund-policy" target="_blank" rel="noopener noreferrer" style={{ color:"#8FB8E0", textDecoration:"underline" }}>Refund &amp; Cancellation Policy</a>.
                </p>
              </form>

              <button onClick={onGoLogin} className="w-full mt-5 text-center text-sm" style={{ color:"#6FAE8B" }}>
                Already have an account? <span style={{ textDecoration:"underline" }}>Sign in</span>
              </button>
            </>
          )}

          <button onClick={onBackToSite} className="mt-8 w-full text-center text-sm" style={{ color:"#4A5A7A" }}>
            ← Back to finalpassdown.com
          </button>
        </div>
      </div>
    </div>
  );
}
