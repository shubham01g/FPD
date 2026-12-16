import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, CreditCard, Lock, LogOut, RotateCcw, Shield, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useDemo } from "../context/DemoContext";
import { billing, type Interval } from "../services/billing";
import { annualSavingPct, formatPrice, formatStorage, PLAN_FEATURES, usePlans } from "../utils/planCatalog";
import { CheckoutConsentModal, type Purchase } from "./billing/CheckoutConsentModal";

const TEXT   = "#EFF2F9";
const MUTED  = "#A3ADC9";
const ACCENT = "#5B6EE1";
const NEG    = "#D06B6B";
const POS    = "#5FBE91";

/** Strip shown while a renewal payment is failing and Stripe is retrying. */
export function PastDueBanner() {
  const [busy, setBusy] = useState(false);
  const openPortal = async () => {
    setBusy(true);
    try { window.location.assign((await billing.portal()).url); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Could not open billing"); setBusy(false); }
  };
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-2.5"
      style={{ background: "rgba(208,107,107,0.1)", borderBottom: "1px solid rgba(208,107,107,0.3)" }}>
      <div className="flex items-center gap-2" style={{ color: "#F08A8A", fontSize: 15 }}>
        <AlertTriangle size={14}/>
        <span>Your last payment didn't go through. Please update your card to keep your plan.</span>
      </div>
      <button onClick={() => void openPortal()} disabled={busy} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl disabled:opacity-60"
        style={{ background: "rgba(208,107,107,0.16)", color: "#F08A8A", fontSize: 14, fontWeight: 600, border: "1px solid rgba(208,107,107,0.35)" }}>
        <CreditCard size={13}/> {busy ? "Opening…" : "Update card"}
      </button>
    </div>
  );
}

/** Strip shown while the 14-day Starter ($1.99, paid once) is running. */
export function StarterPassBanner({ daysLeft, endsAt, onChoose }: { daysLeft: number; endsAt: string; onChoose: () => void }) {
  const when = new Date(endsAt).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-2.5"
      style={{ background: "rgba(217,154,107,0.1)", borderBottom: "1px solid rgba(217,154,107,0.3)" }}>
      <div className="flex items-center gap-2" style={{ color: "#E8B48C", fontSize: 15 }}>
        <Clock size={14}/>
        <span>
          {daysLeft <= 1 ? "Your Starter plan ends today" : `${daysLeft} days left on your Starter plan`} ({when}).
          {" "}Choose a plan to keep using your vault after that.
        </span>
      </div>
      <button onClick={onChoose} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl"
        style={{ background: "rgba(217,154,107,0.16)", color: "#E8B48C", fontSize: 14, fontWeight: 600, border: "1px solid rgba(217,154,107,0.35)" }}>
        <CreditCard size={13}/> Choose a plan
      </button>
    </div>
  );
}

export type PlanWallReason = "choose" | "cancelled" | "starter_ended";

/** Strip across the locked dashboard while the account has no plan: the
 *  member can look around, but every feature opens the plan picker. */
export function LockedPortalBanner({ reason, onChoose }: { reason: PlanWallReason; onChoose: () => void }) {
  const text = reason === "choose"
    ? "Your account isn't active yet. Look around, then choose a plan to unlock every feature."
    : reason === "starter_ended"
      ? "Your 14-day Starter has ended. Everything you stored is safe. Choose a plan to unlock your vault again."
      : "Your plan has ended. Everything you stored is safe. Choose a plan to unlock your vault again.";
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-3"
      style={{ background: "rgba(91,110,225,0.14)", borderBottom: "1px solid rgba(91,110,225,0.38)" }}>
      <div className="flex items-center gap-2" style={{ color: TEXT, fontSize: 15.5 }}>
        <Lock size={15} color="#8FA0F0" style={{ flexShrink: 0 }}/>
        <span>{text}</span>
      </div>
      <button onClick={onChoose} className="flex items-center gap-1.5 px-4 py-2 rounded-xl"
        style={{ background: `linear-gradient(180deg,#7E6BD8,${ACCENT})`, color: "#fff", fontSize: 15, fontWeight: 600, border: "none" }}>
        <CreditCard size={14}/> Choose a plan
      </button>
    </div>
  );
}

/** The plan picker for an account with no plan to use: it hasn't bought one
 *  yet ("choose"), or a paid plan ended — cancelled, or the card kept failing
 *  ("cancelled"). There is no free plan (migration 059), so the vault opens
 *  only once Stripe confirms a payment or an admin comps a plan. Everything
 *  stored is kept. Shown over the locked dashboard (onClose set: the member
 *  can close it and keep looking around); without onClose it fills the page.
 *  Someone who is also a Legacy/Guardian Contact can still open "Shared with
 *  me", which never needs a plan. */
export function PlanWall({ onSignOut, reason = "choose", starterUsed = false, onOpenShared, onClose }: {
  onSignOut: () => void;
  /** starter_ended: the 14-day Starter ($1.99 once) is over. */
  reason?: PlanWallReason;
  /** This account already bought its one Starter: don't offer it again. */
  starterUsed?: boolean;
  onOpenShared?: () => void;
  /** Set when shown over the locked dashboard: closes the picker. */
  onClose?: () => void;
}) {
  const { user } = useDemo();
  const [interval, setBillingInterval] = useState<Interval>("month");
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const plans = usePlans().filter(p => p.billable && !(p.passDays && starterUsed));
  const firstName = user.name ? user.name.split(" ")[0] : "";
  const bestSaving = Math.max(0, ...plans.filter(p => !p.passDays).map(annualSavingPct));
  const choosing = reason === "choose";
  const starterEnded = reason === "starter_ended";

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !purchase) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, purchase]);

  return (
    <div className={onClose ? "fixed inset-0 z-[70] overflow-y-auto" : "size-full overflow-y-auto"}
      role={onClose ? "dialog" : undefined} aria-modal={onClose ? true : undefined} aria-label={onClose ? "Choose a plan" : undefined}
      style={{ background: onClose ? "rgba(7,10,18,0.97)" : "#070A12", fontFamily: "var(--font-body)" }}>
      {onClose && (
        <button onClick={onClose} aria-label="Close and keep looking around" title="Close"
          className="fixed flex items-center justify-center rounded-full"
          style={{ top: 16, right: 16, width: 40, height: 40, zIndex: 1, color: TEXT, background: "#0F1624", border: "1px solid rgba(255,255,255,0.12)" }}>
          <X size={18}/>
        </button>
      )}
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "56px 16px" }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div className="flex items-center justify-center gap-2" style={{ color: choosing ? ACCENT : NEG, fontSize: 14, fontFamily: "var(--font-mono)", letterSpacing: "0.1em", marginBottom: 12 }}>
            {choosing ? <><Shield size={14}/> CHOOSE YOUR PLAN</> : starterEnded ? <><Clock size={14}/> STARTER ENDED</> : <><RotateCcw size={14}/> PLAN ENDED</>}
          </div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 34, color: TEXT, marginBottom: 10 }}>
            {choosing ? `${firstName ? `Welcome, ${firstName}. ` : ""}Choose a plan to open your vault` : starterEnded ? "Your 14-day Starter has ended" : "Reactivate your vault"}
          </h1>
          <p style={{ color: MUTED, fontSize: 17, lineHeight: 1.6, maxWidth: 620, margin: "0 auto" }}>
            {choosing
              ? "Every plan includes the full vault. Pay by card; you can change or cancel any time in Usage & Billing."
              : `${firstName ? `${firstName}, everything` : "Everything"} you stored is safe. Choose a plan to keep using your vault.`}
            {choosing && plans.some(p => p.passDays) && " Not sure yet? Try Starter for 14 days, paid once, no renewal."}
          </p>
        </div>

        <div className="flex justify-center" style={{ marginBottom: 24 }}>
          <div className="inline-flex" role="group" aria-label="Billing period"
            style={{ padding: 4, borderRadius: 99, background: "#0F1624", border: "1px solid rgba(255,255,255,0.08)" }}>
            {(["month", "year"] as const).map(iv => (
              <button key={iv} onClick={() => setBillingInterval(iv)} aria-pressed={interval === iv}
                style={{ padding: "8px 18px", borderRadius: 99, border: "none", cursor: "pointer", fontSize: 15, fontWeight: 600,
                  background: interval === iv ? ACCENT : "transparent", color: interval === iv ? "#fff" : MUTED }}>
                {iv === "month" ? "Monthly" : "Yearly"}
                {iv === "year" && bestSaving > 0 && <span style={{ marginLeft: 6, color: interval === iv ? "#fff" : POS, fontSize: 13 }}>save {bestSaving}%</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {plans.map(plan => {
            const pass = plan.passDays;
            const price = pass ? plan.priceMonthly : interval === "year" ? plan.priceAnnual : plan.priceMonthly;
            return (
              <div key={plan.id} className="flex flex-col" style={{ padding: 22, borderRadius: 16, border: "1px solid rgba(255,255,255,0.08)", background: "#0F1624" }}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 21.5, color: TEXT, marginBottom: 6 }}>{plan.name}</div>
                <div className="flex items-baseline gap-1" style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: 27.5, color: TEXT, fontWeight: 700 }}>{formatPrice(price)}</span>
                  <span style={{ color: MUTED, fontSize: 15 }}>/{pass ? `${pass} days` : interval === "year" ? "yr" : "mo"}</span>
                </div>
                <div style={{ color: pass ? "#E8B48C" : MUTED, fontSize: 14, marginBottom: 10, minHeight: 20 }}>
                  {pass ? "One time, no renewal" : interval === "year" ? `${formatPrice(+(plan.priceAnnual / 12).toFixed(2))}/mo billed yearly` : ""}
                </div>
                <div style={{ color: TEXT, fontSize: 15.5, fontWeight: 600, marginBottom: 10 }}>{formatStorage(plan.storageGb)} storage</div>
                {/* Every card lists what the plan includes (owner, 11-21). */}
                <ul style={{ listStyle: "none", padding: 0, margin: "0 0 18px", flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                  {(PLAN_FEATURES[plan.id] ?? []).map(f => (
                    <li key={f} className="flex items-start gap-2" style={{ color: MUTED, fontSize: 14, lineHeight: 1.35 }}>
                      <Check size={14} color={POS} style={{ flexShrink: 0, marginTop: 2 }}/> {f}
                    </li>
                  ))}
                </ul>
                <button onClick={() => setPurchase({ kind: "plan", planId: plan.id, planName: plan.name, interval, passDays: pass })}
                  style={{ width: "100%", padding: 11, borderRadius: 16, fontSize: 16, fontWeight: 600, border: "none", cursor: "pointer", color: "#fff", background: `linear-gradient(180deg,#7E6BD8,${ACCENT})` }}>
                  {pass ? `Start ${pass}-day ${plan.name}` : `Choose ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-6 flex-wrap" style={{ marginTop: 28 }}>
          {onClose && (
            <button onClick={onClose} className="inline-flex items-center gap-2" style={{ color: TEXT, fontSize: 15 }}>
              <X size={14}/> Keep looking around
            </button>
          )}
          {onOpenShared && (
            <button onClick={onOpenShared} className="inline-flex items-center gap-2" style={{ color: TEXT, fontSize: 15 }}>
              <Users size={14}/> Open what's shared with me
            </button>
          )}
          <button onClick={onSignOut} className="inline-flex items-center gap-2" style={{ color: MUTED, fontSize: 15 }}>
            <LogOut size={14}/> Sign out
          </button>
        </div>
      </div>
      {purchase && <CheckoutConsentModal purchase={purchase} page="dashboard" onClose={() => setPurchase(null)}/>}
    </div>
  );
}
