-- Nationwide Regional Ops RPCs + capabilities column on mn_live_facilities().
-- 1. us_facilities_compact() returns a single jsonb array of all 6,330+ geocoded
--    hospitals with capabilities and latest capacity signal, avoiding PostgREST's
--    1,000-row cap in a single fast round-trip.
-- 2. us_live_patients() mirrors mn_live_patients() without the MN bounding box.
-- 3. mn_live_facilities() adds capabilities text[] so the MN tab can color and
--    filter Level 1-4 trauma, burn, and community ED hospitals.

create or replace function public.us_facilities_compact()
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select coalesce(
    jsonb_agg(
      jsonb_strip_nulls(
        jsonb_build_object(
          'id', h.id,
          'n', h.name,
          'c', h.city,
          's', h.state,
          'lat', round(st_y(h.location::geometry)::numeric, 4),
          'lng', round(st_x(h.location::geometry)::numeric, 4),
          'bt', h.beds_total,
          'bb', h.beds_burn,
          'ht', h.hospital_type,
          'vs', h.verified_source,
          'ba', latest.beds_available,
          'cs', latest.source,
          'caps', coalesce(cap.tags, '[]'::jsonb)
        )
      )
      order by h.state, h.name
    ),
    '[]'::jsonb
  )
  from public.hospitals h
  left join lateral (
    select cs.beds_available, cs.source
    from public.capacity_signals cs
    where cs.hospital_id = h.id
      and cs.expires_at > now()
    order by cs.observed_at desc
    limit 1
  ) latest on true
  left join lateral (
    select jsonb_agg(hc.capability_tag order by hc.capability_tag) as tags
    from public.hospital_capabilities hc
    where hc.hospital_id = h.id
  ) cap on true
  where h.location is not null;
$$;

grant execute on function public.us_facilities_compact() to anon, authenticated, service_role;

create or replace function public.us_live_patients()
returns table (
  case_id uuid,
  lat double precision,
  lng double precision,
  status text,
  recommended_hospital_id uuid,
  selected_hospital_id uuid,
  confirmed_transport_mode text,
  physician_id uuid,
  tbsa_percent numeric,
  mechanism text,
  additional_mechanisms text[],
  age_years int,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    c.id,
    st_y(c.patient_location::geometry)::double precision as lat,
    st_x(c.patient_location::geometry)::double precision as lng,
    c.status,
    c.recommended_hospital_id,
    c.selected_hospital_id,
    c.confirmed_transport_mode,
    c.physician_id,
    c.tbsa_percent,
    c.mechanism,
    coalesce(c.additional_mechanisms, '{}'::text[]),
    c.age_years,
    c.created_at
  from public.cases c
  where c.status in ('intake', 'routed')
    and c.patient_location is not null;
$$;

grant execute on function public.us_live_patients() to anon, authenticated, service_role;

drop function if exists public.mn_live_facilities();

create or replace function public.mn_live_facilities()
returns table (
  hospital_id uuid,
  name text,
  city text,
  state text,
  lat double precision,
  lng double precision,
  verified_source text,
  beds_total int,
  beds_burn int,
  beds_available int,
  capacity_source text,
  signal_at timestamptz,
  capabilities text[]
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    h.id,
    h.name,
    h.city,
    h.state,
    st_y(h.location::geometry)::double precision as lat,
    st_x(h.location::geometry)::double precision as lng,
    h.verified_source,
    h.beds_total,
    h.beds_burn,
    latest.beds_available,
    latest.source as capacity_source,
    latest.observed_at,
    coalesce(cap.tags, array[]::text[]) as capabilities
  from public.hospitals h
  left join lateral (
    select cs.beds_available, cs.source, cs.observed_at
    from public.capacity_signals cs
    where cs.hospital_id = h.id
      and cs.expires_at > now()
    order by cs.observed_at desc
    limit 1
  ) latest on true
  left join lateral (
    select array_agg(hc.capability_tag order by hc.capability_tag) as tags
    from public.hospital_capabilities hc
    where hc.hospital_id = h.id
  ) cap on true
  where h.state = 'MN' and h.location is not null;
$$;

grant execute on function public.mn_live_facilities() to anon, authenticated, service_role;
