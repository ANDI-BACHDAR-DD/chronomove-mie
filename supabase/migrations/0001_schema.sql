-- ChronoMove lives in its own two schemas, so it can share a Supabase project with other apps.
--   chronomove          what the app reads and writes
--   chronomove_private  helpers and server-only data
create extension if not exists postgis with schema extensions;
create schema chronomove;
create schema chronomove_private;

create table chronomove.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null check (length(full_name) between 1 and 80),
  affiliation text check (length(affiliation) between 2 and 120),
  created_at  timestamptz not null default now()
);

-- Three columns come back in every table a person owns:
--   owner_id     whose it is
--   is_sample    part of the built-in benchmark: everyone who is signed in may read it, nobody may change it
--   session_key  which visitor of the shared demo account made it. Null for everyone else.

create table chronomove.study_areas (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references chronomove.profiles (id) on delete cascade,
  name            text not null check (length(name) between 2 and 120),
  city_code       text not null check (city_code in ('ZRH', 'JOG')),
  description     text not null default '' check (length(description) <= 600),
  center_lat      double precision not null check (center_lat between -90 and 90),
  center_lng      double precision not null check (center_lng between -180 and 180),
  zoom_level      double precision not null default 12 check (zoom_level between 0 and 22),
  -- Which build of the benchmark dataset the samples come from. The seeder replaces older ones.
  dataset_version integer check (dataset_version > 0),
  is_sample       boolean not null default false,
  session_key     text check (length(session_key) between 1 and 80),
  created_at      timestamptz not null default now(),
  check (not (is_sample and session_key is not null)),
  check (is_sample = (dataset_version is not null))
);
create unique index study_areas_one_sample_per_city on chronomove.study_areas (city_code) where is_sample;
create index study_areas_owner on chronomove.study_areas (owner_id);

create table chronomove.spatial_pois (
  id                      uuid primary key default gen_random_uuid(),
  study_area_id           uuid not null references chronomove.study_areas (id) on delete cascade,
  key                     text not null check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(key) <= 60),
  name                    text not null check (length(name) between 1 and 160),
  category                text not null check (category in ('HOME', 'WORK_EDU', 'TRANSIT_HUB', 'RECREATION', 'LANDMARK')),
  -- How well known the place is, from 0 to 1. Derived from OpenStreetMap data, see src/lib/dataset/source.ts.
  landmark_salience_score double precision not null default 0 check (landmark_salience_score between 0 and 1),
  osm_ref                 text check (osm_ref ~ '^(node|way|relation)/[0-9]+$'),
  geom                    extensions.geometry(Point, 4326) not null,
  zone_name               text check (length(zone_name) between 1 and 120),
  zone_polygon            extensions.geometry(Polygon, 4326) check (extensions.st_isvalid(zone_polygon)),
  unique (study_area_id, key),
  check ((zone_name is null) = (zone_polygon is null))
);
create index spatial_pois_geom on chronomove.spatial_pois using gist (geom);
create index spatial_pois_zone on chronomove.spatial_pois using gist (zone_polygon);

-- The streets, paths and rails that map matching may use.
create table chronomove.network_lines (
  id            uuid primary key default gen_random_uuid(),
  study_area_id uuid not null references chronomove.study_areas (id) on delete cascade,
  key           text not null check (length(key) between 1 and 60),
  profile       text not null check (profile in ('foot', 'bike', 'car', 'tram')),
  source        text not null check (length(source) between 1 and 200),
  geom          extensions.geometry(LineString, 4326) not null,
  length_m      double precision generated always as (extensions.st_length(geom::extensions.geography)) stored,
  unique (study_area_id, key)
);
create index network_lines_geom on chronomove.network_lines using gist (geom);

create table chronomove.trajectories (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references chronomove.profiles (id) on delete cascade,
  study_area_id    uuid not null references chronomove.study_areas (id) on delete cascade,
  agent_label      text not null check (length(agent_label) between 1 and 60),
  title            text not null check (length(title) between 1 and 160),
  source           text not null check (source in ('SIMULATED', 'UPLOADED')),
  primary_mode     text not null check (primary_mode in ('WALK', 'BIKE', 'RAIL_TRANSIT', 'CAR', 'MOTORCYCLE', 'TRAIL_RUN')),
  -- [{ seq, lat, lng, ele, timestamp, speed_ms, mode }], in order of time. The five columns below follow from it.
  points_json      jsonb not null check (octet_length(points_json::text) <= 6000000),
  point_count      integer not null,
  total_distance_m double precision not null,
  duration_seconds integer not null,
  started_at       timestamptz not null,
  route_geom       extensions.geometry(LineStringZ, 4326) not null,
  is_sample        boolean not null default false,
  session_key      text check (length(session_key) between 1 and 80),
  created_at       timestamptz not null default now(),
  check (not (is_sample and session_key is not null))
);
create index trajectories_area on chronomove.trajectories (study_area_id, agent_label);
create index trajectories_owner on chronomove.trajectories (owner_id);
create index trajectories_geom on chronomove.trajectories using gist (route_geom);

-- Checks the points and works out everything that follows from them, so a count, a length or a line can never disagree with
-- the points themselves.
create function chronomove_private.compile_trajectory() returns trigger
language plpgsql set search_path = '' as $$
declare
  bad text;
begin
  if jsonb_typeof(new.points_json) <> 'array' or jsonb_array_length(new.points_json) not between 2 and 20000 then
    raise exception 'A trajectory needs 2 to 20,000 points' using errcode = 'check_violation';
  end if;
  with p as (
    select ord, (v ->> 'seq')::int seq, (v ->> 'lat')::float8 lat, (v ->> 'lng')::float8 lng, coalesce((v ->> 'ele')::float8, 0) ele,
           (v ->> 'timestamp')::timestamptz at, v ->> 'mode' mode
    from jsonb_array_elements(new.points_json) with ordinality as e(v, ord)
  ), q as (
    select *, lag(at) over (order by ord) before from p
  )
  select count(*), min(at), extract(epoch from max(at) - min(at))::int,
         extensions.st_setsrid(extensions.st_makeline(extensions.st_makepoint(lng, lat, ele) order by ord), 4326),
         case
           when count(*) filter (where seq is distinct from (ord - 1)::int) > 0 then 'numbered from 0 in order'
           when count(*) filter (where lat is null or lng is null or not (lat between -90 and 90 and lng between -180 and 180)) > 0 then 'on the globe'
           when count(*) filter (where at is null or at <= before) > 0 then 'in order of time, each later than the one before'
           when count(*) filter (where mode is null or mode not in ('STAY', 'WALK', 'BIKE', 'RAIL_TRANSIT', 'CAR', 'MOTORCYCLE', 'TRAIL_RUN')) > 0 then 'marked with a known mode'
         end
    into new.point_count, new.started_at, new.duration_seconds, new.route_geom, bad
  from q;
  if bad is not null then
    raise exception 'Points have to be %', bad using errcode = 'check_violation';
  end if;
  new.total_distance_m := extensions.st_length(new.route_geom::extensions.geography);
  return new;
end $$;
create trigger compile_trajectory before insert or update of points_json, point_count, total_distance_m, duration_seconds, started_at, route_geom
  on chronomove.trajectories for each row execute function chronomove_private.compile_trajectory();

-- Results are records of what was measured: they can be deleted, never edited.
create table chronomove.benchmark_runs (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references chronomove.profiles (id) on delete cascade,
  study_area_id     uuid not null references chronomove.study_areas (id) on delete cascade,
  trajectory_id     uuid not null references chronomove.trajectories (id) on delete cascade,
  dropout_rate      double precision not null check (dropout_rate > 0 and dropout_rate < 1),
  dropout_pattern   text not null check (dropout_pattern in ('RANDOM', 'BLACKOUT_BLOCKS')),
  -- Together with the trajectory, the rate and the pattern, the seed says exactly which points were hidden.
  seed              text not null check (length(seed) between 1 and 80),
  hidden_points     integer not null check (hidden_points > 0),
  gaps              integer not null check (gaps > 0),
  metrics_by_method jsonb not null check (metrics_by_method ?& array['LINEAR', 'NEAREST', 'MAP_MATCH', 'ACGI']),
  statistical_tests jsonb not null check (statistical_tests ?& array['LINEAR', 'NEAREST', 'MAP_MATCH']),
  is_sample         boolean not null default false,
  session_key       text check (length(session_key) between 1 and 80),
  created_at        timestamptz not null default now(),
  check (not (is_sample and session_key is not null))
);
create index benchmark_runs_trajectory on chronomove.benchmark_runs (trajectory_id, dropout_pattern, dropout_rate);
create index benchmark_runs_area on chronomove.benchmark_runs (study_area_id);
create index benchmark_runs_owner on chronomove.benchmark_runs (owner_id);

create table chronomove.privacy_experiments (
  id                       uuid primary key default gen_random_uuid(),
  owner_id                 uuid not null references chronomove.profiles (id) on delete cascade,
  study_area_id            uuid not null references chronomove.study_areas (id) on delete cascade,
  -- Privacy budget per metre.
  epsilon                  double precision not null check (epsilon between 0.0001 and 1),
  adaptive_mode            boolean not null,
  reidentification_risk_pct double precision not null check (reidentification_risk_pct between 0 and 100),
  utility_retention_pct    double precision not null check (utility_retention_pct between 0 and 100),
  is_sample                boolean not null default false,
  session_key              text check (length(session_key) between 1 and 80),
  created_at               timestamptz not null default now(),
  check (not (is_sample and session_key is not null))
);
create index privacy_experiments_area on chronomove.privacy_experiments (study_area_id);
create index privacy_experiments_owner on chronomove.privacy_experiments (owner_id);

create table chronomove_private.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);

-- Which known place a position belongs to: one within 60 m, else the zone it lies in, else the closest place or zone within
-- 400 m. No row means nowhere in particular.
create function chronomove.place_at(p_area uuid, p_position extensions.geometry) returns table (poi_id uuid, name text, category text, distance_m double precision)
language sql stable set search_path = '' as $$
  with near as (
    select p.id, p.name, p.category,
           extensions.st_distance(p.geom::extensions.geography, p_position::extensions.geography) as to_point,
           extensions.st_distance(p.zone_polygon::extensions.geography, p_position::extensions.geography) as to_zone
    from chronomove.spatial_pois p where p.study_area_id = p_area
  )
  select id, name, category, least(to_point, to_zone) from near
  where least(to_point, to_zone) <= 400
  order by case when to_point <= 60 then 0 when to_zone = 0 then 1 else 2 end, case when to_point <= 60 then to_point else least(to_point, to_zone) end, to_point
  limit 1
$$;

-- The stays marked in a trajectory, in order, with the place each belongs to.
create function chronomove.marked_stays(p_trajectory uuid)
returns table (from_seq integer, to_seq integer, starts_at timestamptz, ends_at timestamptz, lng double precision, lat double precision, place text, category text)
language sql stable set search_path = '' as $$
  with points as (
    select t.study_area_id, (v ->> 'seq')::int seq, (v ->> 'lat')::float8 lat, (v ->> 'lng')::float8 lng, (v ->> 'timestamp')::timestamptz at, v ->> 'mode' = 'STAY' as stays
    from chronomove.trajectories t, jsonb_array_elements(t.points_json) v where t.id = p_trajectory
  ), runs as (
    select *, seq - row_number() over (partition by stays order by seq) as run from points
  ), stays as (
    select study_area_id, min(seq) from_seq, max(seq) to_seq, min(at) starts_at, max(at) ends_at, avg(lng) lng, avg(lat) lat
    from runs where stays group by study_area_id, run
  )
  select s.from_seq, s.to_seq, s.starts_at, s.ends_at, s.lng, s.lat, p.name, p.category
  from stays s left join lateral chronomove.place_at(s.study_area_id, extensions.st_setsrid(extensions.st_makepoint(s.lng, s.lat), 4326)) p on true
  order by s.from_seq
$$;
