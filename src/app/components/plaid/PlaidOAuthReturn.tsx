/* /plaid-oauth — where some banks send the member back after signing in on
   the bank's own site (OAuth, mostly on phones and in-app browsers). Plaid
   Link is re-opened with the same Link token to finish, then the member goes
   back to Financial Records. */
import React, { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { takePendingOAuth } from "../../services/plaidApi";
import { usePlaidFlow } from "./usePlaidFlow";

export function PlaidOAuthReturn({ onFinished }: { onFinished: (to: string) => void }) {
  const pending = useMemo(() => takePendingOAuth(), []);
  const [message, setMessage] = useState("Finishing your bank connection…");
  const back = pending?.returnTo ?? "/dashboard?page=financial-records";

  usePlaidFlow({
    resume: pending ? { linkToken: pending.linkToken, itemId: pending.itemId, business: pending.business ?? false, receivedRedirectUri: window.location.href } : undefined,
    onDone: (r) => {
      toast.success(r.kind === "linked"
        ? `${r.institution ?? "Your bank"} connected: ${r.added} account${r.added === 1 ? "" : "s"} added.`
        : "Reconnected.");
      onFinished(back);
    },
    onError: (m) => { toast.error(m); setMessage(m); setTimeout(() => onFinished(back), 2500); },
  });

  return (
    <div style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0A0F1A", color: "#EFF2F9", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 420 }}>
        {pending ? <Loader2 size={28} className="animate-spin" style={{ margin: "0 auto 14px" }}/> : null}
        <div style={{ fontSize: 17, lineHeight: 1.6 }}>
          {pending ? message : "This bank sign-in has expired."}
        </div>
        <button onClick={() => onFinished(back)} style={{ marginTop: 18, background: "none", border: "none", color: "#AEB9F5", fontSize: 15, cursor: "pointer" }}>
          Back to Financial Records
        </button>
      </div>
    </div>
  );
}
