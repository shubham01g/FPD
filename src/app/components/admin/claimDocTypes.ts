/* Documents an admin can attach to a legacy claim (client 12-19, item 16).
   Same types and size limit as the server (lib/legacyClaims.ts). A claim keeps
   one file per type: a second one replaces the first. */
export const CLAIM_DOC_TYPES: { value: string; label: string }[] = [
  { value: "death_certificate", label: "Death certificate" },
  { value: "claimant_id",       label: "Contact's photo ID" },
  { value: "will",              label: "Will" },
  { value: "power_of_attorney", label: "Power of attorney" },
  { value: "obituary",          label: "Obituary" },
  { value: "hospital_records",  label: "Hospital records" },
  { value: "other",             label: "Other" },
];
export const CLAIM_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const CLAIM_FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.webp,.doc,.docx";
