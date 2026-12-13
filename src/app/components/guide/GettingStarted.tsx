import React, { useState } from "react";
import { Check, ListChecks, LockKeyhole, X } from "lucide-react";
import { isGuideClosed, isGuideHidden, setGuideClosed, setGuideHidden } from "./guideStore";

/* ── Getting started guide (dashboard) ──
   A numbered list of the setup steps in the order we want a new user to do
   them. Finished steps are ticked and struck through, the first unfinished one
   is highlighted with a filled button, the rest wait with outline buttons.
   "Hide guide" folds it into a slim progress bar; once every step is done it
   shows a short "sealed" card, and closing that removes the guide for good. */

export interface SetupStep {
  id: string;
  label: string;
  /** Why the step matters, shown while it is still to do. */
  why: string;
  /** Shown once the step is done. */
  okText: string;
  cta: string;
  page: string;
  /** Tab to open on that page, when it isn't the first one. */
  tab?: string;
  done: boolean;
}

interface Props {
  steps: SetupStep[];
  uid?: string;
  /** Account created after the guide went live (see guideStore.isNewAccount). */
  isNew: boolean;
  /** Same test as the dashboard's readiness line, which waits for the legacy
      contact to be verified, so the two never disagree on one screen. */
  sealed: boolean;
  onNavigate: (page: string, tab?: string) => void;
}

const CSS = `
.fpd-gs{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;padding:24px;display:flex;flex-direction:column;gap:12px;}
.fpd-gs-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding-bottom:4px;}
.fpd-gs-title{font-family:var(--font-display);font-size:18px;font-weight:600;color:#EFF2F9;display:flex;align-items:center;gap:9px;margin:0;}
.fpd-gs-title svg{color:#9AA7FF;flex-shrink:0;}
.fpd-gs-sub{font-size:14px;color:#929CBC;margin-top:4px;line-height:1.5;}
.fpd-gs-bar{width:240px;max-width:100%;height:5px;border-radius:99px;background:rgba(255,255,255,0.07);overflow:hidden;margin-top:12px;}
.fpd-gs-bar span{display:block;height:100%;border-radius:99px;background:#5FBE91;transition:width .5s ease;}
.fpd-gs-hide{display:inline-flex;align-items:center;gap:6px;background:none;border:none;color:#EFF2F9;font-size:14px;font-weight:600;cursor:pointer;padding:6px 8px;margin:-6px -8px 0 0;border-radius:8px;white-space:nowrap;font-family:var(--font-body);}
.fpd-gs-hide:hover{background:rgba(255,255,255,0.05);}
.fpd-gs-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px;}
.fpd-gs-row{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:14px;align-items:center;padding:14px 16px;border-radius:14px;border:1px solid rgba(255,255,255,0.06);background:rgba(255,255,255,0.018);transition:background .25s,border-color .25s;}
.fpd-gs-row.cur{border-color:rgba(122,140,255,0.6);background:rgba(91,110,225,0.12);}
.fpd-gs-num{width:28px;height:28px;border-radius:50%;border:1.5px solid rgba(146,156,188,0.45);display:flex;align-items:center;justify-content:center;font-size:12.5px;color:#929CBC;font-variant-numeric:tabular-nums;}
.fpd-gs-row.cur .fpd-gs-num{border-color:#9AA7FF;color:#9AA7FF;}
.fpd-gs-row.done .fpd-gs-num{background:#5FBE91;border-color:#5FBE91;color:#06170F;}
.fpd-gs-t{font-size:15px;font-weight:600;color:#EFF2F9;}
.fpd-gs-row.done .fpd-gs-t{text-decoration:line-through;color:#929CBC;font-weight:500;}
.fpd-gs-d{font-size:13.5px;color:#929CBC;margin-top:2px;line-height:1.45;}
.fpd-gs-btn{padding:8px 15px;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;font-family:var(--font-body);border:1px solid rgba(255,255,255,0.16);background:transparent;color:#EFF2F9;transition:background .15s,transform .15s;}
.fpd-gs-btn:hover{background:rgba(255,255,255,0.05);transform:translateY(-1px);}
.fpd-gs-btn.primary{background:#5B6EE1;border-color:#5B6EE1;color:#fff;box-shadow:0 6px 18px -6px rgba(91,110,225,0.8);}
.fpd-gs-btn.primary:hover{background:#6A7CEA;}
.fpd-gs-btn:focus-visible,.fpd-gs-hide:focus-visible{outline:2px solid #9AA7FF;outline-offset:2px;}
.fpd-gs-mini{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:18px;padding:14px 20px;}
.fpd-gs-mini .fpd-gs-title{font-size:16px;}
.fpd-gs-mini .fpd-gs-bar{margin-top:8px;width:180px;}
.fpd-gs-sealed{display:flex;align-items:center;gap:20px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(95,190,145,0.12),rgba(91,110,225,0.08));border:1px solid rgba(95,190,145,0.35);border-radius:22px;padding:22px 24px;}
.fpd-gs-lock{width:64px;height:64px;border-radius:50%;border:3px solid #5FBE91;display:flex;align-items:center;justify-content:center;color:#5FBE91;flex-shrink:0;animation:fpdGsSeal 1.2s cubic-bezier(.3,.7,.3,1) both;box-shadow:0 0 30px rgba(95,190,145,0.3);}
@keyframes fpdGsSeal{from{transform:rotate(-270deg) scale(.6);opacity:0}to{transform:none;opacity:1}}
@media (max-width:600px){
  .fpd-gs{padding:18px 16px;}
  .fpd-gs-row{grid-template-columns:28px minmax(0,1fr);padding:13px 14px;}
  .fpd-gs-row .fpd-gs-btn{grid-column:2;justify-self:start;}
}
@media (prefers-reduced-motion:reduce){.fpd-gs-lock{animation:none}.fpd-gs-bar span,.fpd-gs-row,.fpd-gs-btn{transition:none}}
`;

export function GettingStarted({ steps, uid, isNew, sealed, onNavigate }: Props) {
  const [hidden, setHidden] = useState(() => isGuideHidden(uid));
  const [closed, setClosed] = useState(() => isGuideClosed(uid));

  const doneCount = steps.filter(s => s.done).length;
  const total = steps.length;
  const current = steps.find(s => !s.done);
  const pct = total ? (doneCount / total) * 100 : 0;

  if (closed) return null;

  const hide = (h: boolean) => { setHidden(h); setGuideHidden(uid, h); };

  if (!current) {
    // Older accounts that already finished everything never see the guide;
    // the "sealed" moment is for people who completed it through the guide.
    if (!isNew) return null;
    const close = <button className="fpd-gs-btn" onClick={() => { setClosed(true); setGuideClosed(uid); }}>Close guide</button>;
    if (!sealed) {
      return (
        <section className="fpd-gs-mini" data-tour="getting-started">
          <style>{CSS}</style>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h3 className="fpd-gs-title"><Check size={17} />All {total} setup steps are done</h3>
            <p className="fpd-gs-sub">One thing left: your legacy contact still has to be verified. You can follow their progress under Legacy Contacts.</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="fpd-gs-btn primary" onClick={() => onNavigate("contacts-legacy")}>View contact</button>
            {close}
          </div>
        </section>
      );
    }
    return (
      <section className="fpd-gs-sealed" data-tour="getting-started">
        <style>{CSS}</style>
        <div className="fpd-gs-lock"><LockKeyhole size={28} /></div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h3 className="fpd-gs-title" style={{ fontSize: 20 }}>Your legacy is sealed</h3>
          <p className="fpd-gs-sub">All {total} setup steps are done. Your family will find everything they need. Check back once a year to keep it current.</p>
        </div>
        {close}
      </section>
    );
  }

  if (hidden) {
    return (
      <section className="fpd-gs-mini" data-tour="getting-started">
        <style>{CSS}</style>
        <div>
          <h3 className="fpd-gs-title"><ListChecks size={17} />Getting started</h3>
          <div className="fpd-gs-sub" style={{ marginTop: 2 }}>{doneCount} of {total} done · next: {current.label}</div>
          <div className="fpd-gs-bar"><span style={{ width: `${pct}%` }} /></div>
        </div>
        <button className="fpd-gs-btn" onClick={() => hide(false)}>Show guide</button>
      </section>
    );
  }

  return (
    <section className="fpd-gs" aria-label="Getting started">
      <style>{CSS}</style>
      <div className="fpd-gs-head" data-tour="getting-started">
        <div style={{ minWidth: 0 }}>
          <h3 className="fpd-gs-title"><ListChecks size={18} />Getting started</h3>
          <p className="fpd-gs-sub">{doneCount} of {total} done. Set up your vault in this order so your family has everything they need.</p>
          <div className="fpd-gs-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount}>
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button className="fpd-gs-hide" onClick={() => hide(true)}><X size={15} />Hide guide</button>
      </div>

      <ol className="fpd-gs-list">
        {steps.map((s, i) => {
          const state = s.done ? "done" : s.id === current.id ? "cur" : "todo";
          return (
            <li key={s.id} className={`fpd-gs-row ${state}`}>
              <span className="fpd-gs-num" aria-hidden="true">{s.done ? <Check size={15} strokeWidth={3} /> : i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <div className="fpd-gs-t">{i + 1}. {s.label}{s.done && <span className="sr-only"> (done)</span>}</div>
                <div className="fpd-gs-d">{s.done ? s.okText : s.why}</div>
              </div>
              {!s.done && (
                <button className={`fpd-gs-btn${state === "cur" ? " primary" : ""}`} onClick={() => onNavigate(s.page, s.tab)}>
                  {s.cta}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
