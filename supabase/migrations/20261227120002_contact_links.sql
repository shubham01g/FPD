-- Who a contact is linked to (client 2026-12-27).
--
--   1. The member changes the email of a Legacy / Guardian Contact: the person
--      at the old address loses the access, and the contact starts again as
--      "not invited". It used to keep the first person linked and "verified"
--      under the new address.
--   2. One sign-in linked to the same member in the same role more than once
--      showed identical cards in "Shared with me" (someone else's invitation
--      could be accepted). One link is kept, the extra ones are undone. No
--      contact is deleted, and nobody loses access: the kept link is the same
--      person, member and role. What was undone is in audit_logs
--      (contact.duplicate_link_removed).
--
-- Re-runnable. Rollback of 1: re-create guard_contact_link_columns() from
-- migration 20261216120001. Of 2: the old values are in the audit entries.

CREATE OR REPLACE FUNCTION public.guard_contact_link_columns()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.contact_user_id := NULL; NEW.accepted_at := NULL;
      NEW.invite_token_hash := NULL; NEW.invite_token_expires_at := NULL;
      NEW.verification_status := 'not_sent';
      NEW.id_verified_at := NULL; NEW.id_verified_by := NULL;
      NEW.declined_at := NULL; NEW.identity_due_at := NULL; NEW.expired_at := NULL; NEW.identity_reminded_at := NULL;
    ELSIF OLD.contact_type IN ('legacy','guardian')
      AND LOWER(BTRIM(NEW.email)) IS DISTINCT FROM LOWER(BTRIM(OLD.email)) THEN
      -- Another address is another person: nothing carries over.
      NEW.contact_user_id := NULL; NEW.accepted_at := NULL;
      NEW.invite_token_hash := NULL; NEW.invite_token_expires_at := NULL;
      NEW.verification_status := 'not_sent'; NEW.invite_sent_at := NULL;
      NEW.id_verified_at := NULL; NEW.id_verified_by := NULL;
      NEW.declined_at := NULL; NEW.identity_due_at := NULL; NEW.expired_at := NULL; NEW.identity_reminded_at := NULL;
    ELSE
      NEW.contact_user_id         := OLD.contact_user_id;
      NEW.accepted_at             := OLD.accepted_at;
      NEW.invite_token_hash       := OLD.invite_token_hash;
      NEW.invite_token_expires_at := OLD.invite_token_expires_at;
      NEW.verification_status     := OLD.verification_status;
      NEW.id_verified_at          := OLD.id_verified_at;
      NEW.id_verified_by          := OLD.id_verified_by;
      NEW.declined_at             := OLD.declined_at;
      NEW.identity_due_at         := OLD.identity_due_at;
      NEW.expired_at              := OLD.expired_at;
      NEW.identity_reminded_at    := OLD.identity_reminded_at;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
ALTER FUNCTION public.guard_contact_link_columns() SET search_path = public;

-- Kept: a contact with an open or approved claim, then verified, then the one
-- invited at the sign-in's own address, then the newest.
WITH ranked AS (
  SELECT c.id, c.owner_user_id, c.contact_type, c.contact_user_id, c.verification_status, c.accepted_at, c.id_verified_at,
         EXISTS (SELECT 1 FROM public.legacy_claims l WHERE l.contact_id = c.id AND l.status <> 'rejected') AS has_claim,
         ROW_NUMBER() OVER (
           PARTITION BY c.owner_user_id, c.contact_type, c.contact_user_id
           ORDER BY EXISTS (SELECT 1 FROM public.legacy_claims l WHERE l.contact_id = c.id AND l.status <> 'rejected') DESC,
                    (c.verification_status = 'verified') DESC,
                    (LOWER(BTRIM(c.email)) = LOWER(u.email)) DESC,
                    c.accepted_at DESC NULLS LAST, c.id) AS n
    FROM public.contacts c JOIN public.users u ON u.id = c.contact_user_id
   WHERE c.contact_type IN ('legacy','guardian')
), extra AS (
  SELECT * FROM ranked WHERE n > 1 AND NOT has_claim
), logged AS (
  INSERT INTO public.audit_logs (action, target_type, target_id, severity, metadata)
  SELECT 'contact.duplicate_link_removed', 'contact', id::text, 'info',
         jsonb_build_object('ownerUserId', owner_user_id, 'contactUserId', contact_user_id, 'contactType', contact_type,
           'verificationStatus', verification_status, 'acceptedAt', accepted_at, 'idVerifiedAt', id_verified_at)
    FROM extra
)
UPDATE public.contacts c
   SET contact_user_id = NULL, accepted_at = NULL, verification_status = 'not_sent', invite_sent_at = NULL,
       invite_token_hash = NULL, invite_token_expires_at = NULL, id_verified_at = NULL, id_verified_by = NULL,
       identity_due_at = NULL, identity_reminded_at = NULL
  FROM extra e WHERE c.id = e.id;
