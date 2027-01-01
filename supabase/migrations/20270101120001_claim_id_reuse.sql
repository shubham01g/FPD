-- An ID scanned inside a legacy claim counts the next time too (client 01-01):
-- the same person's later claims and invitations only ask for a selfie. Until
-- now the scan of a claimant without a sign-in was known to that claim alone.
--
-- contact_email             the contact's address when the check was started,
--                           lower case: how the person is recognised later
-- reference_claim_check_id  biometric only: the earlier claim's ID scan the
--                           selfie was matched to (reference_id stays for an
--                           ID verified on a member's or contact's sign-in)
--
-- Adds only. Apply BEFORE deploying the server that writes it. Re-runnable.
-- Rollback: ALTER TABLE public.legacy_claim_identity
--             DROP COLUMN IF EXISTS contact_email, DROP COLUMN IF EXISTS reference_claim_check_id;

BEGIN;

ALTER TABLE public.legacy_claim_identity
  ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE public.legacy_claim_identity
  ADD COLUMN IF NOT EXISTS reference_claim_check_id UUID
    REFERENCES public.legacy_claim_identity(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_legacy_claim_identity_email
  ON public.legacy_claim_identity (contact_email) WHERE contact_email IS NOT NULL;

COMMIT;
