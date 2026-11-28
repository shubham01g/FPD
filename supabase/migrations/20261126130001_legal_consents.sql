-- Onboarding legal clickwrap (2026-11-26).
--
-- Before the vault opens, every member scrolls through Final Pass Down's five
-- legal pillars and ticks five separate checkboxes (Terms & arbitration,
-- zero-knowledge key responsibility, non-legal/non-fiduciary notice, media
-- consent, and legacy transmission authorization). Each acceptance is kept
-- here with the exact wording shown and the boxes ticked, so a later edit
-- can't change what someone appears to have agreed to. New wording gets a new
-- version (lib/legalConsent.ts) and every member is asked again.
--
-- Written only by the server (routes/legalConsent.ts, service role).
-- Members may read their own rows. Re-runnable.
-- Rollback: DROP TABLE public.legal_consents;

CREATE TABLE IF NOT EXISTS public.legal_consents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  version         TEXT NOT NULL,
  agreement_text  TEXT NOT NULL,
  accepted_items  TEXT[] NOT NULL,
  accepted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address      TEXT,
  user_agent      TEXT,
  UNIQUE (user_id, version)
);

ALTER TABLE public.legal_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS legal_consents_own_read ON public.legal_consents;
CREATE POLICY legal_consents_own_read ON public.legal_consents
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Read-only for members (RLS above limits them to their own rows). Stated
-- explicitly rather than relying on Supabase's default privileges.
GRANT SELECT ON public.legal_consents TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.legal_consents FROM anon, authenticated;
REVOKE ALL ON public.legal_consents FROM anon;
