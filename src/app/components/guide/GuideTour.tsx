import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOUR_EVENT, setTourSeen } from "./guideStore";

/* ── First-login spotlight tour ──
   Dims the screen and lights up one part of the app at a time with a short
   note. Targets are found by their data-tour attribute; a step whose target is
   not on screen (a page switched off by an admin, the sidebar closed on a
   phone) is shown as a centred card instead, so the tour never breaks.
   Started by the TOUR_EVENT window event (see guideStore). */

interface TourStep { target: string | null; title: string; body: string; next?: string }

const STEPS: TourStep[] = [
  { target: null, title: "Welcome to Final Pass Down", body: "This one-minute tour shows where everything lives. You can replay it anytime from the ? button at the top.", next: "Start tour" },
  { target: "getting-started", title: "Your Getting started guide", body: "Follow these steps in order. Each one ticks off by itself when it's done, and you can hide the guide whenever you like." },
  { target: "nav-fpd-ai", title: "Ask Carlos", body: "Your assistant. Ask how anything works, or where to store something." },
  { target: "nav-contacts-legacy", title: "Legacy Contacts", body: "The people who get access to your vault when the time comes. Add at least one." },
  { target: "nav-file-cabinet", title: "Digital File Cabinet", body: "Upload important documents like IDs, deeds and insurance papers through your Life Records directly to the Digital File Cabinet. Everything is stored and encrypted." },
  { target: "nav-wills-trusts", title: "Wills and Living Trusts", body: "Add your files in Life Records, with where the original is kept, so your family can find it automatically in the Digital File Cabinet." },
  { target: "nav-password-manager", title: "Password Manager", body: "Save the logins your family will need to close or keep your online accounts." },
  { target: "help", title: "Help is always here", body: "Tap ? to replay this tour anytime.", next: "Finish" },
];

/** Steps whose target is rendered. Leaves out a page an admin switched off;
    off-screen targets stay, shown as a centred card. */
const availableSteps = () => STEPS.filter(s => !s.target || document.querySelector(`[data-tour="${s.target}"]`));

const CSS = `
.fpd-tour{position:fixed;inset:0;z-index:90;}
.fpd-tour-scrim{position:absolute;inset:0;background:rgba(3,5,10,0.72);}
.fpd-tour-spot{position:absolute;border-radius:12px;box-shadow:0 0 0 9999px rgba(3,5,10,0.72),0 0 0 2px #9AA7FF,0 0 24px rgba(91,110,225,0.6);transition:left .3s ease,top .3s ease,width .3s ease,height .3s ease;pointer-events:none;}
.fpd-tour-card{position:absolute;background:#F3F5FF;color:#0C1122;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px;box-shadow:0 20px 50px rgba(0,0,0,0.55);transition:left .3s ease,top .3s ease;font-family:var(--font-body);}
.fpd-tour-card h4{margin:0;font-family:var(--font-display);font-size:18px;font-weight:600;}
.fpd-tour-card p{margin:0;color:#4F5878;font-size:14.5px;line-height:1.5;}
.fpd-tour-step{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:#4A5BD0;font-weight:700;}
.fpd-tour-dots{display:flex;gap:5px;margin-top:2px;}
.fpd-tour-dots span{width:6px;height:6px;border-radius:3px;background:#C9CFEA;transition:width .2s;}
.fpd-tour-dots span.on{width:16px;background:#5B6EE1;}
.fpd-tour-actions{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;}
.fpd-tour-skip{background:none;border:none;color:#56607F;font-size:13.5px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:6px 0;font-family:var(--font-body);}
.fpd-tour-btn{border-radius:9px;padding:8px 14px;font-size:14px;font-weight:600;cursor:pointer;font-family:var(--font-body);border:1px solid #5B6EE1;background:#5B6EE1;color:#fff;}
.fpd-tour-btn.ghost{background:transparent;color:#0C1122;border-color:#C9CFEA;}
.fpd-tour-btn:focus-visible,.fpd-tour-skip:focus-visible{outline:2px solid #4A5BD0;outline-offset:2px;}
@media (prefers-reduced-motion:reduce){.fpd-tour-spot,.fpd-tour-card,.fpd-tour-dots span{transition:none}}
`;

/** A target counts as visible when it has a size, sits in the viewport and is
    not inside something hidden from assistive tech (the closed phone drawer). */
function findVisible(target: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  if (!el || el.closest('[aria-hidden="true"]')) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  if (r.right < 0 || r.left > window.innerWidth) return null;
  return el;
}

export function GuideTour({ uid }: { uid?: string }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [idx, setIdx] = useState(0);
  const spotRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const start = () => { setSteps(availableSteps()); setIdx(0); };
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, []);

  const finish = useCallback(() => { setTourSeen(uid); setSteps(null); }, [uid]);

  /* Leaving the welcome card looks for the targets again: the Getting started
     card waits for its data, so it is often not on screen when the tour opens. */
  const next = useCallback(() => {
    if (!steps) return;
    const list = idx === 0 ? availableSteps() : steps;
    if (idx === 0) setSteps(list);
    setIdx(Math.min(idx + 1, list.length - 1));
  }, [steps, idx]);

  const place = useCallback(() => {
    const card = cardRef.current;
    if (!steps || !card) return;
    const step = steps[idx];
    const W = window.innerWidth, H = window.innerHeight, M = 12;
    const cw = Math.min(320, W - 2 * M);
    card.style.width = `${cw}px`;
    const ch = card.offsetHeight;
    const el = step.target ? findVisible(step.target) : null;
    const spot = spotRef.current;
    let x: number, y: number;
    if (!el || !spot) {
      if (spot) spot.style.display = "none";
      x = (W - cw) / 2; y = Math.max(M, H * 0.3 - ch / 2);
    } else {
      const r = el.getBoundingClientRect(), pad = 6;
      const sx = r.left - pad, sy = r.top - pad, sw = r.width + pad * 2, sh = r.height + pad * 2;
      Object.assign(spot.style, { display: "block", left: `${sx}px`, top: `${sy}px`, width: `${sw}px`, height: `${sh}px` });
      if (sx + sw + 16 + cw <= W - M) { x = sx + sw + 16; y = sy + sh / 2 - ch / 2; }       // right of target
      else if (sy + sh + 16 + ch <= H - M) { x = sx + sw / 2 - cw / 2; y = sy + sh + 16; }  // below
      else { x = sx + sw / 2 - cw / 2; y = sy - 16 - ch; }                                   // above
    }
    card.style.left = `${Math.max(M, Math.min(x, W - cw - M))}px`;
    card.style.top = `${Math.max(M, Math.min(y, H - ch - M))}px`;
  }, [steps, idx]);

  // Bring the target into view (sidebar list or dashboard), then position.
  useLayoutEffect(() => {
    if (!steps) return;
    const t = steps[idx]?.target;
    const el = t ? findVisible(t) : null;
    el?.scrollIntoView({ block: "nearest" });
    place();
    nextRef.current?.focus();
  }, [steps, idx, place]);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") setIdx(i => Math.max(i - 1, 0));
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [steps, place, finish, next]);

  if (!steps) return null;
  const step = steps[idx];
  const counted = steps.length - 1;            // the welcome card is not numbered
  const last = idx === steps.length - 1;
  const offScreen = !!step.target && !findVisible(step.target);
  // On a phone the sidebar is closed, so say where the page is.
  const inMenu = offScreen && step.target!.startsWith("nav-");

  return (
    <div className="fpd-tour">
      <style>{CSS}</style>
      {step.target ? <div className="fpd-tour-spot" ref={spotRef} /> : <div className="fpd-tour-scrim" />}
      {/* Centred-card fallback for an off-screen target still needs the dim. */}
      {offScreen && <div className="fpd-tour-scrim" />}
      <div className="fpd-tour-card" ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="fpd-tour-title">
        <span className="fpd-tour-step">{idx === 0 ? "New here?" : `Step ${idx} of ${counted}`}</span>
        <h4 id="fpd-tour-title">{step.title}</h4>
        <p>{step.body}{inMenu && " Find it in the menu at the top left."}</p>
        {idx > 0 && (
          <div className="fpd-tour-dots" aria-hidden="true">
            {steps.slice(1).map((_, i) => <span key={i} className={i === idx - 1 ? "on" : ""} />)}
          </div>
        )}
        <div className="fpd-tour-actions">
          <button className="fpd-tour-skip" onClick={finish}>{idx === 0 ? "Not now" : "Skip tour"}</button>
          <span style={{ display: "flex", gap: 6 }}>
            {idx > 1 && <button className="fpd-tour-btn ghost" onClick={() => setIdx(i => i - 1)}>Back</button>}
            <button ref={nextRef} className="fpd-tour-btn" onClick={() => (last ? finish() : next())}>
              {step.next ?? "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
