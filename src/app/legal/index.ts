import { TERMS } from "./terms";
import { PRIVACY } from "./privacy";
import { REFUND } from "./refund";
import { SECURITY } from "./security";
import type { LegalDoc } from "./types";

export type { LegalDoc, LegalBlock, LegalSection } from "./types";

/** In the order they're cross-linked and listed in the footer. */
export const LEGAL_DOCS: LegalDoc[] = [TERMS, PRIVACY, REFUND, SECURITY];

export const LEGAL_PATHS = {
  terms: TERMS.path,
  privacy: PRIVACY.path,
  refund: REFUND.path,
  security: SECURITY.path,
} as const;
