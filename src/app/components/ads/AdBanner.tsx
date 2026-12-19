/* Sponsor banners (client 12-19, item 33), ported from Legacy Parenting. Run
   from Admin → Advertising; the server picks which one shows. Nothing renders
   when there is none for this place, when it is switched off, or when the
   call fails. */
import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { countAd, fetchAd, type AdContent, type AdPlacement, type ServedAd } from "../../services/sponsorsApi";

/** Member pages that can carry a banner. Vault, medical, money and legacy pages never do. */
export const MEMBER_AD_PLACEMENTS: Record<string, AdPlacement | undefined> = {
  "dashboard": "app-dashboard",
  "calendar": "app-calendar",
  "organize": "app-reminders",
  "affiliate": "app-affiliate",
  "travel-planner": "app-lifestyle", "favorite-places": "app-lifestyle", "pet-records": "app-lifestyle",
  "warranties": "app-lifestyle", "utilities": "app-lifestyle",
};

/** The banner for one place. Give it a `key` that changes with the page. */
export function AdBanner({ placement, className, style }: { placement: AdPlacement; className?: string; style?: React.CSSProperties }) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    void fetchAd(placement, stop.signal).then((served) => { if (!stop.signal.aborted) setAd(served); });
    return () => stop.abort();
  }, [placement]);

  // A view counts once at least half of the banner has been on screen for a second.
  useEffect(() => {
    if (!ad || !box.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry.intersectionRatio < 0.5) return;
      timer = setTimeout(() => { watch.disconnect(); countAd("impression", ad.id, placement); }, 1000);
    }, { threshold: [0, 0.5] });
    watch.observe(box.current);
    return () => { clearTimeout(timer); watch.disconnect(); };
  }, [ad, placement]);

  if (!ad) return null;
  return (
    <div ref={box} className={className} style={style}>
      <AdBannerView ad={ad} href={ad.destinationUrl} onOpen={() => countAd("click", ad.id, placement)}/>
    </div>
  );
}

/** A banner between sections of the public website. */
export function SiteAdBanner({ placement }: { placement: AdPlacement }) {
  return <AdBanner placement={placement} className="relative px-4 sm:px-6 py-10 max-w-5xl mx-auto w-full"/>;
}

/** How a banner looks. The admin preview leaves `href` out, so trying it never
 *  counts; `phone` forces the phone layout there. */
export function AdBannerView({ ad, href, onOpen, phone }: { ad: AdContent; href?: string; onOpen?: () => void; phone?: boolean }) {
  const desktop = ad.desktopImage, mobile = ad.mobileImage ?? desktop;
  const wide = !phone;
  const body = (
    <>
      {mobile && <img src={mobile} alt={ad.altText} className={`w-[34%] shrink-0 object-cover ${wide ? "sm:hidden" : ""}`} style={{ minHeight: 120 }}/>}
      {desktop && wide && <img src={desktop} alt={ad.altText} className="hidden sm:block w-[34%] shrink-0 object-cover" style={{ minHeight: 120, maxHeight: 210 }}/>}
      <div className={`flex min-w-0 flex-1 flex-col justify-center gap-3 p-4 ${wide ? "sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-5" : ""}`}>
        <div className="min-w-0">
          <div style={{ color: "#8FA0F0", fontFamily: "var(--font-mono)", fontSize: 12.5, fontWeight: 700, letterSpacing: "0.06em", overflowWrap: "anywhere" }}>
            {ad.sponsorLabel}{ad.advertiserName && ` · ${ad.advertiserName}`}
          </div>
          <div style={{ color: "#F0F0F5", fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 700, lineHeight: 1.3, marginTop: 4, overflowWrap: "anywhere" }}>{ad.headline}</div>
          {ad.description && <p style={{ color: "#B8C8E0", fontSize: 15, lineHeight: 1.55, marginTop: 4, overflowWrap: "anywhere" }}>{ad.description}</p>}
        </div>
        <span className="inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
          style={{ background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", borderRadius: 11, padding: "10px 16px", fontSize: 15, fontWeight: 700 }}>
          {ad.callToAction} <ArrowUpRight size={15} aria-hidden/>
        </span>
      </div>
    </>
  );
  const frame: React.CSSProperties = { background: "#101728", border: "1px solid rgba(91,110,225,0.28)", borderRadius: 18, overflow: "hidden", textDecoration: "none", textAlign: "left" };
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer sponsored" onClick={onOpen} className="flex" style={frame}
      aria-label={`${ad.sponsorLabel}: ${ad.headline}${ad.advertiserName ? `, from ${ad.advertiserName}` : ""} (opens in a new tab)`}>{body}</a>
  ) : <div className="flex" style={frame}>{body}</div>;
}
