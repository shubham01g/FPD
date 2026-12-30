/* Carlos and Josh in the language the site is shown in. Null = English. A
   guide without a file for that language answers in English. */
import { useEffect, useState } from "react";
import { useLanguage } from "../i18n/LanguageSwitcher";
import type { GuidePack } from "./carlosGuide";

const PACKS: Record<"carlos" | "josh", Record<string, () => Promise<GuidePack>>> = {
  carlos: {
    es: () => import("./carlosGuide.es").then((m) => m.CARLOS_ES),
    zh: () => import("./carlosGuide.zh").then((m) => m.CARLOS_ZH),
    vi: () => import("./carlosGuide.vi").then((m) => m.CARLOS_VI),
  },
  josh: {
    es: () => import("./joshGuide.es").then((m) => m.JOSH_ES),
    zh: () => import("./joshGuide.zh").then((m) => m.JOSH_ZH),
    vi: () => import("./joshGuide.vi").then((m) => m.JOSH_VI),
  },
};

export function useGuidePack(guide: "carlos" | "josh"): GuidePack | null {
  const lang = useLanguage();
  const [got, setGot] = useState<{ lang: string; pack: GuidePack } | null>(null);
  useEffect(() => {
    let live = true;
    PACKS[guide][lang]?.().then((pack) => { if (live) setGot({ lang, pack }); }).catch(() => { /* offline: English */ });
    return () => { live = false; };
  }, [guide, lang]);
  return got?.lang === lang ? got.pack : null;
}
