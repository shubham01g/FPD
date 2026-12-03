-- Admin → Reports & Downloads › Download History (client change list
-- 2026-12-03, item 10; matches the Figma design's history tab).
--
-- One row per report an admin generated: which report, format, row count,
-- date range, who and when. The file itself is never stored — it is built in
-- the admin's browser from live data, and "Download again" rebuilds it.
-- Read and written only by the server (service role); no member access.

CREATE TABLE IF NOT EXISTS public.report_downloads (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id    TEXT NOT NULL,
  report_name  TEXT NOT NULL,
  format       TEXT NOT NULL CHECK (format IN ('CSV', 'JSON', 'XLSX')),
  date_range   TEXT,
  row_count    INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  size_bytes   BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
  -- Kept as text too, so the history still says who after an admin is deleted.
  admin_id     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  admin_email  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS report_downloads_created_at_idx ON public.report_downloads (created_at DESC);

ALTER TABLE public.report_downloads ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (the admin API) reads or writes it.
REVOKE ALL ON public.report_downloads FROM anon, authenticated;
