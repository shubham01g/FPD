-- Legacy claims: the claimant's ID is checked by Didit (client 12-30, item 1).
--
-- The claim portal used to ask for an uploaded photo of the claimant's
-- government ID. Now the claimant passes a Didit check (photo ID + live
-- selfie) from the claim link instead. They have no account, only the secret
-- link, so the check belongs to the claim and not to a user: it can't live in
-- identity_verifications, whose rows all have a user_id.
--
-- Like identity_verifications, only the outcome is kept (name, date of birth,
-- document type and country, a peppered hash of the document number, scores),
-- never an image. Server-only: RLS on, no policies, no browser grants.
--
-- Adds only. Apply BEFORE deploying the server that reads it. Re-runnable.
-- Rollback: DROP TABLE IF EXISTS public.legacy_claim_identity;

BEGIN;

CREATE TABLE IF NOT EXISTS public.legacy_claim_identity (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id         UUID NOT NULL REFERENCES public.legacy_claims(id) ON DELETE CASCADE,
  didit_session_id TEXT UNIQUE,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','declined','in_review','abandoned','expired')),
  didit_status     TEXT,
  review_reason    TEXT,
  doc_type         TEXT,
  doc_country      TEXT,
  full_name        TEXT,
  date_of_birth    DATE,
  doc_number_hash  TEXT,            -- sha256(PEPPER:normalised number), never the number
  liveness_score   NUMERIC,
  face_match_score NUMERIC,
  warnings         JSONB NOT NULL DEFAULT '[]'::jsonb,
  consent_text     TEXT NOT NULL,   -- the exact wording the claimant agreed to
  consented_at     TIMESTAMPTZ NOT NULL,
  decided_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_claim_identity_claim
  ON public.legacy_claim_identity (claim_id, created_at DESC);

ALTER TABLE public.legacy_claim_identity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legacy_claim_identity FROM anon, authenticated;
GRANT ALL ON public.legacy_claim_identity TO service_role;

COMMIT;
