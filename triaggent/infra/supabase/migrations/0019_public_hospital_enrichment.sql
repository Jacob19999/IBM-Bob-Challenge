-- Nationwide public hospital enrichment (FEMA/HIFLD + CMS + FAA + MN MDH + NIRD)
-- 1. External source IDs & hospital type on public.hospitals
-- 2. Expanded trauma / ED / CAH capability tags on public.hospital_capabilities
-- 3. Tag-filtered find_hospitals_within_radius RPC so PostgREST's 1,000-row cap
--    never truncates Burn/L1 results when 6,000+ nationwide hospitals are present.

alter table public.hospitals
  add column if not exists cms_ccn text,
  add column if not exists hifld_id text,
  add column if not exists hospital_type text;

create unique index if not exists hospitals_cms_ccn_uidx
  on public.hospitals (cms_ccn) where cms_ccn is not null;

create unique index if not exists hospitals_hifld_id_uidx
  on public.hospitals (hifld_id) where hifld_id is not null;

alter table public.hospital_capabilities
  drop constraint if exists hospital_capabilities_tag_chk;

alter table public.hospital_capabilities
  add constraint hospital_capabilities_tag_chk
  check (capability_tag in (
    'aba_verified_burn',
    'pediatric_burn',
    'level_1_trauma',
    'level_2_trauma',
    'level_3_trauma',
    'level_4_trauma',
    'level_5_trauma',
    'pediatric_trauma_l1',
    'pediatric_trauma_l2',
    'pediatric_trauma_l3',
    'comprehensive_stroke',
    'primary_stroke',
    'stemi_receiving',
    'hems_landing_zone',
    'emergency_department',
    'critical_access'
  ));

-- Drop the 3-arg signature before creating the 4-arg version (with default null)
-- so PostgREST does not reject calls as an ambiguous overload.
drop function if exists public.find_hospitals_within_radius(double precision, double precision, double precision);

create or replace function public.find_hospitals_within_radius(
  origin_lat double precision,
  origin_lng double precision,
  radius_meters double precision,
  filter_tags text[] default null
) returns table (
  hospital_id uuid,
  name text,
  city text,
  state text,
  lat double precision,
  lng double precision,
  distance_meters double precision,
  capabilities text[]
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    h.id as hospital_id,
    h.name,
    h.city,
    h.state,
    st_y(h.location::geometry)::double precision as lat,
    st_x(h.location::geometry)::double precision as lng,
    st_distance(h.location, st_makepoint(origin_lng, origin_lat)::geography)::double precision as distance_meters,
    coalesce(array_agg(hc.capability_tag) filter (where hc.capability_tag is not null), array[]::text[]) as capabilities
  from public.hospitals h
  left join public.hospital_capabilities hc on hc.hospital_id = h.id
  where h.location is not null
    and st_dwithin(h.location, st_makepoint(origin_lng, origin_lat)::geography, radius_meters)
    and (
      filter_tags is null
      or cardinality(filter_tags) = 0
      or exists (
        select 1
        from public.hospital_capabilities hc2
        where hc2.hospital_id = h.id
          and hc2.capability_tag = any(filter_tags)
      )
    )
  group by h.id, h.name, h.city, h.state, h.location
  order by distance_meters asc;
$$;

grant execute on function public.find_hospitals_within_radius(double precision, double precision, double precision, text[])
  to anon, authenticated, service_role;
