/* "Get paid by bank transfer" — an affiliate's or partner's Stripe Connect
   payout account (client fix list 2026-12-16, item 16). Shown on the
   Affiliate Program page and in the Partner Portal's Payouts tab.

   Connect bank account → Stripe's onboarding page (bank details and the
   identity checks Stripe needs for payouts; nothing is typed here) → back
   here with ?payouts=return, which refreshes the status. Once Stripe turns
   payouts on, Final Pass Down's "Send via Stripe" pays commissions straight
   to that bank by ACH. */
import React, { useCallback, useEffect, useState } from "react";
import { Landmark, Loader2, ExternalLink, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { payoutAccountApi, PayoutAccountError, type PayoutAccountStatus } from "../services/payoutAccount";

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

export function PayoutAccountCard({ returnPath, cardStyle, text = "#E8EDF5", muted = "#8A9AB8" }: {
  returnPath: "/partner" | "/dashboard?page=affiliate";
  cardStyle: React.CSSProperties;
  text?: string;
  muted?: string;
}) {
  const [state, setState] = useState<{ account: PayoutAccountStatus | null; stripeReady: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "connect" | "refresh" | "dashboard">("");

  const load = useCallback(async (fromStripe: boolean) => {
    try {
      if (fromStripe) {
        const { account } = await payoutAccountApi.refresh();
        const s = await payoutAccountApi.status();
        setState({ account: account ?? s.account, stripeReady: s.stripeReady });
      } else {
        const s = await payoutAccountApi.status();
        setState({ account: s.account, stripeReady: s.stripeReady });
      }
      setError("");
    } catch (err) {
      // 403: not an affiliate/partner (yet) — the card just isn't shown.
      if (err instanceof PayoutAccountError && err.status === 403) { setState(null); setError("hide"); return; }
      setError(err instanceof Error ? err.message : "Couldn't load your payout account");
    }
  }, []);

  useEffect(() => {
    // Back from Stripe's onboarding: read the new status, then tidy the URL.
    const params = new URLSearchParams(window.location.search);
    const back = params.get("payouts");
    void load(back === "return");
    if (back) {
      if (back === "retry") toast.message("The Stripe link expired. Click \"Continue setup\" to open a new one.");
      params.delete("payouts");
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [load]);

  const go = async (kind: "connect" | "dashboard") => {
    setBusy(kind);
    try {
      const { url } = kind === "connect" ? await payoutAccountApi.connect(returnPath) : await payoutAccountApi.dashboard();
      window.location.href = url;
    } catch (err) {
      setBusy("");
      toast.error(err instanceof Error ? err.message : "Couldn't open Stripe");
      // If Stripe said bank payouts aren't switched on, the card now says so instead of keeping the button.
      if (err instanceof PayoutAccountError && err.status === 503) void load(false);
    }
  };

  const refresh = async () => {
    setBusy("refresh");
    await load(true);
    setBusy("");
  };

  if (error === "hide") return null;
  const a = state?.account ?? null;
  const ready = Boolean(a?.payoutsEnabled);
  const started = Boolean(a);

  const btn = (primary: boolean): React.CSSProperties => ({
    background: primary ? "linear-gradient(135deg,#5B6EE1,#4A5BCB)" : "rgba(255,255,255,0.05)",
    color: primary ? "#F0F4FA" : "#C9D2F5",
  });

  return (
    <div className="p-5 sm:p-6" style={cardStyle}>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Landmark size={17} color="#AEB9F5"/>
            <span style={{ color: text, fontSize: 17, fontWeight: 600 }}>Get paid by bank transfer (ACH)</span>
          </div>
          {!state && !error && <div className="flex items-center gap-2 mt-2" style={{ color: muted, fontSize: 14.5 }}><Loader2 size={14} className="animate-spin"/> Checking your payout account…</div>}
          {error && <div className="mt-2" style={{ color: "#FC8181", fontSize: 14.5 }}>{error}</div>}
          {state && !started && (
            <p className="mt-2" style={{ color: muted, fontSize: 14.5, lineHeight: 1.6, maxWidth: 560 }}>
              Connect your bank account through Stripe, our payment provider, to receive your commissions. You enter your bank details on Stripe's secure page; Final Pass Down never sees your account number.
            </p>
          )}
          {state && started && !ready && (
            <p className="mt-2 flex items-start gap-2" style={{ color: "#F6AD55", fontSize: 14.5, lineHeight: 1.6, maxWidth: 560 }}>
              <AlertTriangle size={15} className="flex-shrink-0 mt-0.5"/>
              {a!.detailsSubmitted
                ? `Stripe is checking your details${a!.requirementsDue ? ` and still needs ${a!.requirementsDue} item${a!.requirementsDue === 1 ? "" : "s"} from you` : ""}. Payouts start once it's done.`
                : "Your bank setup isn't finished. Continue where you left off on Stripe."}
            </p>
          )}
          {state && ready && (
            <p className="mt-2 flex items-center gap-2" style={{ color: "#8FD0AA", fontSize: 14.5 }}>
              <CheckCircle2 size={15}/> Payouts on{a!.bankLast4 ? <> · <span style={MONO}>{a!.bankName ?? "Bank"} •••• {a!.bankLast4}</span></> : null}
            </p>
          )}
          {state && !state.stripeReady && (
            <p className="mt-2" style={{ color: muted, fontSize: 13.5 }}>Bank payouts are being set up by Final Pass Down. Until then, payouts are arranged with the team.</p>
          )}
        </div>
        {state && state.stripeReady && (
          <div className="flex items-center gap-2 flex-wrap">
            {!ready && (
              <button onClick={() => void go("connect")} disabled={busy !== ""} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60" style={btn(true)}>
                {busy === "connect" ? <Loader2 size={14} className="animate-spin"/> : <ExternalLink size={14}/>}
                {started ? "Continue setup" : "Connect bank account"}
              </button>
            )}
            {a?.detailsSubmitted && (
              <button onClick={() => void go("dashboard")} disabled={busy !== ""} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60" style={btn(false)}>
                {busy === "dashboard" ? <Loader2 size={14} className="animate-spin"/> : <ExternalLink size={14}/>}
                Change bank / see payouts
              </button>
            )}
            {started && (
              <button onClick={() => void refresh()} disabled={busy !== ""} aria-label="Refresh status" title="Refresh status" className="p-2.5 rounded-xl disabled:opacity-60" style={btn(false)}>
                {busy === "refresh" ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
