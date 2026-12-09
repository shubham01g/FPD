-- Didit identity verification (2026-12-10). Ported from Vital Clone v145/v146,
-- trimmed to what Final Pass Down uses (DIDIT-PLAYBOOK.md):
--
--   identity_verifications  one row per Didit check: a full ID check ('kyc':
--                           document + liveness + face match) or a face
--                           re-check ('biometric': liveness + face match
--                           against the face of the member's approved KYC).
--                           Keeps only the outcome summary (name, date of
--                           birth, document type/country, a peppered hash of
--                           the document number, scores) and never an image.
--                           Purposes: 'settings' (voluntary, from Account &
--                           Profile → Security) and 'emergency_recovery'
--                           (before an admin-granted Emergency Recovery window
--                           opens).
--   didit_events            webhook event ids already processed (dedupe).
--   disaster_recovery_state four new columns. When DIDIT_ENFORCE is on, an
--                           admin grant is stored with no expiry and
--                           bypass_identity_required = true; the window
--                           (bypass_window_minutes) starts only when the
--                           member's Didit check is approved.
--
-- Both new tables are server-only: RLS on with NO policies and no browser
-- grants (same as plaid_items). Members see their own status through
-- POST /account/identity/status. disaster_recovery_state already grants owner
-- SELECT only (dr_state_owner_read), so members can't set the new columns.
-- Nothing is added to public.users, which members may update themselves.
--
-- Re-runnable.
-- Rollback:
--   ALTER TABLE public.disaster_recovery_state
--     DROP COLUMN IF EXISTS bypass_identity_required, DROP COLUMN IF EXISTS bypass_window_minutes,
--     DROP COLUMN IF EXISTS bypass_verification_id, DROP COLUMN IF EXISTS bypass_verified_at;
--   DROP TABLE IF EXISTS public.didit_events, public.identity_verifications;

BEGIN;

-- ── identity_verifications ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.identity_verifications (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  purpose          TEXT NOT NULL CHECK (purpose IN ('settings','emergency_recovery')),
  workflow         TEXT NOT NULL CHECK (workflow IN ('kyc','biometric','reuse')),
  vendor_data      TEXT,            -- exactly what Didit was given (reference-face key)
  didit_session_id TEXT UNIQUE,
  session_url      TEXT,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','declined','in_review','abandoned','expired','cleared')),
  didit_status     TEXT,
  doc_type         TEXT,
  doc_country      TEXT,
  full_name        TEXT,
  date_of_birth    DATE,
  doc_number_hash  TEXT,            -- sha256(PEPPER:normalised number), never the number
  liveness_score   NUMERIC,
  face_match_score NUMERIC,
  warnings         JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_reason    TEXT,
  consent_text     TEXT,            -- the exact wording the member agreed to
  consented_at     TIMESTAMPTZ,
  override_by      UUID,            -- admin; no FK so removing an admin never fails
  override_note    TEXT,
  override_at      TIMESTAMPTZ,
  decided_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_identity_verifications_user
  ON public.identity_verifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_identity_verifications_status
  ON public.identity_verifications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_identity_verifications_doc
  ON public.identity_verifications (doc_number_hash) WHERE doc_number_hash IS NOT NULL;

ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.identity_verifications FROM anon, authenticated;
GRANT ALL ON public.identity_verifications TO service_role;

DROP TRIGGER IF EXISTS trg_identity_verifications_updated ON public.identity_verifications;
CREATE TRIGGER trg_identity_verifications_updated BEFORE UPDATE ON public.identity_verifications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ── didit_events ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.didit_events (
  event_id    TEXT PRIMARY KEY,
  session_id  TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_didit_events_session ON public.didit_events (session_id);

ALTER TABLE public.didit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.didit_events FROM anon, authenticated;
GRANT ALL ON public.didit_events TO service_role;

-- ── disaster_recovery_state: grant waits for the identity check ─────────
ALTER TABLE public.disaster_recovery_state
  ADD COLUMN IF NOT EXISTS bypass_identity_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bypass_window_minutes    INTEGER,
  ADD COLUMN IF NOT EXISTS bypass_verification_id   UUID REFERENCES public.identity_verifications(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bypass_verified_at       TIMESTAMPTZ;

COMMIT;
