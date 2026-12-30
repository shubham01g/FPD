/* The language menu. Page headers place <LanguageSwitcher/> themselves; every
   other page (sign-in, claims, invitations…) gets the small one in the corner
   from <FloatingLanguage/>. While only English is switched on there is none. */
import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Globe } from "lucide-react";
import { toast } from "sonner";
import { currentLanguage, offeredLanguages, pickLanguage, subscribeLanguage } from "./translate";

export const useLanguage = () => useSyncExternalStore(subscribeLanguage, currentLanguage);
export const useOfferedLanguages = () => useSyncExternalStore(subscribeLanguage, offeredLanguages);

let placed = 0;
const placedListeners = new Set<() => void>();
const subscribePlaced = (fn: () => void) => { placedListeners.add(fn); return () => { placedListeners.delete(fn); }; };

function Menu({ wide }: { wide?: boolean }) {
  const lang = useLanguage();
  const languages = useOfferedLanguages();
  const [busy, setBusy] = useState(false);
  const pick = async (code: string) => {
    setBusy(true);
    const ok = await pickLanguage(code);
    setBusy(false);
    if (!ok) toast.error("Couldn't load that language. Please check your connection and try again.");
  };
  if (languages.length < 2) return null;
  const name = languages.find((l) => l.code === lang)?.name ?? "English";
  return (
    <label className="relative inline-flex items-center gap-1.5 rounded-lg flex-shrink-0" title="Language" translate="no"
      style={{ height: 36, padding: "0 10px", background: "rgba(91,110,225,0.12)", border: "1px solid rgba(91,110,225,0.3)", color: "#C9D2F7", fontSize: 14, fontWeight: 600, cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
      <Globe size={15} aria-hidden/>
      <span>{wide ? name : lang.toUpperCase()}</span>
      {/* 16px stops iPhones zooming in when the menu opens. */}
      <select aria-label="Language" value={lang} disabled={busy} onChange={(e) => void pick(e.target.value)}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 16, color: "#0B0F1A", background: "#fff" }}>
        {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select>
    </label>
  );
}

export function LanguageSwitcher({ wide }: { wide?: boolean }) {
  useEffect(() => {
    placed++; placedListeners.forEach((f) => f());
    return () => { placed--; placedListeners.forEach((f) => f()); };
  }, []);
  return <Menu wide={wide}/>;
}

export function FloatingLanguage() {
  const covered = useSyncExternalStore(subscribePlaced, () => placed > 0);
  const languages = useOfferedLanguages();
  if (covered || languages.length < 2) return null;
  return (
    <div style={{ position: "fixed", left: "calc(12px + env(safe-area-inset-left))", bottom: "calc(12px + env(safe-area-inset-bottom))", zIndex: 40, borderRadius: 8, background: "#0B1020" }}>
      <Menu wide/>
    </div>
  );
}

/** Shown in other languages above text that is kept in English on purpose. */
export function LegalLanguageNote({ style }: { style?: React.CSSProperties }) {
  const lang = useLanguage();
  if (lang === "en") return null;
  return (
    <p role="note" style={{ fontSize: 13.5, lineHeight: 1.6, color: "#D9A55E", margin: "0 0 10px", ...style }}>
      This text is in English because it is the version that applies legally. If you need help to understand it, email us before you agree.
    </p>
  );
}
