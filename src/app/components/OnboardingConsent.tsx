import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LegalLanguageNote } from "../i18n/LanguageSwitcher";
import { AlertCircle, ArrowDown, Check, CheckCircle2, ExternalLink, Loader2, Lock, LogOut, ShieldCheck } from "lucide-react";
import { FpdLogo } from "./FpdLogo";
import {
  acceptLegalConsent,
  getLegalConsentStatus,
  LegalConsentError,
  type LegalDisclosure,
} from "../services/legalConsentApi";

/* The mandatory onboarding clickwrap (FPD legal spec, October 28, 2026).

   Shown in place of the member portal until the current wording is accepted
   (App.tsx → UserRoute, before the plan wall). Rules from the spec:
   - the five disclosures sit in a scroll box;
   - the five checkboxes stay locked until that box is scrolled to the end;
   - each box is ticked on its own (no "agree to all");
   - the button stays disabled until all five are ticked.
   The server re-checks all five and stores the exact wording it sent. */

/* ── state hook ─────────────────────────────────────────────────── */

export type LegalGate =
  | { kind: "loading" }
  | { kind: "needed"; disclosure: LegalDisclosure }
  | { kind: "ok" }
  | { kind: "error"; message: string };

/* Accepted this session, so leaving the portal (e.g. to /access) and coming
   back doesn't refetch or flash the gate. Keyed by user. */
const acceptedThisSession = new Set<string>();

export function useLegalConsent(userId: string | null | undefined): { gate: LegalGate; retry: () => void; accepted: () => void } {
  const [gate, setGate] = useState<LegalGate>(() =>
    userId && acceptedThisSession.has(userId) ? { kind: "ok" } : { kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    if (acceptedThisSession.has(userId)) { setGate({ kind: "ok" }); return; }
    let cancelled = false;
    setGate({ kind: "loading" });
    getLegalConsentStatus()
      .then(s => {
        if (cancelled) return;
        if (s.consented) { acceptedThisSession.add(userId); setGate({ kind: "ok" }); }
        else setGate({ kind: "needed", disclosure: s.disclosure });
      })
      .catch(err => {
        if (!cancelled) setGate({ kind: "error", message: err instanceof Error ? err.message : "The agreement couldn't be loaded." });
      });
    return () => { cancelled = true; };
  }, [userId, attempt]);

  const retry = useCallback(() => setAttempt(a => a + 1), []);
  const accepted = useCallback(() => {
    if (userId) acceptedThisSession.add(userId);
    setGate({ kind: "ok" });
  }, [userId]);
  return { gate, retry, accepted };
}

/* ── styles ─────────────────────────────────────────────────────── */

const TEXT = "#EFF2F9", SOFT = "#C2CADD", MUTED = "#8E99B6", ACCENT = "#7F8FF0", POS = "#6FCF9B";

const CSS = `
.fpd-consent{min-height:100%;display:flex;justify-content:center;padding:32px 16px 40px;background:radial-gradient(1200px 600px at 50% -10%,rgba(91,110,225,0.16),transparent 60%),#070A12;font-family:var(--font-body);color:${SOFT};}
.fpd-consent .card{width:100%;max-width:760px;background:linear-gradient(180deg,#0F1626,#0B111E);border:1px solid rgba(127,143,240,0.16);border-radius:24px;box-shadow:0 40px 100px -40px rgba(0,0,0,0.8);padding:30px 32px 26px;}
.fpd-consent .head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;}
.fpd-consent .pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#9FB0FF;padding:6px 11px;border-radius:999px;background:rgba(127,143,240,0.1);border:1px solid rgba(127,143,240,0.2);}
.fpd-consent h1{font-family:var(--font-display);color:${TEXT};font-size:clamp(1.6rem,3.6vw,2.15rem);line-height:1.2;margin:0 0 8px;font-weight:700;}
.fpd-consent .intro{font-size:16px;line-height:1.65;color:${MUTED};margin:0 0 18px;}
.fpd-consent .reader{position:relative;border-radius:16px;border:1px solid rgba(127,143,240,0.18);background:#0A0F1B;overflow:hidden;}
.fpd-consent .bar{position:absolute;top:0;left:0;height:3px;background:linear-gradient(90deg,#7E6BD8,#5B6EE1,${POS});transition:width .12s linear;z-index:2;}
.fpd-consent .scroll{max-height:clamp(260px,44vh,460px);overflow-y:auto;padding:22px 22px 8px;outline:none;scrollbar-width:thin;scrollbar-color:rgba(127,143,240,0.4) transparent;}
.fpd-consent .scroll:focus-visible{box-shadow:inset 0 0 0 2px ${ACCENT};}
.fpd-consent .pillar{display:flex;gap:14px;margin-bottom:22px;}
.fpd-consent .num{flex-shrink:0;width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;color:#C9D1FF;background:rgba(127,143,240,0.12);border:1px solid rgba(127,143,240,0.25);}
.fpd-consent .pillar h2{font-family:var(--font-display);font-size:16.5px;line-height:1.35;color:${TEXT};margin:4px 0 8px;font-weight:600;}
.fpd-consent .pillar p{font-size:15px;line-height:1.75;margin:0;color:${SOFT};}
.fpd-consent .end{display:flex;align-items:center;gap:10px;margin:4px 0 18px;padding:12px 14px;border-radius:12px;background:rgba(111,207,155,0.07);border:1px solid rgba(111,207,155,0.2);color:#BFE8D2;font-size:14.5px;}
.fpd-consent .docs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px;}
.fpd-consent .docs a{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;color:#C9D1F5;text-decoration:none;padding:7px 11px;border-radius:9px;background:rgba(127,143,240,0.08);border:1px solid rgba(127,143,240,0.18);}
.fpd-consent .docs a:hover{border-color:rgba(127,143,240,0.4);color:#fff;}
.fpd-consent .fade{pointer-events:none;position:absolute;left:0;right:0;bottom:0;height:56px;background:linear-gradient(transparent,#0A0F1B);transition:opacity .2s;}
.fpd-consent .status{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:12px 2px 16px;font-size:14px;}
.fpd-consent .status .msg{display:flex;align-items:center;gap:8px;}
.fpd-consent .jump{display:inline-flex;align-items:center;gap:6px;background:none;border:none;color:${ACCENT};font-size:14px;font-weight:600;cursor:pointer;padding:0;}
.fpd-consent .boxes{display:flex;flex-direction:column;gap:10px;}
.fpd-consent .box{display:flex;gap:14px;align-items:flex-start;padding:14px 16px;border-radius:14px;border:1px solid rgba(127,143,240,0.16);background:rgba(127,143,240,0.04);cursor:pointer;transition:border-color .15s,background .15s,opacity .2s;}
.fpd-consent .box:hover{border-color:rgba(127,143,240,0.35);}
.fpd-consent .box.on{border-color:rgba(111,207,155,0.45);background:rgba(111,207,155,0.06);}
.fpd-consent .box.locked{opacity:.45;cursor:not-allowed;}
.fpd-consent .box.locked:hover{border-color:rgba(127,143,240,0.16);}
.fpd-consent .box input{position:absolute;opacity:0;width:1px;height:1px;}
.fpd-consent .tick{flex-shrink:0;width:22px;height:22px;margin-top:2px;border-radius:6px;border:2px solid rgba(127,143,240,0.55);display:flex;align-items:center;justify-content:center;color:#06120C;transition:background .15s,border-color .15s;}
.fpd-consent .box.on .tick{background:${POS};border-color:${POS};}
.fpd-consent .box input:focus-visible + .tick{box-shadow:0 0 0 3px rgba(127,143,240,0.5);}
.fpd-consent .box b{display:block;color:${TEXT};font-size:15.5px;line-height:1.4;margin-bottom:4px;font-weight:600;}
.fpd-consent .box .txt{display:block;font-size:14.5px;line-height:1.6;color:${SOFT};}
.fpd-consent .count{font-size:13.5px;color:${MUTED};margin:12px 2px 0;text-align:right;}
.fpd-consent .go{width:100%;margin-top:14px;padding:15px;border:none;border-radius:14px;font-size:17px;font-weight:700;color:#fff;font-family:var(--font-body);cursor:pointer;display:flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(135deg,#5B6EE1,#4FA3B8);box-shadow:0 14px 34px -14px rgba(91,110,225,0.9);transition:filter .15s,opacity .15s;}
.fpd-consent .go:hover:not(:disabled){filter:brightness(1.08);}
.fpd-consent .go:disabled{opacity:.4;cursor:not-allowed;box-shadow:none;}
.fpd-consent .err{display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(252,129,129,0.08);border:1px solid rgba(252,129,129,0.25);color:#F7A6A6;font-size:14.5px;}
.fpd-consent .foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:18px;padding-top:16px;border-top:1px solid rgba(127,143,240,0.1);font-size:13.5px;color:${MUTED};}
.fpd-consent .foot button{display:inline-flex;align-items:center;gap:6px;background:none;border:none;color:${MUTED};font-size:13.5px;cursor:pointer;padding:0;}
.fpd-consent .foot button:hover{color:${TEXT};}
.fpd-consent .center{display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;padding:30px 10px;}
@media (max-width:560px){
  .fpd-consent{padding:16px 12px 28px;}
  .fpd-consent .card{padding:22px 18px 20px;border-radius:20px;}
  .fpd-consent .scroll{padding:18px 16px 6px;}
  .fpd-consent .pillar{gap:11px;}
  .fpd-consent .status{flex-direction:column;align-items:flex-start;}
}
@media (prefers-reduced-motion:reduce){.fpd-consent *{transition:none !important;}}
`;

/* ── shell shared by every state ────────────────────────────────── */

function Shell({ email, onSignOut, children }: { email?: string | null; onSignOut: () => void; children: React.ReactNode }) {
  return (
    <div className="fpd-consent size-full overflow-y-auto">
      <style dangerouslySetInnerHTML={{ __html: CSS }}/>
      <div style={{ width: "100%", maxWidth: 760 }}>
        <div className="card">
          <div className="head">
            <FpdLogo variant="inline" height={50}/>
            <span className="pill"><ShieldCheck size={13}/> Secure setup</span>
          </div>
          {children}
          <div className="foot">
            <span>{email ? <>Signed in as <strong style={{ color: SOFT }}>{email}</strong></> : null}</span>
            <button onClick={onSignOut}><LogOut size={13}/> Sign out</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── the gate ───────────────────────────────────────────────────── */

export function OnboardingConsent({ gate, email, onAccepted, onRetry, onSignOut }: {
  gate: Exclude<LegalGate, { kind: "ok" }>;
  email?: string | null;
  onAccepted: () => void;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  if (gate.kind === "loading") {
    return (
      <Shell email={email} onSignOut={onSignOut}>
        <div className="center"><Loader2 size={26} className="animate-spin" color={ACCENT}/><span>Loading your secure setup…</span></div>
      </Shell>
    );
  }
  if (gate.kind === "error") {
    return (
      <Shell email={email} onSignOut={onSignOut}>
        <div className="center">
          <AlertCircle size={28} color="#F7A6A6"/>
          <h1 style={{ fontSize: 22 }}>We couldn't load the agreement</h1>
          <p className="intro" style={{ margin: 0 }}>{gate.message}</p>
          <button className="go" style={{ maxWidth: 260 }} onClick={onRetry}>Try again</button>
        </div>
      </Shell>
    );
  }
  return <Agreement disclosure={gate.disclosure} email={email} onAccepted={onAccepted} onSignOut={onSignOut}/>;
}

function Agreement({ disclosure, email, onAccepted, onSignOut }: {
  disclosure: LegalDisclosure;
  email?: string | null;
  onAccepted: () => void;
  onSignOut: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const room = el.scrollHeight - el.clientHeight;
    // Nothing to scroll (a tall screen): the whole text is already in view.
    const pct = room <= 4 ? 1 : Math.min(1, el.scrollTop / room);
    setProgress(pct);
    // Unlocking is one-way: scrolling back up doesn't lock the boxes again.
    if (room <= 4 || el.scrollTop + el.clientHeight >= el.scrollHeight - 4) setUnlocked(true);
  }, []);

  useLayoutEffect(() => {
    measure();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const ids = disclosure.checkboxes.map(c => c.id);
  const done = ids.filter(id => checked[id]).length;
  const all = done === ids.length;

  const toggle = (id: string) => {
    if (!unlocked || busy) return;
    setChecked(c => ({ ...c, [id]: !c[id] }));
  };

  const submit = async () => {
    if (!all || busy) return;
    setBusy(true); setError(null);
    try {
      await acceptLegalConsent(disclosure.version, ids.filter(id => checked[id]));
      onAccepted();
    } catch (err) {
      // The wording changed since this page loaded: show the new wording.
      if (err instanceof LegalConsentError && err.code === "consent_outdated") { window.location.reload(); return; }
      setError(err instanceof Error ? err.message : "We couldn't save your agreement. Please try again.");
      setBusy(false);
    }
  };

  return (
    <Shell email={email} onSignOut={onSignOut}>
      <h1 translate="no">{disclosure.title}</h1>
      <p className="intro" translate="no">{disclosure.intro}</p>
      <LegalLanguageNote/>

      <div className="reader">
        <div className="bar" style={{ width: `${Math.round(progress * 100)}%` }} aria-hidden/>
        <div ref={scrollRef} className="scroll" onScroll={measure} tabIndex={0} role="region"
          aria-label="Legal disclosures — scroll to the end to unlock the agreement boxes">
          {disclosure.pillars.map(p => (
            <div className="pillar" key={p.n} translate="no">
              <div className="num" aria-hidden>{p.n}</div>
              <div>
                <h2>Pillar {p.n}: {p.title}</h2>
                <p>{p.text}</p>
              </div>
            </div>
          ))}
          <div className="docs">
            {disclosure.links.map(l => (
              <a key={l.path} href={l.path} target="_blank" rel="noopener noreferrer">{l.label} <ExternalLink size={12}/></a>
            ))}
          </div>
          <div className="end"><CheckCircle2 size={17}/> End of disclosures. You can now review and tick each agreement below.</div>
        </div>
        <div className="fade" style={{ opacity: unlocked ? 0 : 1 }} aria-hidden/>
      </div>

      <div className="status" aria-live="polite">
        {unlocked ? (
          <span className="msg" style={{ color: POS }}><Check size={15}/> Agreements unlocked. Tick each box to continue.</span>
        ) : (<>
          <span className="msg" style={{ color: MUTED }}><Lock size={14}/> Scroll to the end to unlock the agreements ({Math.round(progress * 100)}% read)</span>
          <button className="jump" onClick={() => scrollRef.current?.scrollBy({ top: scrollRef.current.clientHeight * 0.85, behavior: "smooth" })}>
            Keep reading <ArrowDown size={14}/>
          </button>
        </>)}
      </div>

      <div className="boxes" role="group" aria-label="Required agreements">
        {disclosure.checkboxes.map((c, i) => {
          const on = !!checked[c.id];
          return (
            <label key={c.id} className={`box${on ? " on" : ""}${unlocked ? "" : " locked"}`} style={{ position: "relative" }}
              title={unlocked ? undefined : "Scroll to the end of the disclosures first"}>
              <input type="checkbox" checked={on} disabled={!unlocked || busy} onChange={() => toggle(c.id)}
                aria-describedby={`consent-${c.id}`}/>
              <span className="tick" aria-hidden>{on ? <Check size={15} strokeWidth={3}/> : unlocked ? null : <Lock size={11} color={MUTED}/>}</span>
              <div translate="no">
                <b>{i + 1}. {c.title}</b>
                <span className="txt" id={`consent-${c.id}`}>{c.text}</span>
              </div>
            </label>
          );
        })}
      </div>
      <div className="count">{done} of {ids.length} agreed</div>

      {error && <div className="err" role="alert"><AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }}/> {error}</div>}

      <button className="go" disabled={!all || busy} onClick={() => void submit()}>
        {busy ? <><Loader2 size={18} className="animate-spin"/> Saving your agreement…</> : <>{disclosure.button} <Lock size={16}/></>}
      </button>
    </Shell>
  );
}
