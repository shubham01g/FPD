/* Reads which languages are switched on, and keeps the chosen one on the
   member's account, so it follows them to another device and their emails are
   written in it (migration 20261231120001). Mounted once, on every page. */
import { useEffect } from "react";
import { supabase } from "../services/supabase";
import { publicApi } from "../services/publicApi";
import { useAuth } from "../context/AuthContext";
import { currentLanguage, forgetPick, languagePicked, offeredLanguages, setLanguage, setLiveLanguages, subscribeLanguage } from "./translate";

export function AccountLanguage() {
  const { authUser } = useAuth();
  const id = authUser?.id;
  useEffect(() => {
    // Unreachable: what this browser saw last time stays.
    publicApi.get<{ languages?: string[] }>("/platform").then((p) => setLiveLanguages(p.languages)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!id) return;
    let live = true;
    let saved: string | null | undefined; // undefined: not known yet
    const sync = () => {
      const now = currentLanguage();
      if (!live || saved === undefined) return;
      // The account's language wins over what this browser had, but not over a
      // choice the person just made here, for example on the sign-in page.
      // While it is switched off the page is English and the account keeps it.
      if (saved && saved !== now && !languagePicked()) {
        if (offeredLanguages().some((l) => l.code === saved)) void setLanguage(saved);
        return;
      }
      forgetPick();
      if (now === (saved ?? "en")) return;
      saved = now;
      void supabase.from("users").update({ language: now }).eq("id", id).then(({ error }) => { if (error) console.warn("Language not saved:", error.message); });
    };
    void supabase.from("users").select("language").eq("id", id).maybeSingle().then(({ data, error }) => {
      // No account row (partner sign-ins) or no such column yet: this browser only.
      if (!live || error || !data) return;
      saved = (data as { language?: string | null }).language ?? null;
      sync();
    });
    const stop = subscribeLanguage(sync);
    return () => { live = false; stop(); };
  }, [id]);
  return null;
}
