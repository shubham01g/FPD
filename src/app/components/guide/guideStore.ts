/* ── New-user guide: small per-user flags + the "start tour" signal ──
   Flags live in localStorage, keyed by user id, so they are per device. That is
   enough for a local first version; moving them onto the users row later only
   changes this file. Every access is wrapped: storage can be blocked (private
   windows, cleared site data) and the guide must still render. */

const key = (uid: string, name: string) => `fpd.guide.${name}.${uid}`;

function read(uid: string | undefined, name: string): boolean {
  if (!uid) return false;
  try { return localStorage.getItem(key(uid, name)) === "1"; } catch { return false; }
}
function write(uid: string | undefined, name: string, on: boolean) {
  if (!uid) return;
  try { on ? localStorage.setItem(key(uid, name), "1") : localStorage.removeItem(key(uid, name)); } catch { /* storage blocked */ }
}

/** The first-login tour has been finished or skipped. */
export const isTourSeen = (uid?: string) => read(uid, "tourSeen");
export const setTourSeen = (uid?: string) => write(uid, "tourSeen", true);

/** "Hide guide" folds the Getting started card into a slim bar. */
export const isGuideHidden = (uid?: string) => read(uid, "hidden");
export const setGuideHidden = (uid: string | undefined, hidden: boolean) => write(uid, "hidden", hidden);

/** All steps done and the "sealed" card was closed: the guide goes away. */
export const isGuideClosed = (uid?: string) => read(uid, "closed");
export const setGuideClosed = (uid?: string) => write(uid, "closed", true);

/* Who counts as a "new" user: accounts created on or after the day the guide
   went live. New users get the tour automatically and the "sealed" card when
   they finish. Older accounts get no automatic tour (they already know the
   site; ? still replays it) and only see the checklist while steps are left.
   Set this to the release day when the guide is deployed. */
export const GUIDE_RELEASE = "2026-12-13T00:00:00Z";
export const isNewAccount = (createdAt?: string) =>
  !!createdAt && new Date(createdAt).getTime() >= new Date(GUIDE_RELEASE).getTime();

/** Any component can start the tour (the ? button, the dashboard on first visit). */
export const TOUR_EVENT = "fpd:start-tour";
export const startTour = () => window.dispatchEvent(new Event(TOUR_EVENT));
