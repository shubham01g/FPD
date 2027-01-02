/* Opening Plaid Link and handling what it returns, shared by the Financial
   Records panel and the /plaid-oauth return page.

   start(itemId?, business?) fetches a Link token from the server (update mode when an
   itemId is given) and opens Link as soon as it has loaded. On success a new
   connection is exchanged; an update-mode success re-syncs the connection.
   `business` files a new connection's accounts under the Business tab. */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from "react-plaid-link";
import { plaidApi, PlaidApiError, savePendingOAuth, clearPendingOAuth } from "../../services/plaidApi";

export interface FlowResult { kind: "linked" | "repaired"; added: number; updated: number; institution: string | null }

export interface DuplicatePrompt { message: string; confirm: () => Promise<void>; cancel: () => void }

export function usePlaidFlow(opts: {
  onDone: (r: FlowResult) => void;
  onError: (message: string) => void;
  /** /plaid-oauth: resume an existing Link session after the bank's redirect. */
  resume?: { linkToken: string; itemId: string | null; business: boolean; receivedRedirectUri: string };
}) {
  const [linkToken, setLinkToken] = useState<string | null>(opts.resume?.linkToken ?? null);
  const [busy, setBusy] = useState(false);
  const [duplicate, setDuplicate] = useState<DuplicatePrompt | null>(null);
  const itemIdRef = useRef<string | null>(opts.resume?.itemId ?? null);
  const businessRef = useRef(opts.resume?.business ?? false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const finish = useCallback(async (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => {
    clearPendingOAuth();
    setLinkToken(null);
    const itemId = itemIdRef.current;
    const business = businessRef.current;
    const institution = metadata.institution ? { institution_id: metadata.institution.institution_id, name: metadata.institution.name } : null;
    setBusy(true);
    try {
      if (itemId) {
        const r = await plaidApi.repaired(itemId);
        optsRef.current.onDone({ kind: "repaired", ...r, institution: institution?.name ?? null });
        return;
      }
      try {
        const r = await plaidApi.exchange(publicToken, institution, { business });
        optsRef.current.onDone({ kind: "linked", added: r.added, updated: r.updated, institution: r.item.institutionName });
      } catch (err) {
        if (err instanceof PlaidApiError && err.code === "duplicate_institution") {
          setDuplicate({
            message: err.message,
            confirm: async () => {
              setDuplicate(null);
              setBusy(true);
              try {
                const r = await plaidApi.exchange(publicToken, institution, { business, allowDuplicate: true });
                optsRef.current.onDone({ kind: "linked", added: r.added, updated: r.updated, institution: r.item.institutionName });
              } catch (e) {
                optsRef.current.onError(e instanceof Error ? e.message : "Could not connect the bank.");
              } finally { setBusy(false); }
            },
            cancel: () => setDuplicate(null),
          });
          return;
        }
        throw err;
      }
    } catch (err) {
      optsRef.current.onError(err instanceof Error ? err.message : "Could not connect the bank.");
    } finally {
      setBusy(false);
    }
  }, []);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    receivedRedirectUri: opts.resume?.receivedRedirectUri,
    onSuccess: (publicToken, metadata) => { void finish(publicToken, metadata); },
    onExit: (err) => {
      clearPendingOAuth();
      setLinkToken(null);
      setBusy(false);
      if (err?.display_message) optsRef.current.onError(err.display_message);
    },
  });

  // Open as soon as Link has loaded with a fresh token.
  useEffect(() => {
    if (linkToken && ready) open();
  }, [linkToken, ready, open]);

  const start = useCallback(async (itemId?: string, business = false) => {
    setBusy(true);
    try {
      const { linkToken: token } = await plaidApi.linkToken(itemId);
      itemIdRef.current = itemId ?? null;
      businessRef.current = business;
      // Kept for OAuth banks that leave the page and come back to /plaid-oauth.
      savePendingOAuth({ linkToken: token, itemId: itemId ?? null, business, returnTo: "/dashboard?page=financial-records" });
      setLinkToken(token);
    } catch (err) {
      optsRef.current.onError(err instanceof Error ? err.message : "Could not start the bank connection.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { start, busy: busy || (!!linkToken && !ready), duplicate };
}
