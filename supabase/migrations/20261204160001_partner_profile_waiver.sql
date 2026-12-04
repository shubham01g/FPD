-- Partner program, client feedback 2026-12-04.
--
-- 1. Full organization profile. The client's Figma "Edit Organization" window
--    has more than tier and commission: legal name, general email, main phone,
--    address, the contact person's title, an FPD manager, a renewal date and
--    internal notes. Fields that already exist keep their columns:
--      Display Name = organization_name, Contact Name = contact_name,
--      Direct Phone = contact_phone, Contact Email = contact_email,
--      Website = website.
--    Admin-only details (FPD manager, renewal date, internal notes, who
--    waived the fee and why) go in partner_admin_profile. That table has RLS
--    on and no policies, so only the server (service role) reads it. A
--    partner can read their own partners row (policy partners_own), so
--    nothing private goes in that row.
--
-- 2. Waive the $599 setup fee. An admin can waive it when sending the invite
--    (or later, while the record is still 'invited'). The invited partner then
--    activates without Stripe Checkout (POST /account/partner/claim).
--
-- 3. Partner welcome email. The seeded 'partnership_welcome' template had
--    the sentence "When a new partner is approved" as its trigger_event, which
--    matches no email category, and nothing sent it. The server now sends
--    category 'partnership_welcome' when a partner is activated (paid or
--    waived), with a button to the partner dashboard. The row becomes a
--    passthrough like the other live templates (052), so Admin › Email
--    Templates can restyle it. 'partner_invite' gets a row for the same reason.
--
-- Idempotent.

ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS legal_name           TEXT,
  ADD COLUMN IF NOT EXISTS general_email        TEXT,
  ADD COLUMN IF NOT EXISTS main_phone           TEXT,
  ADD COLUMN IF NOT EXISTS street_address       TEXT,
  ADD COLUMN IF NOT EXISTS city                 TEXT,
  ADD COLUMN IF NOT EXISTS state                TEXT,
  ADD COLUMN IF NOT EXISTS zip                  TEXT,
  ADD COLUMN IF NOT EXISTS contact_title        TEXT,
  ADD COLUMN IF NOT EXISTS setup_fee_waived     BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS setup_fee_waived_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS welcome_sent_at      TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.partner_admin_profile (
  partner_id           UUID PRIMARY KEY REFERENCES public.partners(id) ON DELETE CASCADE,
  fpd_manager          TEXT,
  renewal_date         DATE,
  internal_notes       TEXT,
  setup_fee_waived_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
  setup_fee_waive_reason TEXT,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.partner_admin_profile ENABLE ROW LEVEL SECURITY;
-- No policies: service role only.

INSERT INTO public.email_templates (id, category, name, subject, trigger_event, variables, html, is_active) VALUES
  ('partnership_welcome', 'Partnership', 'Partner welcome (dashboard link)', '{{subject}}', 'partnership_welcome', ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('partner_invite',      'Partnership', 'Partner Program invitation',      '{{subject}}', 'partner_invite',      ARRAY['subject','content','app_name'], '{{content}}', TRUE)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  subject = EXCLUDED.subject,
  trigger_event = EXCLUDED.trigger_event,
  variables = EXCLUDED.variables,
  html = EXCLUDED.html,
  is_active = EXCLUDED.is_active;
