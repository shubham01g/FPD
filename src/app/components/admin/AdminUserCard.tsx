/* The member's card in Admin → Users → Billing, and "Update card" (client
   12-30, item 4). The Figma screen had card number fields in the panel; here
   the number is typed on Stripe's own page in a new tab, so it never passes
   through Final Pass Down. This panel then waits for the card to be saved. */
import React, { useEffect, useRef, useState } from "react";
import { Copy, CreditCard, ExternalLink, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { copyWithToast } from "../../utils/clipboard";

export interface CardOnFile { brand: string; last4: string | null; expiry: string | null; holder: string | null; zip: string | null }

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const POLL_MS = 3000;
const SLOW_AFTER_MS = 5 * 60_000; // then only every fifth time
const SMALL: React.CSSProperties = { fontSize: 11, color: "rgba(255,255,255,0.65)", ...MONO, letterSpacing: "0.06em" };
const BTN: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 7, padding: "10px 16px", borderRadius: 12, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer" };
const PRIMARY: React.CSSProperties = { ...BTN, background: "linear-gradient(135deg,#7E6BD8,#5B6EE1)", color: "#fff" };
const NEUTRAL: React.CSSProperties = { ...BTN, background: "rgba(255,255,255,0.07)", color: "#C9D3E6" };

export function AdminUserCard({ userId, card, cardError, accountName, deceased, onSaved }: {
  userId: string; card: CardOnFile | null; cardError: string | null; accountName: string | null; deceased: boolean; onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [starting, setStarting] = useState(false);
  const [pending, setPending] = useState<{ url: string; sessionId: string } | null>(null);
  const [problem, setProblem] = useState("");
  const saved = useRef(onSaved);
  saved.current = onSaved;

  useEffect(() => {
    if (!pending) return;
    let stop = false, busy = false, n = 0, failed = 0;
    const since = Date.now();
    setProblem("");
    const check = async () => {
      if (busy || (Date.now() - since > SLOW_AFTER_MS && ++n % 5)) return;
      busy = true;
      try {
        const r = await adminApi.get<{ saved: boolean; card: CardOnFile | null }>(`/user-billing/${userId}/card/${pending.sessionId}`);
        failed = 0;
        if (stop) return;
        setProblem("");
        if (!r.saved) return;
        toast.success(`New card saved${r.card?.last4 ? ` (ending ${r.card.last4})` : ""}`);
        setPending(null); setOpen(false); setReason("");
        saved.current();
      } catch (err) {
        // One miss can be the connection; the next check tries again.
        if (++failed >= 3 && !stop) setProblem(err instanceof Error ? err.message : "Request failed");
      } finally { busy = false; }
    };
    const t = setInterval(() => void check(), POLL_MS);
    return () => { stop = true; clearInterval(t); };
  }, [pending, userId]);

  async function start(openTab: boolean) {
    setStarting(true);
    // Opened inside the click, before any waiting, or browsers block it.
    const tab = openTab ? window.open("", "_blank") : null;
    try {
      const r = await adminApi.post<{ url: string; sessionId: string }>(`/user-billing/${userId}/card`, { reason: reason.trim() });
      setPending(r);
      if (tab) { tab.opener = null; tab.location.href = r.url; }
      if (!openTab) void copyWithToast(r.url, "Card link copied. It works for 24 hours.");
    } catch (err) {
      tab?.close();
      toast.error(err instanceof Error ? err.message : "Could not open the card page");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div style={{ background: "#101728", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 18, padding: 18 }}>
      <div className="flex items-center justify-between flex-wrap gap-2" style={{ marginBottom: 12 }}>
        <div style={{ color: "#8A9AB8", fontSize: 12.5, ...MONO, letterSpacing: "0.06em" }}>PAYMENT METHOD</div>
        {!open && !deceased && (
          <button style={NEUTRAL} onClick={() => setOpen(true)}><CreditCard size={14}/> {card ? "Update card" : "Add new card"}</button>
        )}
      </div>

      <div className="flex flex-wrap gap-5 items-start">
        {card ? (
          <div style={{ width: "100%", maxWidth: 340, borderRadius: 16, padding: 18, color: "#fff", background: "linear-gradient(135deg,#2E3192,#5B6EE1)" }}>
            <div className="flex items-center justify-between">
              <div style={{ width: 36, height: 26, borderRadius: 6, background: "linear-gradient(135deg,#E8C77A,#C99B45)" }}/>
              <strong style={{ fontSize: 14, ...MONO }}>{card.brand.toUpperCase()}</strong>
            </div>
            <div style={{ fontSize: 18, ...MONO, letterSpacing: "0.12em", margin: "20px 0 16px" }}>•••• •••• •••• {card.last4 ?? "••••"}</div>
            <div className="flex flex-wrap gap-x-6 gap-y-2" style={{ fontSize: 13.5 }}>
              <div><div style={SMALL}>CARD HOLDER</div>{card.holder ?? accountName ?? "—"}</div>
              <div><div style={SMALL}>EXPIRES</div>{card.expiry ?? "—"}</div>
              <div><div style={SMALL}>ZIP</div>{card.zip ?? "—"}</div>
            </div>
          </div>
        ) : (
          <div style={{ color: cardError ? "#FC8181" : "#A3ADC9", fontSize: 14.5, lineHeight: 1.6 }}>
            {cardError ? <>The card couldn't be read from Stripe: {cardError}</> : "No card on this account."}
          </div>
        )}

        {open && (
          <div style={{ flex: 1, minWidth: 260 }}>
            {!pending ? (
              <>
                <label style={{ display: "block", fontSize: 14, color: "#C9D3E6", marginBottom: 6 }} htmlFor="fpd-card-reason">Why is the card changing? (saved in the audit log)</label>
                <input id="fpd-card-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="E.g. Member called, old card expired"
                  style={{ width: "100%", background: "#141B2E", border: "1px solid rgba(91,167,214,0.3)", color: "#fff", fontSize: 14.5, outline: "none", borderRadius: 10, padding: "10px 12px" }}/>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button style={{ ...PRIMARY, opacity: !reason.trim() || starting ? 0.5 : 1 }} disabled={!reason.trim() || starting} onClick={() => void start(true)}>
                    {starting ? <Loader2 size={14} className="animate-spin"/> : <ExternalLink size={14}/>} Enter the card now
                  </button>
                  <button style={{ ...NEUTRAL, opacity: !reason.trim() || starting ? 0.5 : 1 }} disabled={!reason.trim() || starting} onClick={() => void start(false)}>
                    <Copy size={14}/> Copy a link for the member
                  </button>
                  <button style={{ ...BTN, background: "none", color: "#8A9AB8" }} onClick={() => { setOpen(false); setReason(""); }}>Cancel</button>
                </div>
              </>
            ) : (
              <div role="status">
                <div className="flex items-center gap-2" style={{ color: "#EFF2F9", fontSize: 15, fontWeight: 600 }}><Loader2 size={15} className="animate-spin"/> Waiting for the card to be saved</div>
                <div style={{ color: "#A3ADC9", fontSize: 14, lineHeight: 1.6, margin: "6px 0 12px" }}>This updates on its own. The link works for 24 hours, and the card is saved even if you close this window.</div>
                {problem && <div role="alert" style={{ color: "#FC8181", fontSize: 14, lineHeight: 1.6, marginBottom: 12 }}>The card can't be confirmed right now: {problem}. Still trying.</div>}
                <div className="flex flex-wrap gap-2">
                  <a href={pending.url} target="_blank" rel="noopener noreferrer" style={NEUTRAL}><ExternalLink size={14}/> Open the card page</a>
                  <button style={NEUTRAL} onClick={() => void copyWithToast(pending.url, "Card link copied. It works for 24 hours.")}><Copy size={14}/> Copy link</button>
                  <button style={{ ...BTN, background: "none", color: "#8A9AB8" }} onClick={() => { setPending(null); setOpen(false); setReason(""); }}>Close</button>
                </div>
              </div>
            )}
            <div className="flex items-start gap-2" style={{ color: "#8A9AB8", fontSize: 13, lineHeight: 1.55, marginTop: 12 }}>
              <Lock size={13} style={{ flexShrink: 0, marginTop: 3 }}/>
              <span>The card is typed on Stripe's secure page. Final Pass Down only sees the last 4 digits and expiry. Nothing is charged now, and the member gets a notice in the app.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
