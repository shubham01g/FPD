/* Final Pass Down's legal documents, as structured data for LegalPage.

   The wording in terms.ts, privacy.ts, refund.ts and security.ts is the
   client's, word for word (PDFs dated October 27–28, 2026). Only damage from
   PDF extraction was repaired (line-break hyphens such as "third-party",
   "fpd-alpha"). Don't reword: legal changes come from Final Pass Down.
   One exception: the platform address. The PDFs give the old
   fpd-alpha.vercel.app; it now reads https://finalpassdown.com (Dec 1, 2026).

   Text may contain **bold** spans; LegalPage renders them. */

export type LegalBlock =
  | { t: "p"; text: string }
  | { t: "h3"; text: string }
  | { t: "bullets"; items: { label?: string; text: string; sub?: string[] }[]; ordered?: boolean }
  | { t: "table"; head: string[]; rows: string[][] }
  /** A vertical sequence of states (drawn as connected steps). */
  | { t: "flow"; title: string; steps: { label: string; text: string }[] }
  /** Boxes side by side above one base box (an infrastructure boundary). */
  | { t: "stack"; title: string; top: { title: string; items: string[] }[]; base: { title: string; items: string[] } }
  | { t: "address"; lines: string[] };

export interface LegalSection {
  id: string;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  slug: "terms" | "privacy" | "refund" | "security";
  path: string;
  /** Heading on the page. */
  title: string;
  /** Used in cross-links and the browser tab. */
  shortTitle: string;
  /** Lines under the title (entity, dates). */
  meta: string[];
  /** Paragraphs before the first numbered section. */
  intro?: LegalBlock[];
  sections: LegalSection[];
}
