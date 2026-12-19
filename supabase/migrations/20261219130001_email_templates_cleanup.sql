-- Admin → Email Templates cleanup (client list 2026-12-19, item 22: "many
-- are empty and some are duplicates").
--
-- Emails that were sent through the generic notice (whose editor body was
-- only {{message_html}} / {{button_html}}) now each have their own wording
-- in lib/email.ts. A key that sent several different emails is split into
-- one row per email, the old shared row goes, and the manual-ID decision
-- (id_decision) goes with the manual ID Verification screen (item 20). The
-- two claim_started emails come from the items 1–19 work (routes/contactAccess.ts).
--
-- Rows are only deleted while they are still the standard pass-through
-- ({{subject}} / {{content}}), so an admin's own edit is never lost. Every
-- row was a pass-through when this was written.

-- 1. New rows (all start as the standard email).
INSERT INTO public.email_templates (id, category, name, subject, trigger_event, variables, html, is_active) VALUES
  ('concierge_session_booked',    'Concierge', 'White Glove session booked',             '{{subject}}', 'concierge_session_booked',    ARRAY['name','specialist','how','when','minutes','join_html'], '{{content}}', TRUE),
  ('concierge_session_moved',     'Concierge', 'White Glove session moved',              '{{subject}}', 'concierge_session_moved',     ARRAY['name','specialist','how','when','minutes','join_html'], '{{content}}', TRUE),
  ('concierge_session_cancelled', 'Concierge', 'White Glove session cancelled',          '{{subject}}', 'concierge_session_cancelled', ARRAY['name','specialist','how','when'], '{{content}}', TRUE),
  ('concierge_staff_invite',      'Concierge', 'Concierge staff invitation',             '{{subject}}', 'concierge_staff_invite',      ARRAY['name','temp_password','link'], '{{content}}', TRUE),
  ('concierge_staff_reset',       'Concierge', 'Concierge staff password reset',         '{{subject}}', 'concierge_staff_reset',       ARRAY['name','temp_password','link'], '{{content}}', TRUE),
  ('dr_identity_needed',          'Security',  'Emergency Recovery: verify your identity', '{{subject}}', 'dr_identity_needed',        ARRAY['name','link'], '{{content}}', TRUE),
  ('dr_window_opened',            'Security',  'Emergency vault access opened',          '{{subject}}', 'dr_window_opened',            ARRAY['name','until','link'], '{{content}}', TRUE),
  ('dr_window_closed',            'Security',  'Emergency vault access closed',          '{{subject}}', 'dr_window_closed',            ARRAY['name'], '{{content}}', TRUE),
  ('dr_window_verified',          'Security',  'Emergency Recovery is open (ID check passed)', '{{subject}}', 'dr_window_verified',    ARRAY['name','until','link'], '{{content}}', TRUE),
  ('identity_approved',           'Security',  'Identity check approved (Didit)',        '{{subject}}', 'identity_approved',           ARRAY['name','for_what','next','link'], '{{content}}', TRUE),
  ('identity_declined',           'Security',  'Identity check not approved (Didit)',    '{{subject}}', 'identity_declined',           ARRAY['name','for_what','reason','link'], '{{content}}', TRUE),
  ('claim_approved',              'Legacy',    'Legacy claim approved',                  '{{subject}}', 'claim_approved',              ARRAY['name','owner_name'], '{{content}}', TRUE),
  ('claim_declined',              'Legacy',    'Legacy claim not approved',              '{{subject}}', 'claim_declined',              ARRAY['name','owner_name','reason'], '{{content}}', TRUE),
  ('claim_started_team',          'Legacy',    'Legacy claim started (staff)',           '{{subject}}', 'claim_started_team',          ARRAY['claim_ref','contact_name','contact_email','owner_name','link'], '{{content}}', TRUE),
  ('claim_started_owner',         'Legacy',    'Legacy claim started (to the account holder)', '{{subject}}', 'claim_started_owner',   ARRAY['name','contact_name'], '{{content}}', TRUE),
  ('system_health_message',       'Security',  'System Health team message',             '{{subject}}', 'system_health_message',       ARRAY['name','title','message','sender'], '{{content}}', TRUE),
  ('partner_invite_waived',       'Partners',  'Partner Program invitation (fee waived)', '{{subject}}', 'partner_invite_waived',      ARRAY['organization','note','link'], '{{content}}', TRUE),
  ('contact_form',                'Messages',  'Website contact form (to the team)',     '{{subject}}', 'contact_form',                ARRAY['department','subject','message','from_name','from_email','phone','reference'], '{{content}}', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2. Rows replaced above, or no longer sent.
DELETE FROM public.email_templates
 WHERE id IN ('concierge_session', 'concierge-staff', 'disaster-recovery', 'id_decision', 'identity-verification', 'claim_decision')
   AND subject = '{{subject}}' AND btrim(html) = '{{content}}';

-- 3. One "Partners" category, and names that say which email it is.
UPDATE public.email_templates SET category = 'Partners' WHERE category = 'Partnership';
UPDATE public.email_templates SET name = 'Partner Program invitation (setup fee)' WHERE id = 'partner_invite';
UPDATE public.email_templates SET variables = ARRAY['name','title','message','specialist'] WHERE id = 'concierge_message';
UPDATE public.email_templates SET variables = ARRAY['name','specialist','scope','link','days'] WHERE id = 'concierge_waiver';
UPDATE public.email_templates SET variables = ARRAY['organization','note','link'] WHERE id = 'partner_invite';
UPDATE public.email_templates SET variables = ARRAY['package','link'] WHERE id = 'wl_invite';
UPDATE public.email_templates SET variables = ARRAY['name','summary','items_html','link'] WHERE id = 'reminder_digest';
UPDATE public.email_templates SET variables = ARRAY['name','percent','used','limit','link'] WHERE id = 'storage_alert';
UPDATE public.email_templates SET variables = ARRAY['name','title','message'] WHERE id = 'announcement';
