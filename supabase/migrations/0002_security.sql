-- Access model:
--   chronomove_app     the server's login role: sign-in and the built-in benchmark.
--   chronomove_member  no login. The server switches to it (SET LOCAL ROLE) for every query made for a signed-in user, and
--                      row-level security limits it to that person's own rows and the benchmark samples.
--   anon, authenticated  Supabase's browser roles get nothing here.
do $$ begin
  if not exists (select from pg_roles where rolname = 'chronomove_member') then create role chronomove_member nologin; end if;
  if not exists (select from pg_roles where rolname = 'chronomove_app') then create role chronomove_app login noinherit; end if;
end $$;
grant chronomove_member to chronomove_app;

revoke all on schema chronomove, chronomove_private from public;
grant usage on schema chronomove, chronomove_private to chronomove_app, chronomove_member;
grant usage on schema extensions to chronomove_app, chronomove_member;

-- Who is asking. Both settings are made by the server, inside the transaction.
create function chronomove_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
create function chronomove_private.visit() returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('app.session_key', true), '')
$$;

-- The two rules behind every policy. Read: the benchmark samples, your own, and in the demo account only what this visitor
-- made. Write: your own, without the samples, and only with this visitor's mark on it.
create function chronomove_private.readable(p_owner uuid, p_session text, p_sample boolean) returns boolean language sql stable set search_path = '' as $$
  select chronomove_private.uid() is not null and (p_sample or (p_owner = chronomove_private.uid() and p_session is not distinct from chronomove_private.visit()))
$$;
create function chronomove_private.writable(p_owner uuid, p_session text, p_sample boolean) returns boolean language sql stable set search_path = '' as $$
  select p_owner = chronomove_private.uid() and not p_sample and p_session is not distinct from chronomove_private.visit()
$$;

-- For rows that belong to a parent. SECURITY DEFINER, so they do not run the parent's own policy again.
create function chronomove_private.may_read_area(p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from chronomove.study_areas a where a.id = p_area and chronomove_private.readable(a.owner_id, a.session_key, a.is_sample))
$$;
create function chronomove_private.may_write_area(p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from chronomove.study_areas a where a.id = p_area and chronomove_private.writable(a.owner_id, a.session_key, a.is_sample))
$$;
create function chronomove_private.may_read_trajectory(p_trajectory uuid, p_area uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from chronomove.trajectories t where t.id = p_trajectory and t.study_area_id = p_area and chronomove_private.readable(t.owner_id, t.session_key, t.is_sample))
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'chronomove' loop
    execute format('alter table chronomove.%I enable row level security', t);
    execute format('grant select, insert, update, delete on chronomove.%I to chronomove_app', t);
    execute format('create policy server_all on chronomove.%I for all to chronomove_app using (true) with check (true)', t);
  end loop;
end $$;
alter table chronomove_private.rate_limits enable row level security;

grant select, update (full_name, affiliation) on chronomove.profiles to chronomove_member;
create policy own_read on chronomove.profiles for select to chronomove_member using (id = (select chronomove_private.uid()));
-- The demo account is shared, so a visitor cannot rename it for the next one.
create policy own_update on chronomove.profiles for update to chronomove_member
  using (id = (select chronomove_private.uid()) and (select chronomove_private.visit()) is null) with check (id = (select chronomove_private.uid()));

-- Tables with an owner. is_sample is in no grant below, so only the server can set it.
do $$ declare t text; begin
  foreach t in array array['study_areas', 'trajectories', 'benchmark_runs', 'privacy_experiments'] loop
    execute format('grant select, delete on chronomove.%I to chronomove_member', t);
    execute format('create policy member_read on chronomove.%I for select to chronomove_member using (chronomove_private.readable(owner_id, session_key, is_sample))', t);
    execute format('create policy own_delete on chronomove.%I for delete to chronomove_member using (chronomove_private.writable(owner_id, session_key, is_sample))', t);
  end loop;
end $$;

grant insert (id, owner_id, name, city_code, description, center_lat, center_lng, zoom_level, session_key), update (name, description, center_lat, center_lng, zoom_level) on chronomove.study_areas to chronomove_member;
create policy own_insert on chronomove.study_areas for insert to chronomove_member with check (chronomove_private.writable(owner_id, session_key, is_sample));
create policy own_update on chronomove.study_areas for update to chronomove_member
  using (chronomove_private.writable(owner_id, session_key, is_sample)) with check (chronomove_private.writable(owner_id, session_key, is_sample));

-- Someone may put a trajectory of their own into a sample area. What follows from the points is not in the grant: the trigger
-- writes it. SIMULATED is reserved for the benchmark, so an upload cannot pass for one of its trajectories.
grant insert (id, owner_id, study_area_id, agent_label, title, source, primary_mode, points_json, session_key), update (agent_label, title) on chronomove.trajectories to chronomove_member;
create policy own_insert on chronomove.trajectories for insert to chronomove_member
  with check (chronomove_private.writable(owner_id, session_key, is_sample) and source = 'UPLOADED' and chronomove_private.may_read_area(study_area_id));
create policy own_update on chronomove.trajectories for update to chronomove_member
  using (chronomove_private.writable(owner_id, session_key, is_sample)) with check (chronomove_private.writable(owner_id, session_key, is_sample));

grant insert (id, owner_id, study_area_id, trajectory_id, dropout_rate, dropout_pattern, seed, hidden_points, gaps, metrics_by_method, statistical_tests, session_key) on chronomove.benchmark_runs to chronomove_member;
create policy own_insert on chronomove.benchmark_runs for insert to chronomove_member
  with check (chronomove_private.writable(owner_id, session_key, is_sample) and chronomove_private.may_read_area(study_area_id) and chronomove_private.may_read_trajectory(trajectory_id, study_area_id));

grant insert (id, owner_id, study_area_id, epsilon, adaptive_mode, reidentification_risk_pct, utility_retention_pct, session_key) on chronomove.privacy_experiments to chronomove_member;
create policy own_insert on chronomove.privacy_experiments for insert to chronomove_member
  with check (chronomove_private.writable(owner_id, session_key, is_sample) and chronomove_private.may_read_area(study_area_id));

-- Places and streets belong to their area.
do $$ declare t text; begin
  foreach t in array array['spatial_pois', 'network_lines'] loop
    execute format('grant select, delete on chronomove.%I to chronomove_member', t);
    execute format('create policy member_read on chronomove.%I for select to chronomove_member using (chronomove_private.may_read_area(study_area_id))', t);
    execute format('create policy own_insert on chronomove.%I for insert to chronomove_member with check (chronomove_private.may_write_area(study_area_id))', t);
    execute format('create policy own_delete on chronomove.%I for delete to chronomove_member using (chronomove_private.may_write_area(study_area_id))', t);
  end loop;
end $$;
grant insert (id, study_area_id, key, name, category, landmark_salience_score, osm_ref, geom, zone_name, zone_polygon) on chronomove.spatial_pois to chronomove_member;
grant insert (id, study_area_id, key, profile, source, geom) on chronomove.network_lines to chronomove_member;

-- Counts one hit and says whether the caller is still within the limit.
create function chronomove_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  delete from chronomove_private.rate_limits where window_start < now() - interval '1 day';
  insert into chronomove_private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits <= p_limit;
$$;

-- Makes the profile on the first visit. Auth is shared with other apps, so there is no sign-up trigger.
create function chronomove_private.ensure_profile(p_user uuid, p_email text, p_name text) returns void
language sql security definer set search_path = '' as $$
  insert into chronomove.profiles (id, email, full_name)
  values (p_user, lower(p_email), left(coalesce(nullif(trim(p_name), ''), split_part(p_email, '@', 1)), 80))
  on conflict (id) do nothing;
$$;

-- Everyone who presses the demo button shares one account. Without this, a visitor could change its password or email and lock
-- out the next one.
create function chronomove_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'chronomove' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger chronomove_protect_demo_user before update on auth.users
  for each row execute function chronomove_private.protect_demo_user();

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema chronomove_private, chronomove from public;
grant execute on all functions in schema chronomove to chronomove_app, chronomove_member;
grant execute on function chronomove_private.uid(), chronomove_private.visit(), chronomove_private.readable(uuid, text, boolean), chronomove_private.writable(uuid, text, boolean),
  chronomove_private.may_read_area(uuid), chronomove_private.may_write_area(uuid), chronomove_private.may_read_trajectory(uuid, uuid) to chronomove_app, chronomove_member;
grant execute on function chronomove_private.hit_rate_limit(text, integer, integer), chronomove_private.ensure_profile(uuid, text, text) to chronomove_app;
grant usage on schema chronomove_private to supabase_auth_admin;
grant execute on function chronomove_private.protect_demo_user() to supabase_auth_admin;
