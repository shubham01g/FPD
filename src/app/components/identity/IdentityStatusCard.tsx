/* Account & Profile → Security: the member's identity check status, with a
   voluntary "Verify my identity" button. Verifying here puts an ID on file,
   so a later Emergency Recovery needs only a quick selfie. Renders inside
   AccountSettings' .fpd-acct styles (card, sec-title, btn-primary). */
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle, Clock, ShieldCheck } from "lucide-react";
import { getIdentityStatus, type IdentityStatus } from "../../services/identityApi";
import { IdentityVerifyDialog } from "./IdentityVerifyDialog";

const MUTED = "#A3ADC9", POS = "#5FBE91", WARN = "#D9A55E";

export function IdentityStatusCard() {
  const [status, setStatus] = useState<IdentityStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    getIdentityStatus({ purpose: "settings" }).then((s) => { setStatus(s); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const verifiedAt = status?.identityVerifiedAt;
  const inReview = !verifiedAt && status?.latest?.status === "in_review";

  return (
    <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <h3 className="sec-title" style={{ marginBottom: 0, display: "flex", alignItems: "center", gap: 9 }}>
        <ShieldCheck size={19}/> Identity Verification
      </h3>
      {failed ? (
        <p style={{ color: MUTED, margin: 0, fontSize: 15 }}>Identity verification isn't available right now.</p>
      ) : !status ? (
        <p style={{ color: MUTED, margin: 0, fontSize: 15 }}>Loading…</p>
      ) : verifiedAt ? (
        <p style={{ margin: 0, fontSize: 15.5, display: "flex", gap: 9, alignItems: "flex-start", color: POS }}>
          <CheckCircle size={18} style={{ flexShrink: 0, marginTop: 3 }}/>
          <span>Identity verified on {new Date(verifiedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}. {status.enforced ? "If you ever need Emergency Recovery, a quick selfie is all it takes." : "Any later check is just a quick selfie."}</span>
        </p>
      ) : inReview ? (
        <p style={{ margin: 0, fontSize: 15.5, display: "flex", gap: 9, alignItems: "flex-start", color: WARN }}>
          <Clock size={18} style={{ flexShrink: 0, marginTop: 3 }}/>
          <span>Your identity check is being reviewed by our team. We'll email you when it's decided.</span>
        </p>
      ) : (
        <>
          <p style={{ color: MUTED, margin: 0, fontSize: 15.5, lineHeight: 1.7 }}>
            Verify your identity once with a photo ID and a short selfie, through our provider Didit. {status.enforced
              ? "Emergency Recovery always asks for a check before it opens; with your ID already on file, that check is just a quick selfie."
              : "With your ID on file, any later check is just a quick selfie."}
          </p>
          <div><button className="btn-primary" onClick={() => setOpen(true)}>Verify my identity</button></div>
        </>
      )}
      <IdentityVerifyDialog
        open={open}
        onClose={() => { setOpen(false); load(); }}
        purpose="settings"
        returnPath="/dashboard?page=account-settings"
        onSatisfied={load}
      />
    </div>
  );
}
