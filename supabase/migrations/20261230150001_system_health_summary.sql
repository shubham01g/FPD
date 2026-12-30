-- System Health read every check of the last 90 days, 1000 rows at a time
-- (17 s after two weeks, and growing). The database now does the counting.

-- One row per service and day, plus the raw checks of the last 24 hours.
CREATE OR REPLACE FUNCTION public.system_health_overview_data()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'daily', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('service_id', d.service_id, 'day', d.day, 'checks', d.checks, 'counted', d.counted, 'up', d.up))
      FROM (
        SELECT service_id, (checked_at AT TIME ZONE 'UTC')::date AS day, count(*) AS checks,
               count(*) FILTER (WHERE status <> 'unconfigured') AS counted,
               count(*) FILTER (WHERE status IN ('operational','degraded')) AS up
        FROM public.system_health_checks
        WHERE checked_at >= NOW() - INTERVAL '90 days'
        GROUP BY 1, 2
      ) d), '[]'::jsonb),
    'last24', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('service_id', c.service_id, 'status', c.status, 'latency_ms', c.latency_ms, 'checked_at', c.checked_at) ORDER BY c.checked_at, c.id)
      FROM public.system_health_checks c
      WHERE c.checked_at >= NOW() - INTERVAL '24 hours'), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.system_health_overview_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_health_overview_data() TO service_role;

-- Response times: per time slot, per service and in total.
CREATE OR REPLACE FUNCTION public.system_health_performance_data(p_hours INTEGER, p_bucket_seconds INTEGER)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    SELECT service_id, status, latency_ms,
           to_timestamp(floor(extract(epoch FROM checked_at) / p_bucket_seconds) * p_bucket_seconds) AS slot
    FROM public.system_health_checks
    WHERE checked_at >= NOW() - make_interval(hours => p_hours)
      AND status <> 'unconfigured' AND service_id <> 'server'
  ), g AS (
    SELECT slot, service_id, grouping(slot, service_id) AS lvl, count(*) AS checks,
           count(*) FILTER (WHERE status = 'outage') AS errors,
           count(*) FILTER (WHERE status = 'degraded') AS slow,
           percentile_disc(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY latency_ms) AS p
    FROM c GROUP BY GROUPING SETS ((slot), (service_id), ())
  )
  SELECT jsonb_build_object(
    'series',   COALESCE(jsonb_agg(jsonb_build_object('at', slot, 'p50', p[1], 'p95', p[2], 'p99', p[3], 'checks', checks, 'errors', errors) ORDER BY slot) FILTER (WHERE lvl = 1), '[]'::jsonb),
    'services', COALESCE(jsonb_agg(jsonb_build_object('id', service_id, 'p50', p[1], 'p95', p[2], 'p99', p[3], 'checks', checks, 'errors', errors)) FILTER (WHERE lvl = 2), '[]'::jsonb),
    'totals',   (jsonb_agg(jsonb_build_object('p50', p[1], 'p95', p[2], 'p99', p[3], 'checks', checks, 'errors', errors, 'slow', slow)) FILTER (WHERE lvl = 3)) -> 0
  ) FROM g;
$$;
REVOKE ALL ON FUNCTION public.system_health_performance_data(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_health_performance_data(INTEGER, INTEGER) TO service_role;

-- Written in 20260923120001 but missing in production: one default crypto processor.
CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_processor_single_default
  ON public.crypto_processor_configs ((is_default)) WHERE is_default;
