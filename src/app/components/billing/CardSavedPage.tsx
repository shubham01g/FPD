/* /card-saved — where Stripe's card page returns after an admin (or the member,
   from a link the admin sent) saved a new card (lib/billing/cardUpdate.ts).
   Public, and shows nothing about the account. */
import React from "react";
import { CheckCircle, CreditCard } from "lucide-react";

export function CardSavedPage() {
  const cancelled = new URLSearchParams(window.location.search).get("cancelled") === "1";
  return (
    <div className="size-full overflow-y-auto" style={{ display: "flex", alignItems: "center", justifyContent: "center", background: "#0A0F1A", color: "#EFF2F9", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 440 }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
          {cancelled ? <CreditCard size={30} color="#D9A55E"/> : <CheckCircle size={30} color="#5FBE91"/>}
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, fontFamily: "var(--font-display)" }}>{cancelled ? "No card was saved" : "The new card is saved"}</h1>
        <p style={{ fontSize: 16, lineHeight: 1.6, color: "#BCC5DA" }}>
          {cancelled ? "Nothing changed on the account. You can close this tab." : "Nothing was charged. Future payments on the account will use this card. You can close this tab."}
        </p>
      </div>
    </div>
  );
}
