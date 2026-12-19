-- In-app advertising (client list 2026-12-19, item 33), ported from Legacy
-- Parenting: sponsor banners run from Admin → Advertising.
--
-- Privacy: the member agreement promises that account details, usage logs and
-- metadata never go to advertisers. So nothing here can point at a person:
-- ad_events holds a one-way hash of a random per-tab id, the placement and
-- the kind of device. No user id, email, IP address, browser string or page
-- address is stored, and a banner is never chosen from what someone keeps in
-- their vault.
--
-- All three tables are server-only (RLS on, no policies). The site reads and
-- reports through routes/sponsors.ts; the admin portal through
-- routes/adminAdvertising.ts. Settings live in admin_settings 'advertising'.

CREATE TABLE IF NOT EXISTS public.advertisers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('prospect', 'active', 'paused', 'archived')),
  website       TEXT,
  contact_name  TEXT,
  contact_email TEXT,
  notes         TEXT NOT NULL DEFAULT '',
  created_by    UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by    UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_id        UUID NOT NULL REFERENCES public.advertisers(id),
  name                 TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'completed', 'archived')),
  enabled              BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at            TIMESTAMPTZ NOT NULL,
  ends_at              TIMESTAMPTZ NOT NULL,
  placements           TEXT[] NOT NULL DEFAULT '{}',
  priority             INTEGER NOT NULL DEFAULT 0,
  rotation_weight      INTEGER NOT NULL DEFAULT 1 CHECK (rotation_weight BETWEEN 1 AND 20),
  headline             TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  call_to_action       TEXT NOT NULL DEFAULT 'Learn more',
  sponsor_label        TEXT NOT NULL DEFAULT '',
  destination_url      TEXT NOT NULL,
  alt_text             TEXT NOT NULL,
  desktop_image        TEXT,
  mobile_image         TEXT,
  impression_goal      INTEGER,
  contract_value_cents INTEGER,
  created_by           UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by           UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at           TIMESTAMPTZ,
  CONSTRAINT ad_campaigns_window CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS ad_campaigns_live_idx ON public.ad_campaigns (status, enabled, ends_at);

CREATE TABLE IF NOT EXISTS public.ad_events (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign_id  UUID NOT NULL REFERENCES public.ad_campaigns(id),
  event_type   TEXT NOT NULL CHECK (event_type IN ('impression', 'click')),
  placement    TEXT NOT NULL,
  session_hash TEXT NOT NULL,
  device_type  TEXT NOT NULL CHECK (device_type IN ('desktop', 'tablet', 'mobile')),
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ad_events_campaign_idx ON public.ad_events (campaign_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ad_events_dedupe_idx ON public.ad_events (session_hash, campaign_id, occurred_at DESC);

ALTER TABLE public.advertisers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_events    ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.advertisers, public.ad_campaigns, public.ad_events FROM anon, authenticated;

-- Counts one view or click; TRUE when counted. The same tab on the same
-- banner within 30 seconds counts once, and one campaign takes at most 600
-- events a minute, so a script can't quickly fill the table.
CREATE OR REPLACE FUNCTION public.record_ad_event(p_campaign UUID, p_type TEXT, p_placement TEXT, p_session_hash TEXT, p_device TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_session_hash || p_campaign::text || p_placement || p_type));
  IF EXISTS (SELECT 1 FROM public.ad_events
              WHERE session_hash = p_session_hash AND campaign_id = p_campaign AND placement = p_placement
                AND event_type = p_type AND occurred_at > NOW() - INTERVAL '30 seconds') THEN
    RETURN FALSE;
  END IF;
  IF (SELECT COUNT(*) FROM public.ad_events
       WHERE campaign_id = p_campaign AND occurred_at > NOW() - INTERVAL '1 minute') >= 600 THEN
    RETURN FALSE;
  END IF;
  INSERT INTO public.ad_events (campaign_id, event_type, placement, session_hash, device_type)
  VALUES (p_campaign, p_type, p_placement, p_session_hash, p_device);
  RETURN TRUE;
END; $$;

-- Views, clicks and distinct visitors: one row per campaign and placement,
-- one per campaign (placement NULL), and the grand total (both NULL).
CREATE OR REPLACE FUNCTION public.ad_metrics()
RETURNS TABLE (campaign_id UUID, placement TEXT, impressions BIGINT, clicks BIGINT, reach BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.campaign_id, e.placement,
         COUNT(*) FILTER (WHERE e.event_type = 'impression'),
         COUNT(*) FILTER (WHERE e.event_type = 'click'),
         COUNT(DISTINCT e.session_hash) FILTER (WHERE e.event_type = 'impression')
    FROM public.ad_events e
   GROUP BY GROUPING SETS ((e.campaign_id, e.placement), (e.campaign_id), ());
$$;

REVOKE ALL ON FUNCTION public.record_ad_event(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ad_metrics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ad_event(UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.ad_metrics() TO service_role;

-- Banner images. Public to read (they are adverts); only the server can hand
-- out an upload link, so this bucket has no storage policies.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sponsor-images', 'sponsor-images', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = TRUE, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
