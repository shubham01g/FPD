/* /verify/return?v=<verification id> — Didit sends the member here after its
   hosted ID + selfie page. Didit's ?status= is only a hint: we poll our own
   server (which hears from Didit's webhook) for up to 2 minutes, then go back
   to where the member started. Reachable signed out too, because people often
   finish on their phone via Didit's QR code. */
import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle, Clock, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { clearReturn, IdentityApiError, reviewReasonText, takeReturn, waitForDecision, type IdentityStatus } from "../../services/identityApi";

type View = "loading" | "signed_out" | "approved" | "in_review" | "declined" | "unfinished" | "slow" | "invalid";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function VerifyReturn({ onFinished }: { onFinished: (to: string) => void }) {
  const { session, loading } = useAuth();
  const verificationId = useMemo(() => new URLSearchParams(window.location.search).get("v") ?? "", []);
  const back = useMemo(() => takeReturn(), []);
  const backPath = back?.path ?? (back?.purpose === "emergency_recovery" ? "/dashboard?page=disaster-recovery" : "/dashboard?page=account-settings");
  const [view, setView] = useState<View>("loading");
  const [status, setStatus] = useState<IdentityStatus | null>(null);

  useEffect(() => {
    if (loading) return;
    // A legacy claimant's check opens in its own tab; the claim page they
    // started from shows the result (ClaimIdentityCheck.tsx).
    if (new URLSearchParams(window.location.search).get("claim") === "1") { setView("signed_out"); return; }
    if (!UUID_RE.test(verificationId)) { setView("invalid"); return; }
    if (!session) { setView("signed_out"); return; }
    const ctrl = new AbortController();
    waitForDecision({ verificationId }, { maxMs: 120_000, signal: ctrl.signal })
      .then((s) => {
        if (ctrl.signal.aborted) return;
        setStatus(s);
        const st = s?.latest?.status;
        if (st === "approved") {
          setView("approved");
          clearReturn();
          setTimeout(() => onFinished(backPath), 1800);
        } else if (st === "in_review") setView("in_review");
        else if (st === "declined") setView("declined");
        else if (st === "abandoned" || st === "expired") setView("unfinished");
        else setView("slow");
      })
      .catch((e) => { if (!ctrl.signal.aborted) setView(e instanceof IdentityApiError && e.code === "signed_out" ? "signed_out" : "slow"); });
    return () => ctrl.abort();
  }, [loading, session, verificationId, backPath, onFinished]);

  const reason = reviewReasonText(status?.latest?.reviewReason);
  const er = (status?.latest?.purpose ?? back?.purpose) === "emergency_recovery";

  const content: Record<View, { icon: React.ReactNode; title: string; text: string }> = {
    loading: { icon: <Loader2 size={30} className="animate-spin"/>, title: "Checking your result…", text: "This usually takes a few seconds." },
    signed_out: { icon: <ShieldCheck size={30}/>, title: "Thanks — your check was sent", text: "Go back to the device or tab where you started. It will update there on its own." },
    approved: { icon: <CheckCircle size={30} color="#5FBE91"/>, title: "Identity verified", text: er ? "Emergency Recovery is opening now. Taking you back…" : "Thanks. Taking you back…" },
    in_review: { icon: <Clock size={30} color="#D9A55E"/>, title: "We're taking a closer look", text: `${reason ?? "Your check needs a quick review by our team."} We'll email you as soon as it's decided.` },
    declined: { icon: <ShieldAlert size={30} color="#D06B6B"/>, title: "We couldn't verify you", text: reason ?? "The check didn't pass. You can try again, or contact support if you think this is a mistake." },
    unfinished: { icon: <ShieldAlert size={30} color="#D9A55E"/>, title: "The check wasn't finished", text: "You can start it again whenever you're ready." },
    slow: { icon: <Clock size={30}/>, title: "Still working on it", text: "Didit hasn't sent the result yet. You can go back now; the page will update when it arrives, and we'll email you if a person needs to review it." },
    invalid: { icon: <ShieldAlert size={30}/>, title: "This link isn't valid", text: "Please start the identity check again from Final Pass Down." },
  };
  const c = content[view];

  return (
    <div style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0A0F1A", color: "#EFF2F9", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 460 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>{c.icon}</div>
        <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, fontFamily: "var(--font-display)" }}>{c.title}</div>
        <div style={{ fontSize: 16, lineHeight: 1.6, color: "#BCC5DA" }}>{c.text}</div>
        {view !== "loading" && view !== "approved" && view !== "signed_out" && (
          <button onClick={() => onFinished(backPath)} style={{ marginTop: 22, background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", border: "none", color: "#fff", fontSize: 15, fontWeight: 700, padding: "12px 22px", borderRadius: 99, cursor: "pointer" }}>
            Back to Final Pass Down
          </button>
        )}
      </div>
    </div>
  );
}
