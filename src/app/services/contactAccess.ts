/**
 * Access Portal — the app side of supabase/functions/server/routes/
 * contactAccess.ts (migration 046). The signed-in user here is a Legacy or
 * Guardian CONTACT reading what another account shared with them.
 *
 * Same request shape as services/vaultReset.ts: fresh token per call, an
 * unusable invite comes back as `{ ok: false, problem }` rather than throwing.
 */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";

const FUNCTIONS_BASE = SERVER_BASE ? `${SERVER_BASE}/account/access` : null;

/** "cancelled": the 7 days passed. "id_required": accepting needs an approved ID check first (12-19). */
export type InviteProblem = "invalid" | "expired" | "own_account" | "linked_other" | "declined" | "cancelled" | "id_required"
  /** Signed in with a different email than the invited one / already holds this role for this member (12-27). */
  | "wrong_account" | "already_connected";
export type InviteCheck =
  | {
      ok: true; kind: "legacy" | "guardian"; contactName: string; ownerName: string; alreadyAccepted: boolean;
      verified?: boolean; idRequired?: boolean; idDays?: number;
      /** They passed a check since this invitation was sent: nothing left to verify. */
      idOnFile?: boolean;
      /** Their ID was verified before, so the check is only a selfie (client 12-31). */
      faceOnly?: boolean;
      /** Verify and accept by this date, or the invitation is cancelled. */
      identityDueAt?: string | null;
    }
  | { ok: false; problem: InviteProblem; invitedEmail?: string | null };
export type AcceptResult =
  | { ok: true; idRequired?: boolean; verified?: boolean; identityDueAt?: string | null; idDays?: number }
  | { ok: false; problem: InviteProblem; invitedEmail?: string | null };

export type GrantStatus = "active" | "awaiting_verification" | "awaiting_claim" | "awaiting_activation" | "expired" | "rejected";
export interface SharedOwner {
  ownerId: string; ownerName: string; ownerEmail?: string | null; kind: "legacy" | "guardian"; status: GrantStatus; expiresAt: string | null;
  /** Legacy only: the owner's continuation fee is paid (it may still await activation). */
  feePaid?: boolean;
  /** Accepted, ID check still to do: the invitation is cancelled after this date. */
  identityDueAt?: string | null;
  /** Accepted, but still without an approved ID check (there may be no deadline). */
  identityNeeded?: boolean;
  /** Legacy only: may start a claim on the owner's passing (client 12-19, item 15). */
  canStartClaim?: boolean;
  /** Legacy only: their own claim waiting for documents (/legacy-claim/:token). */
  claimToken?: string | null;
  /** Legacy only: a claim on this account is being reviewed. */
  claimInReview?: boolean;
}

export interface OwnerSections {
  owner: { id: string; name: string };
  kind: "legacy" | "guardian";
  expiresAt: string | null;
  canDownload: boolean;
  sections: { key: string; label: string }[];
}

export interface PortalField { label: string; value: string | null; encrypted?: boolean }
export interface PortalRow { id: string; title: string; fields: PortalField[]; photos: string[] }
export interface SectionData {
  section: { key: string; label: string };
  groups: { label: string; rows: PortalRow[] }[];
}

export interface PortalDocument {
  id: string; name: string; description: string | null; fileType: string;
  sizeBytes: number; uploadedAt: string; folder: string;
}

async function request<T>(path: string, method: "GET" | "POST" = "GET"): Promise<T> {
  if (!FUNCTIONS_BASE) throw new Error("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${FUNCTIONS_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json().catch(() => null) : null;
  if (body && typeof body === "object" && "problem" in body) return body as T;
  if (!res.ok || !isJson) {
    throw new Error(body && typeof body === "object" && "error" in body
      ? String((body as { error: unknown }).error)
      : `Request failed (status ${res.status}) — is the server function deployed?`);
  }
  return body as T;
}

export function checkContactInvite(token: string) {
  return request<InviteCheck>(`/invite/${encodeURIComponent(token)}`);
}

export function acceptContactInvite(token: string) {
  return request<AcceptResult>(`/invite/${encodeURIComponent(token)}`, "POST");
}

/* "No, I decline" needs no sign-in (routes/public.ts /contact-invite). */
const PUBLIC_BASE = SERVER_BASE ? `${SERVER_BASE}/public/contact-invite` : null;
export interface PublicInvite { ok: boolean; problem: InviteProblem | null; kind?: "legacy" | "guardian"; contactName?: string; ownerName?: string; invitedEmail?: string | null }

export async function getPublicInvite(token: string): Promise<PublicInvite> {
  if (!PUBLIC_BASE) throw new Error("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const res = await fetch(`${PUBLIC_BASE}/${encodeURIComponent(token)}`);
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== "object") throw new Error(`Request failed (status ${res.status})`);
  return body as PublicInvite;
}

export async function declineContactInvite(token: string): Promise<{ ok: boolean; problem?: InviteProblem | "verified" }> {
  if (!PUBLIC_BASE) throw new Error("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const res = await fetch(`${PUBLIC_BASE}/${encodeURIComponent(token)}/decline`, { method: "POST", headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null) as { ok?: boolean; problem?: InviteProblem | "verified"; error?: string } | null;
  if (body && "problem" in body) return { ok: false, problem: body.problem };
  if (!res.ok || !body?.ok) throw new Error(body?.error ?? `Request failed (status ${res.status})`);
  return { ok: true };
}

/** A legacy contact pays the owner's continuation fee: returns the Stripe Checkout URL. */
export async function startContactFeeCheckout(ownerId: string) {
  return (await request<{ url: string }>(`/${encodeURIComponent(ownerId)}/checkout-fee`, "POST")).url;
}

/** A verified Legacy Contact starts a claim: returns the claim page token. */
export async function startLegacyClaim(ownerId: string) {
  return request<{ token: string; claimRef?: string; existing?: boolean }>(`/${encodeURIComponent(ownerId)}/claim`, "POST");
}

/** Removes this sign-in as someone's contact. The member is told. */
export function leaveSharedOwner(ownerId: string, kind: "legacy" | "guardian") {
  return request<{ ok: true }>(`/${encodeURIComponent(ownerId)}/leave/${kind}`, "POST");
}

export async function listSharedOwners() {
  return (await request<{ owners: SharedOwner[] }>("/owners")).owners;
}

export function getOwnerSections(ownerId: string) {
  return request<OwnerSections>(`/${encodeURIComponent(ownerId)}/sections`);
}

export function getSection(ownerId: string, key: string) {
  return request<SectionData>(`/${encodeURIComponent(ownerId)}/section/${encodeURIComponent(key)}`);
}

export async function listOwnerDocuments(ownerId: string) {
  return (await request<{ documents: PortalDocument[] }>(`/${encodeURIComponent(ownerId)}/documents`)).documents;
}

/** A 5-minute signed URL. `download` is honoured for Legacy Contacts only. */
export async function documentUrl(ownerId: string, docId: string, download = false) {
  const q = download ? "?download=1" : "";
  return (await request<{ url: string }>(`/${encodeURIComponent(ownerId)}/documents/${encodeURIComponent(docId)}/url${q}`)).url;
}

export interface OwnerExport {
  owner: { id: string; name: string };
  exportedAt: string;
  sections: SectionData[];
  documents: { id: string; name: string; folder: string; sizeBytes: number; url: string | null }[];
}

/** Legacy Contacts with active access only: everything, for the archive. */
export function getOwnerExport(ownerId: string) {
  return request<OwnerExport>(`/${encodeURIComponent(ownerId)}/export`);
}
