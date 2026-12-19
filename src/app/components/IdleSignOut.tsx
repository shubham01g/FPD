/**
 * IdleSignOut — signs a person out after 15 minutes with no activity.
 *
 * Mounted once at the app root, so it covers every signed-in screen: the
 * member dashboard, shared access (/access), the concierge portal and the
 * admin portal. Public pages have no session, so it does nothing there.
 *
 *   - Activity is a click, tap, key press, scroll or mouse move, in ANY tab of
 *     the site: the time of the last one is shared through localStorage, so a
 *     member working in one tab is not signed out by another tab left behind.
 *   - A minute before the limit a dialog counts down with "Stay signed in".
 *   - Time is measured from timestamps, not a single timer, so a laptop that
 *     slept or a phone that put the app in the background is signed out the
 *     moment it wakes, and a browser closed with the session still open is
 *     signed out when it is reopened 15+ minutes later.
 *   - Things that run with no input — recording a diary entry, a video or
 *     audio clip playing — count as activity (useIdleHold / playing media).
 *   - The admin portal keeps its own limit from System → Settings → Security →
 *     Session Timeout (useIdleLimit); 15 minutes when it was never set.
 *
 * Sign-out is scope "local": this browser's session ends (and is revoked on
 * the server), the person's other devices stay signed in.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Clock } from "lucide-react";
import { supabase } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import { clearAdminAuthed, clearConciergeEmployeeId } from "../services/authSession";

export const IDLE_MINUTES = 15;
const WARN_SECONDS = 60;
const STORE_KEY = "fpd:last-activity";
/* Writing to localStorage on every mouse move is wasteful; every few seconds
   is plenty for a 15-minute limit. */
const WRITE_EVERY_MS = 5_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"] as const;

/* ── Limit override and holds, shared with the screens that need them ── */

let limitOverride: number | null = null;   // minutes; Infinity = never
let holds = 0;

/** The admin portal's configured limit, applied while it is on screen. */
export function useIdleLimit(minutes: number | null) {
  useEffect(() => {
    if (minutes === null) return;
    limitOverride = minutes;
    return () => { if (limitOverride === minutes) limitOverride = null; };
  }, [minutes]);
}

/** Counts as activity while `active` — for work that needs no input, like recording. */
export function useIdleHold(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holds += 1;
    return () => { holds -= 1; };
  }, [active]);
}

/* ── Last-activity record, tied to the signed-in user ── */

function readStored(userId: string): number {
  try {
    const rec = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as { u?: string; t?: number } | null;
    return rec && rec.u === userId && typeof rec.t === "number" ? rec.t : 0;
  } catch { return 0; }
}
function writeStored(userId: string, t: number) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ u: userId, t })); } catch { /* private mode / quota */ }
}
function clearStored() {
  try { localStorage.removeItem(STORE_KEY); } catch { /* private mode / quota */ }
}

/** A video or audio clip the person is watching or listening to. A live
    camera preview (srcObject) doesn't count: it can sit open forever. */
function mediaPlaying(): boolean {
  return Array.from(document.querySelectorAll<HTMLMediaElement>("video, audio"))
    .some(m => !m.paused && !m.ended && !m.srcObject);
}

/* ── The watcher ── */

export function IdleSignOut() {
  const { session, authUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const stayRef = useRef<HTMLButtonElement>(null);

  const userId = authUser?.id ?? null;
  const lastSignIn = Date.parse(authUser?.last_sign_in_at ?? "") || 0;

  // Read inside callbacks without re-subscribing every navigation.
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  // A sign-out of any kind ends the record, so the next sign-in starts fresh.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange(event => {
      if (event === "SIGNED_OUT") { clearStored(); setSecondsLeft(null); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signOutNow = useCallback(async (reason: "idle" | "manual", minutes: number) => {
    clearStored();
    clearAdminAuthed();
    clearConciergeEmployeeId();
    setSecondsLeft(null);
    const path = pathRef.current;
    const dest = path.startsWith("/admin") ? "/admin/login"
      : path.startsWith("/concierge") ? "/concierge/login"
      : path.startsWith("/partner") ? "/partner/login"
      : reason === "idle" ? "/login" : "/";
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* the local session is gone either way */ }
    navigate(dest, { replace: true });
    if (reason === "idle") {
      toast(`You were signed out after ${minutes} minutes without activity.`, {
        description: "Sign in again to pick up where you left off.",
        duration: 15_000,
      });
    }
  }, [navigate]);

  useEffect(() => {
    if (!session || !userId) { setSecondsLeft(null); return; }

    const stored = readStored(userId);
    // No record yet = a fresh sign-in in this browser. A stale record from a
    // tab closed long ago must stay as it is, so it is signed out below.
    let lastLocal = stored || Date.now();
    let lastWrite = 0;
    if (!stored) { writeStored(userId, lastLocal); lastWrite = lastLocal; }
    let expired = false;

    const mark = () => {
      const now = Date.now();
      lastLocal = now;
      if (now - lastWrite >= WRITE_EVERY_MS) { writeStored(userId, now); lastWrite = now; }
    };

    const tick = () => {
      if (expired) return;
      if (holds > 0 || mediaPlaying()) mark();
      const limit = limitOverride ?? IDLE_MINUTES;
      if (!Number.isFinite(limit) || limit <= 0) { setSecondsLeft(null); return; }

      const last = Math.max(lastLocal, readStored(userId), lastSignIn);
      const leftMs = limit * 60_000 - (Date.now() - last);
      if (leftMs <= 0) {
        expired = true;
        void signOutNow("idle", limit);
      } else if (leftMs <= WARN_SECONDS * 1000) {
        setSecondsLeft(Math.ceil(leftMs / 1000));
      } else {
        setSecondsLeft(null);
      }
    };

    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    ACTIVITY_EVENTS.forEach(e => window.addEventListener(e, mark, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(tick, 1000);
    tick();

    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach(e => window.removeEventListener(e, mark, { capture: true }));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session, userId, lastSignIn, signOutNow]);

  const warning = secondsLeft !== null;
  useEffect(() => { if (warning) stayRef.current?.focus(); }, [warning]);

  if (!warning) return null;

  // Clicking "Stay signed in" is itself activity (the pointerdown listener),
  // so the next tick closes the dialog in this tab and every other one.
  const stay = () => {
    if (userId) writeStored(userId, Date.now());
    setSecondsLeft(null);
  };
  const limit = limitOverride ?? IDLE_MINUTES;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        background: "rgba(6,10,18,0.72)", backdropFilter: "blur(2px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "max(16px, env(safe-area-inset-left))",
        fontFamily: "var(--font-body)",
      }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="fpd-idle-title" aria-describedby="fpd-idle-body"
        style={{
          width: "min(420px, 100%)", borderRadius: 18, overflow: "hidden",
          background: "#141B2D", border: "1px solid rgba(255,255,255,0.09)",
          boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
        }}>
        <div style={{ display: "flex", gap: 13, padding: "22px 22px 6px" }}>
          <div style={{
            flexShrink: 0, width: 38, height: 38, borderRadius: "50%",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "rgba(217,165,94,0.14)",
          }}>
            <Clock size={18} color="#D9A55E"/>
          </div>
          <div style={{ minWidth: 0 }}>
            <div id="fpd-idle-title" style={{ color: "#EFF2F9", fontSize: 17.5, fontWeight: 600 }}>
              Are you still there?
            </div>
            <div id="fpd-idle-body" aria-live="polite" style={{ color: "#A3ADC9", fontSize: 15, lineHeight: 1.55, marginTop: 6 }}>
              For your security you'll be signed out in{" "}
              <strong style={{ color: "#EFF2F9", fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                {secondsLeft} second{secondsLeft === 1 ? "" : "s"}
              </strong>{" "}
              after {limit} minutes without activity.
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 9, justifyContent: "flex-end", flexWrap: "wrap", padding: "18px 22px 22px" }}>
          <button
            onClick={() => void signOutNow("manual", limit)}
            style={{
              minHeight: 44, padding: "0 18px", borderRadius: 12, cursor: "pointer",
              background: "transparent", color: "#BCC5DA",
              border: "1px solid rgba(255,255,255,0.14)", fontSize: 15, fontWeight: 600,
            }}>
            Sign out
          </button>
          <button
            ref={stayRef}
            onClick={stay}
            style={{
              minHeight: 44, padding: "0 18px", borderRadius: 12, cursor: "pointer",
              border: "none", background: "#5B6EE1", color: "#fff", fontSize: 15, fontWeight: 600,
            }}>
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  );
}
