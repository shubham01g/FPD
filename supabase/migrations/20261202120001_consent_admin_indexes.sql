-- Admin → Compliance & Consents lists each consent table newest first
-- (supabase/functions/server/routes/adminCompliance.ts). These indexes keep
-- that ordering cheap as the tables grow. No schema or RLS change.

create index if not exists legal_consents_accepted_at_idx
  on public.legal_consents (accepted_at desc);

create index if not exists vital_clone_consents_accepted_at_idx
  on public.vital_clone_consents (accepted_at desc);

create index if not exists billing_consents_created_at_idx
  on public.billing_consents (created_at desc);

create index if not exists wg_waivers_signed_at_idx
  on public.wg_waivers (signed_at desc) where status = 'signed';
