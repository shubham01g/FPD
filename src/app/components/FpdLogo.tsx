import type { CSSProperties } from "react";
import fpdWordmark from "../../imports/FPD_logo_wordmark.png";

/**
 * The Final Pass Down logo with a tagline you can actually read.
 *
 * The original lockup (FPD_full_logo.png) bakes "MY LIFE, MY WISHES, MY WAY"
 * into the image at ~4% of its height, so at any on-screen size it was a
 * 2px smudge (client, 2026-12-02). Here the image is the same art with the
 * tagline cropped off (FPD_logo_wordmark.png, 960x550) and the tagline is
 * live text, sized for legibility rather than to the original proportion.
 *
 *  - "stacked" (default): one blue tile, wordmark on top, tagline below it.
 *    The tagline is SVG text with textLength, so it always spans the tile
 *    exactly, never wraps or overflows, and scales with `width`.
 *  - "inline": for horizontal bars. Wordmark tile `height` tall, tagline as
 *    three short lines to its right, so the bar barely grows.
 */

export const FPD_BLUE = "#2E3192"; // sampled from the logo's background
const TAGLINE = "MY LIFE, MY WISHES, MY WAY";
const ALT = "Final Pass Down — My Life, My Wishes, My Way";
const ART_W = 960, ART_H = 550;

type Props = {
  /** stacked: tile width in px. Shrinks to fit its container on small screens. */
  width?: number;
  /** inline: wordmark tile height in px. */
  height?: number;
  variant?: "stacked" | "inline";
  glow?: boolean;
  /** inline only: colour of the tagline text beside the tile. */
  taglineColor?: string;
  className?: string;
  style?: CSSProperties;
};

const GLOW = "0 0 22px rgba(91,110,225,0.35)";

export function FpdLogo({ width = 220, height = 52, variant = "stacked", glow, taglineColor = "rgba(226,232,255,0.92)", className, style }: Props) {
  if (variant === "inline") {
    const w = Math.round(height * ART_W / ART_H);
    return (
      <span className={className} role="img" aria-label={ALT}
        style={{ display: "inline-flex", alignItems: "center", gap: Math.round(height * 0.2), flexShrink: 0, ...style }}>
        <img src={fpdWordmark} alt="" width={w} height={height}
          style={{ width: w, height, display: "block", borderRadius: Math.round(height * 0.14), boxShadow: glow ? GLOW : undefined, flexShrink: 0 }}/>
        <span aria-hidden="true" style={{
          display: "flex", flexDirection: "column", justifyContent: "center",
          fontFamily: "var(--font-display)", fontWeight: 600, fontSize: Math.max(10.5, Math.round(height * 0.21 * 10) / 10),
          lineHeight: 1.22, letterSpacing: "0.16em", color: taglineColor, whiteSpace: "nowrap", textAlign: "left",
        }}>
          <span>MY LIFE,</span><span>MY WISHES,</span><span>MY WAY</span>
        </span>
      </span>
    );
  }

  // Stacked: tile = wordmark (960x550) + a tagline band, all in viewBox units
  // of the 960-wide art so everything scales together.
  const BAND = 92, FONT = 52;
  return (
    <span className={className} role="img" aria-label={ALT}
      style={{
        display: "block", width, maxWidth: "100%", flexShrink: 0, background: FPD_BLUE,
        borderRadius: Math.max(6, Math.round(width * 0.045)), overflow: "hidden",
        boxShadow: glow ? GLOW : undefined, ...style,
      }}>
      <img src={fpdWordmark} alt="" style={{ display: "block", width: "100%", height: "auto", aspectRatio: `${ART_W} / ${ART_H}` }}/>
      <svg viewBox={`0 0 ${ART_W} ${BAND}`} aria-hidden="true" style={{ display: "block", width: "100%", height: "auto", marginTop: -1 }}>
        <text x={ART_W / 2} y={BAND * 0.52} textAnchor="middle" dominantBaseline="middle"
          textLength={ART_W - 96} lengthAdjust="spacing"
          fill="#FFFFFF" fontSize={FONT} fontWeight={500} letterSpacing={8}
          style={{ fontFamily: "var(--font-display)" }}>{TAGLINE}</text>
      </svg>
    </span>
  );
}

export default FpdLogo;
