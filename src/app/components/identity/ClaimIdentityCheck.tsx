/* The claimant's ID check inside a legacy claim (client 12-30, item 1). It
   replaced the "Your Government ID" upload: Didit checks a photo ID and a live
   selfie on its own page, and "Review Submission" opens once that's done.
   A Legacy Contact whose ID was verified before only takes the selfie
   (client 12-31; the server decides: lib/claimIdentity.ts).

   Didit opens in a NEW tab on purpose. Leaving this page would lose the files
   the claimant already chose, and there is no account to save them to. This
   page polls the server until the result arrives. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { LegalLanguageNote } from "../../i18n/LanguageSwitcher";
import { AlertTriangle, CheckCircle, Clock, ExternalLink, Loader2, ShieldCheck, UserCheck } from "lucide-react";
import { publicApi } from "../../services/publicApi";
import { ACCEPTED_DOCUMENTS, IDENTITY_CONSENT_TEXT, reviewReasonText } from "../../services/identityApi";

export interface ClaimIdentityState {
  status: "none" | "pending" | "approved" | "declined" | "in_review" | "abandoned" | "expired";
  reviewReason: string | null;
  /** Good enough to go on: passed, or waiting for the claim reviewer. */
  done: boolean;
  /** Their ID was verified before: only a selfie, matched to it. */
  faceOnly?: boolean;
}
export const NO_IDENTITY: ClaimIdentityState = { status: "none", reviewReason: null, done: false };

/** The exact wording a claimant agrees to. Stored with the check. */
const CLAIM_CONSENT_TEXT =
  "Final Pass Down uses Didit, an identity verification provider, to check a government ID (passport, driving licence or national ID card) and a short live selfie, to confirm that I am a real person and that I match my ID. Didit processes my ID images and face data on Final Pass Down's behalf. Final Pass Down keeps only the result with this claim — my name, date of birth, document type and country, and a one-way fingerprint of the document number — never the images. Later face checks, on another claim or an invitation sent to my email address, compare a new selfie with the face from this check. I agree to this identity check and to the processing of my biometric data for it.";

const POLL_MS = 3000;
const SLOW_AFTER_MS = 5 * 60_000; // then only every fifth time
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

export function ClaimIdentityCheck({ token, state, onState, preview }: {
  token: string; state: ClaimIdentityState; onState: (s: ClaimIdentityState) => void; preview?: boolean;
}) {
  const [agreed, setAgreed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const path = `/legacy-claim/${encodeURIComponent(token)}/identity`;
  const waiting = url !== null && !state.done;
  // The wording a member agreed to at their ID check already covers later face checks.
  const consentText = state.faceOnly ? IDENTITY_CONSENT_TEXT : CLAIM_CONSENT_TEXT;
  // Also after a reload, when the check was started before it.
  const watching = waiting || state.status === "pending";

  const onStateRef = useRef(onState);
  onStateRef.current = onState;
  const refresh = useCallback(async () => {
    try {
      const s = await publicApi.get<ClaimIdentityState>(path);
      if (s.status === "pending" || s.status === "none") return;
      onStateRef.current(s);
      setUrl(null);
      setAgreed(false);
    } catch { /* offline for a moment: the next poll tries again */ }
  }, [path]);

  useEffect(() => {
    if (!watching) return;
    const since = Date.now();
    let n = 0;
    const t = setInterval(() => { if (Date.now() - since < SLOW_AFTER_MS || ++n % 5 === 0) void refresh(); }, POLL_MS);
    // Phones pause timers in a background tab: look as soon as they're back.
    const back = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [watching, refresh]);

  async function start() {
    if (preview) { onState({ status: "approved", reviewReason: null, done: true }); return; }
    setError("");
    setStarting(true);
    // Opened inside the click, before any waiting, or browsers block it.
    const tab = window.open("", "_blank");
    try {
      const r = await publicApi.post<{ satisfied: boolean; url?: string }>(path, { consentText });
      if (r.satisfied || !r.url) { tab?.close(); await refresh(); return; }
      if (tab) { tab.opener = null; tab.location.href = r.url; }
      setUrl(r.url);
    } catch (err) {
      tab?.close();
      setError(err instanceof Error ? err.message : "Couldn't start the identity check. Please try again.");
    } finally {
      setStarting(false);
    }
  }

  const passed = state.status === "approved";
  const box = (tone: "ok" | "warn" | "plain"): React.CSSProperties => ({
    borderRadius: 14, padding: "18px 18px",
    border: `1px solid ${tone === "ok" ? "rgba(95,190,145,0.4)" : tone === "warn" ? "rgba(217,165,94,0.35)" : "rgba(91,110,225,0.22)"}`,
    background: tone === "ok" ? "rgba(95,190,145,0.05)" : tone === "warn" ? "rgba(217,165,94,0.06)" : "rgba(255,255,255,0.03)",
  });
  const failed = state.status === "declined" || state.status === "abandoned" || state.status === "expired";

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ color: "#AEB9F5" }}><UserCheck size={15} /></span>
        <span style={{ fontSize: 14, fontWeight: 600, color: "#E8EDF5" }}>Verify Your Identity</span>
        <span style={{ fontSize: 9, ...MONO, fontWeight: 700, padding: "2px 8px", borderRadius: 99, background: "rgba(91,110,225,0.1)", color: "#AEB9F5" }}>REQUIRED</span>
      </div>

      {state.done ? (
        <div role="status" style={{ ...box(passed ? "ok" : "warn"), display: "flex", alignItems: "flex-start", gap: 12 }}>
          {passed ? <CheckCircle size={20} color="#5FBE91" style={{ flexShrink: 0 }} /> : <Clock size={20} color="#D9A55E" style={{ flexShrink: 0 }} />}
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: passed ? "#5FBE91" : "#D9A55E" }}>
              {passed ? "Identity verified" : "Identity check received"}
            </div>
            <div style={{ fontSize: 13, color: "#A3ADC9", marginTop: 3, lineHeight: 1.6 }}>
              {passed ? (state.faceOnly ? "Didit matched your selfie to the ID you verified before. You can continue." : "Didit confirmed your ID and selfie. You can continue.")
                : "Our team will look at it together with your claim. You can continue."}
            </div>
          </div>
        </div>
      ) : waiting ? (
        <div role="status" style={{ ...box("plain"), textAlign: "center" }}>
          <Loader2 size={22} color="#AEB9F5" className="animate-spin" style={{ margin: "0 auto 10px" }} />
          <div style={{ fontSize: 14, fontWeight: 600, color: "#E8EDF5" }}>Finish the check in the other tab</div>
          <div style={{ fontSize: 13, color: "#A3ADC9", margin: "4px auto 12px", lineHeight: 1.6, maxWidth: 420 }}>
            Keep this page open. It updates on its own when Didit has your result, usually within a minute.
          </div>
          <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap" }}>
            <a href={url!} target="_blank" rel="noopener noreferrer"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "#AEB9F5" }}>
              <ExternalLink size={13} /> Open the check again
            </a>
            <button type="button" onClick={() => { setUrl(null); setAgreed(false); }}
              style={{ background: "none", border: "none", cursor: "pointer", fontSize: 13, color: "#8A9AB8" }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div style={box("plain")}>
          {failed && (
            <div role="alert" style={{ display: "flex", gap: 10, marginBottom: 14, padding: "11px 14px", borderRadius: 10,
              background: "rgba(252,129,129,0.07)", border: "1px solid rgba(252,129,129,0.25)", fontSize: 13, color: "#FC8181", lineHeight: 1.6 }}>
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{state.status === "declined"
                ? (reviewReasonText(state.reviewReason) ?? (state.faceOnly ? "The check didn't pass. Please try again in good light." : "The check didn't pass. Please try again in good light, with your ID in hand."))
                : "The check wasn't finished. You can start it again."}</span>
            </div>
          )}
          {state.status === "pending" && (
            <div role="status" style={{ display: "flex", gap: 10, marginBottom: 14, padding: "11px 14px", borderRadius: 10,
              background: "rgba(217,165,94,0.07)", border: "1px solid rgba(217,165,94,0.25)", fontSize: 13, color: "#D9A55E", lineHeight: 1.6 }}>
              <Clock size={14} style={{ flexShrink: 0, marginTop: 3 }} />
              <span>You already started a check. If you finished it, the result will show here on its own. If not, start it again below.</span>
            </div>
          )}
          <div style={{ fontSize: 13, color: "#A3ADC9", lineHeight: 1.6, marginBottom: 14 }}>
            {state.faceOnly
              ? <>We verified your ID before, so you only need a short live selfie. Didit, our identity partner, matches it to that ID. It takes about 30 seconds and opens in a new tab.</>
              : <>Didit, our identity partner, checks a photo of {ACCEPTED_DOCUMENTS} and a short live selfie. It takes about two minutes and opens in a new tab.</>}
          </div>
          <label style={{ display: "flex", gap: 11, alignItems: "flex-start", cursor: "pointer", marginBottom: 14, fontSize: 12.5, color: "#A3ADC9", lineHeight: 1.6 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={starting}
              style={{ marginTop: 3, width: 17, height: 17, flexShrink: 0, accentColor: "#5B6EE1" }} />
            <span><LegalLanguageNote/><span translate="no">{consentText}</span></span>
          </label>
          {error && <div role="alert" style={{ fontSize: 13, color: "#FC8181", marginBottom: 12 }}>{error}</div>}
          <button type="button" onClick={() => void start()} disabled={!agreed || starting}
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "13px 20px",
              borderRadius: 12, border: "none", fontSize: 14, fontWeight: 700, cursor: agreed && !starting ? "pointer" : "default",
              background: agreed ? "linear-gradient(135deg,#5B6EE1,#7E6BD8)" : "rgba(91,110,225,0.15)", color: agreed ? "#fff" : "#8A9AB8" }}>
            {starting ? <><Loader2 size={15} className="animate-spin" /> Opening Didit…</> : <><ShieldCheck size={15} /> {failed ? "Try Again" : "Verify My Identity"}</>}
          </button>
        </div>
      )}
    </div>
  );
}
