/* Account & Profile → Security: only the date of the last passed check (client
   12-19, item 3). "Verify" shows only when a check is needed: no ID on file
   yet, or the monthly face check is due (its date is never shown). Renders
   inside AccountSettings' .fpd-acct styles (card, sec-title, btn-primary). */
import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle, Clock, ShieldCheck } from "lucide-react";
import { getIdentityStatus, reviewReasonText, type IdentityStatus } from "../../services/identityApi";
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
  const lastAt = status?.lastVerifiedAt ?? verifiedAt;
  const inReview = status?.latest?.status === "in_review";
  // No ID on file: the full ID check. ID on file and the monthly check due: a selfie.
  const purpose = verifiedAt ? "periodic" : "settings";
  const under18 = !verifiedAt && status?.latest?.reviewReason === "under_18";
  const showVerify = !inReview && !under18 && (!verifiedAt || !!status?.periodicDue);
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <h3 className="sec-title" style={{ marginBottom: 0, display: "flex", alignItems: "center", gap: 9 }}>
        <ShieldCheck size={19}/> Identity Verification
      </h3>
      {failed ? (
        <p style={{ color: MUTED, margin: 0, fontSize: 15 }}>Identity verification isn't available right now.</p>
      ) : !status ? (
        <p style={{ color: MUTED, margin: 0, fontSize: 15 }}>Loading…</p>
      ) : (
        <>
          {lastAt ? (
            <p style={{ margin: 0, fontSize: 15.5, display: "flex", gap: 9, alignItems: "center", color: POS }}>
              <CheckCircle size={18} style={{ flexShrink: 0 }}/>
              <span>Last verified on {fmt(lastAt)}</span>
            </p>
          ) : !inReview && (
            <p style={{ color: MUTED, margin: 0, fontSize: 15.5 }}>{under18 ? reviewReasonText("under_18") : "Not verified yet."}</p>
          )}
          {inReview && (
            <p style={{ margin: 0, fontSize: 15.5, display: "flex", gap: 9, alignItems: "flex-start", color: WARN }}>
              <Clock size={18} style={{ flexShrink: 0, marginTop: 3 }}/>
              <span>Your latest check is being reviewed by our team. We'll email you when it's decided.</span>
            </p>
          )}
          {showVerify && <div><button className="btn-primary" onClick={() => setOpen(true)}>Verify</button></div>}
        </>
      )}
      <IdentityVerifyDialog
        open={open}
        onClose={() => { setOpen(false); load(); }}
        purpose={purpose}
        returnPath="/dashboard?page=account-settings"
        onSatisfied={load}
      />
    </div>
  );
}
