-- Legacy claims: a claimant who already verified their ID with us only does a
-- face check (client 12-31). Their selfie is matched to the face from that ID
-- check, so the claim keeps which check it was matched to.
--
-- workflow      'kyc' = photo ID + selfie, 'biometric' = selfie only
-- reference_id  biometric only: the claimant's own approved ID check
--
-- Adds only. Apply BEFORE deploying the server that writes it. Re-runnable.
-- Rollback: ALTER TABLE public.legacy_claim_identity
--             DROP COLUMN IF EXISTS workflow, DROP COLUMN IF EXISTS reference_id;

BEGIN;

ALTER TABLE public.legacy_claim_identity
  ADD COLUMN IF NOT EXISTS workflow TEXT NOT NULL DEFAULT 'kyc'
    CHECK (workflow IN ('kyc', 'biometric'));
ALTER TABLE public.legacy_claim_identity
  ADD COLUMN IF NOT EXISTS reference_id UUID
    REFERENCES public.identity_verifications(id) ON DELETE SET NULL;

COMMIT;
