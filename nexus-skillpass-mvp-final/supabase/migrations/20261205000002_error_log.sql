-- SkillPass — error log and health check (improvement B6, docs/STATUS.md).
--
-- Error log: the app records every unexpected server or browser error, grouped by a fingerprint it computes
--   (where it happened, the error type and its message without ids, numbers or quoted values). Each group keeps
--   how many times it occurred, when it was first and last seen, hourly counts and its latest example (message,
--   stack, digest, path, release, browser), which the app strips of personal data before sending (e-mail
--   addresses, tokens, query strings, row values). A new group, or one that comes back after an admin marked
--   it resolved, notifies the AINDEV admins (at most once every 30 minutes; by e-mail too once e-mail notices
--   are on). Only admins read the log, through sp_admin_app_errors; nobody reads or writes the tables directly.
--   The server writes through sp_report_app_error, which, like sp_rate_limit, only answers a caller presenting
--   the server gate (platform_settings 'rate_limit_gate', derived from RATE_LIMIT_SECRET). Without that row
--   (local DEMO, a database without the secret) nothing is recorded there; the local DEMO writes to its own
--   embedded database directly.
--   Bounded: at most 60 new groups an hour (the rest are counted in one "too many different errors" group);
--   groups unseen for 90 days and hourly counts older than 30 days are deleted as new groups arrive.
-- Health: sp_health answers anyone with {ok: true}, so /api/health can prove the database answers.

create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique check (fingerprint ~ '^[0-9a-f]{64}$'),
  source text not null check (source in ('render', 'route', 'action', 'proxy', 'rpc', 'client')),
  route text not null default '' check (char_length(route) <= 200),
  name text not null default '' check (char_length(name) <= 120),
  message text not null default '' check (char_length(message) <= 600),
  stack text not null default '' check (char_length(stack) <= 4000),
  digest text not null default '' check (char_length(digest) <= 64),
  path text not null default '' check (char_length(path) <= 300),
  release text not null default '' check (char_length(release) <= 40),
  browser text not null default '' check (char_length(browser) <= 80),
  occurrences integer not null check (occurrences > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  reopened_at timestamptz
);
create index app_errors_last_seen_idx on public.app_errors(last_seen_at desc);
create index app_errors_first_seen_idx on public.app_errors(first_seen_at desc);

-- Occurrences per error and UTC hour (the admin chart and "last 24 hours").
create table public.app_error_hours (
  error_id uuid not null references public.app_errors(id) on delete cascade,
  hour timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (error_id, hour)
);
create index app_error_hours_hour_idx on public.app_error_hours(hour);

alter table public.app_errors enable row level security;
alter table public.app_error_hours enable row level security;
revoke all on public.app_errors, public.app_error_hours from public, anon, authenticated;

-- Records one report (count = occurrences it stands for, 1 to 10000). Internal: callers go through
-- sp_report_app_error (the server gate) or, in the local DEMO, run it as the database owner.
create function public.sp_record_app_error(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_fp text := p ->> 'fingerprint';
  v_source text := p ->> 'source';
  v_count integer := 1;
  v_overflow constant text := repeat('f', 64);
  v_hour timestamptz := date_trunc('hour', now(), 'UTC');
  v_row public.app_errors;
  v_new boolean := false;
  v_reopened boolean := false;
  v_notice timestamptz;
begin
  if jsonb_typeof(p) is distinct from 'object' then perform public.sp_raise('invalid_data', 'p'); end if;
  if v_fp is null or v_fp !~ '^[0-9a-f]{64}$' then perform public.sp_raise('invalid_data', 'fingerprint'); end if;
  if v_source is null or v_source not in ('render', 'route', 'action', 'proxy', 'rpc', 'client') then
    perform public.sp_raise('invalid_data', 'source');
  end if;
  if p ? 'count' then
    if jsonb_typeof(p -> 'count') is distinct from 'number' or (p ->> 'count') !~ '^[0-9]{1,5}$' or (p ->> 'count')::int not between 1 and 10000 then
      perform public.sp_raise('invalid_data', 'count');
    end if;
    v_count := (p ->> 'count')::int;
  end if;

  select * into v_row from public.app_errors where fingerprint = v_fp for update;
  if not found then
    -- A broken release or a flood of browser reports: past 60 new groups an hour, count them all in one.
    if v_fp <> v_overflow and (select count(*) from public.app_errors where first_seen_at > now() - interval '1 hour') >= 60 then
      v_fp := v_overflow;
      select * into v_row from public.app_errors where fingerprint = v_fp for update;
    end if;
  end if;

  if v_row.id is null then
    begin
      insert into public.app_errors(fingerprint, source, route, name, message, stack, digest, path, release, browser, occurrences)
      values (v_fp, v_source,
        case when v_fp = v_overflow then '' else left(coalesce(p ->> 'route', ''), 200) end,
        case when v_fp = v_overflow then 'TooManyErrors' else left(coalesce(p ->> 'name', ''), 120) end,
        case when v_fp = v_overflow then 'More than 60 different errors in one hour; the rest are counted here.'
             else left(coalesce(p ->> 'message', ''), 600) end,
        case when v_fp = v_overflow then '' else left(coalesce(p ->> 'stack', ''), 4000) end,
        left(coalesce(p ->> 'digest', ''), 64), left(coalesce(p ->> 'path', ''), 300),
        left(coalesce(p ->> 'release', ''), 40), left(coalesce(p ->> 'browser', ''), 80), v_count)
      returning * into v_row;
      v_new := true;
    exception when unique_violation then
      -- Another instance recorded the same new error a moment ago.
      select * into v_row from public.app_errors where fingerprint = v_fp for update;
    end;
  end if;

  if not v_new then
    v_reopened := v_row.resolved_at is not null;
    update public.app_errors set
      occurrences = least(occurrences::bigint + v_count, 2147483647)::int,
      last_seen_at = now(),
      message = case when v_fp = v_overflow then message else left(coalesce(p ->> 'message', message), 600) end,
      stack = case when v_fp = v_overflow then stack else left(coalesce(p ->> 'stack', stack), 4000) end,
      digest = left(coalesce(p ->> 'digest', digest), 64),
      path = left(coalesce(p ->> 'path', path), 300),
      release = left(coalesce(p ->> 'release', release), 40),
      browser = left(coalesce(p ->> 'browser', browser), 80),
      resolved_at = null, resolved_by = null,
      reopened_at = case when v_reopened then now() else reopened_at end
    where id = v_row.id
    returning * into v_row;
  end if;

  insert into public.app_error_hours(error_id, hour, hits) values (v_row.id, v_hour, v_count)
  on conflict (error_id, hour) do update set hits = least(public.app_error_hours.hits::bigint + excluded.hits, 2147483647)::int;

  if v_new then
    delete from public.app_errors where last_seen_at < now() - interval '90 days';
    delete from public.app_error_hours where hour < now() - interval '30 days';
  end if;

  -- AINDEV hears about new and returning errors, at most once every 30 minutes (the page lists them all).
  if v_new or v_reopened then
    v_notice := (select (value #>> '{}')::timestamptz from public.platform_settings where key = 'app_error_notice_at');
    if v_notice is null or v_notice < now() - interval '30 minutes' then
      insert into public.platform_settings(key, value, updated_at) values ('app_error_notice_at', to_jsonb(now()), now())
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
      insert into public.notifications(user_id, kind, params, link)
      select pr.id, 'app_error',
        jsonb_build_object('name', left(coalesce(nullif(v_row.name, ''), 'Error'), 80), 'route', left(coalesce(nullif(v_row.route, ''), '/'), 120)),
        '/admin/errors'
      from public.profiles pr where pr.role = 'admin' and pr.deleted_at is null;
    end if;
  end if;

  return jsonb_build_object('id', v_row.id, 'new', v_new, 'reopened', v_reopened);
end $$;

-- The server's entry point: the same gate as sp_rate_limit (20261104000001).
create function public.sp_report_app_error(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_gate text := (select value #>> '{}' from public.platform_settings where key = 'rate_limit_gate');
begin
  if v_gate is null or v_gate !~ '^[0-9a-f]{64}$' or jsonb_typeof(p -> 'gate') is distinct from 'string'
     or encode(sha256(convert_to(p ->> 'gate', 'UTF8')), 'hex') <> v_gate then
    perform public.sp_raise('error_log_unavailable');
  end if;
  return public.sp_record_app_error(p - 'gate');
end $$;

-- AINDEV's view: summary, occurrences per hour (last 24 h) and up to 100 groups.
-- p = {status: 'open' (default) | 'resolved' | 'all', q: text to find (message, type, route, path) or an exact digest,
--      limit: 0 to 100 groups (default 100; 0 for the summary alone)}.
create function public.sp_admin_app_errors(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_status text := coalesce(nullif(p ->> 'status', ''), 'open');
  v_q text := lower(left(btrim(coalesce(p ->> 'q', '')), 100));
  v_hour timestamptz := date_trunc('hour', now(), 'UTC');
  v_limit integer := 100;
begin
  if not public.sp_is_admin() then perform public.sp_forbidden('admin_only'); end if;
  if v_status not in ('open', 'resolved', 'all') then perform public.sp_raise('invalid_field', 'status'); end if;
  if p ? 'limit' then
    if jsonb_typeof(p -> 'limit') is distinct from 'number' or (p ->> 'limit') !~ '^[0-9]{1,3}$' or (p ->> 'limit')::int > 100 then
      perform public.sp_raise('invalid_field', 'limit');
    end if;
    v_limit := (p ->> 'limit')::int;
  end if;
  return jsonb_build_object(
    'summary', jsonb_build_object(
      'open', (select count(*) from public.app_errors where resolved_at is null),
      'resolved', (select count(*) from public.app_errors where resolved_at is not null),
      'new_7d', (select count(*) from public.app_errors where first_seen_at > now() - interval '7 days'),
      'occurrences_24h', (select coalesce(sum(hits), 0) from public.app_error_hours where hour > v_hour - interval '24 hours'),
      'last_seen_at', (select max(last_seen_at) from public.app_errors)),
    'hourly', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', g.h, 'hits', coalesce(x.hits, 0)) order by g.h), '[]'::jsonb)
      from generate_series(v_hour - interval '23 hours', v_hour, interval '1 hour') as g(h)
      left join (select hour, sum(hits)::int as hits from public.app_error_hours where hour > v_hour - interval '24 hours' group by hour) x
        on x.hour = g.h),
    'errors', (
      select coalesce(jsonb_agg(s.item order by s.last_seen_at desc), '[]'::jsonb)
      from (
        select e.last_seen_at, jsonb_build_object(
          'id', e.id, 'source', e.source, 'route', e.route, 'name', e.name, 'message', e.message, 'stack', e.stack,
          'digest', e.digest, 'path', e.path, 'release', e.release, 'browser', e.browser, 'occurrences', e.occurrences,
          'first_seen_at', e.first_seen_at, 'last_seen_at', e.last_seen_at, 'resolved_at', e.resolved_at,
          'reopened_at', e.reopened_at, 'resolved_by', (select pr.full_name from public.profiles pr where pr.id = e.resolved_by),
          'hits_24h', (select coalesce(sum(h.hits), 0) from public.app_error_hours h where h.error_id = e.id and h.hour > v_hour - interval '24 hours')
        ) as item
        from public.app_errors e
        where (v_status = 'all' or (v_status = 'open') = (e.resolved_at is null))
          and (v_q = '' or lower(e.digest) = v_q
               or strpos(lower(e.message || ' ' || e.name || ' ' || e.route || ' ' || e.path), v_q) > 0)
        order by e.last_seen_at desc
        limit v_limit
      ) s)
  );
end $$;

-- Marks one group (p.id) or every open group (p.all = true) as resolved, or reopens one (p.resolved = false).
create function public.sp_admin_resolve_app_error(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_resolved boolean := true;
  v_id uuid;
  v_n integer;
begin
  if not public.sp_is_admin() then perform public.sp_forbidden('admin_only'); end if;
  if p ? 'resolved' then
    if jsonb_typeof(p -> 'resolved') is distinct from 'boolean' then perform public.sp_raise('invalid_field', 'resolved'); end if;
    v_resolved := (p ->> 'resolved')::boolean;
  end if;
  if coalesce(p ->> 'all', '') = 'true' then
    if not v_resolved then perform public.sp_raise('invalid_field', 'all'); end if;
    update public.app_errors set resolved_at = now(), resolved_by = auth.uid() where resolved_at is null;
    get diagnostics v_n = row_count;
    insert into public.audit_logs(actor_id, action, entity_type, after) values (auth.uid(), 'app_errors_resolved_all', 'app_error', jsonb_build_object('count', v_n));
    return jsonb_build_object('resolved', v_n);
  end if;
  if coalesce(p ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform public.sp_raise('invalid_field', 'id');
  end if;
  v_id := (p ->> 'id')::uuid;
  update public.app_errors set resolved_at = case when v_resolved then now() end, resolved_by = case when v_resolved then auth.uid() end
  where id = v_id and (resolved_at is null) = v_resolved;
  get diagnostics v_n = row_count;
  if v_n = 0 and not exists(select 1 from public.app_errors where id = v_id) then perform public.sp_raise('not_found'); end if;
  if v_n > 0 then
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, before, after)
    values (auth.uid(), case when v_resolved then 'app_error_resolved' else 'app_error_reopened' end, 'app_error', v_id,
      jsonb_build_object('resolved', not v_resolved), jsonb_build_object('resolved', v_resolved));
  end if;
  return jsonb_build_object('id', v_id, 'resolved', v_resolved);
end $$;

-- Liveness for /api/health: proves the API and the database answer. Says nothing else.
create function public.sp_health(p jsonb default '{}'::jsonb) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select jsonb_build_object('ok', true)
$$;

-- Error alerts reach the admins by e-mail too once e-mail notices are on (20261114000001; only 'app_error' is new).
create or replace function public.sp_queue_notification_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if new.kind in ('application_received', 'application_shortlisted', 'application_rejected', 'challenge_assigned',
        'validation_requested', 'validation_completed', 'credential_issued', 'credential_revoked', 'challenge_invitation',
        'organization_membership', 'organization_status', 'assignment_ended', 'university_request',
        'university_membership_approved', 'university_membership_rejected', 'university_membership_removed', 'app_error')
       and public.sp_email_active() then
      insert into public.email_outbox(user_id, notification_id, kind, params, link)
      values (new.user_id, new.id, new.kind, new.params, new.link);
    end if;
  exception when others then
    raise warning 'sp_queue_notification_email: %', sqlerrm;
  end;
  return new;
end $$;

-- Supabase grants new functions to the API roles by default: the recorder stays internal, the gated entry
-- point and the health check are open, the admin view only to signed-in users (it checks for an admin).
revoke all on function public.sp_record_app_error(jsonb), public.sp_report_app_error(jsonb), public.sp_admin_app_errors(jsonb),
  public.sp_admin_resolve_app_error(jsonb), public.sp_health(jsonb)
  from public, anon, authenticated;
grant execute on function public.sp_report_app_error(jsonb), public.sp_health(jsonb) to anon, authenticated;
grant execute on function public.sp_admin_app_errors(jsonb), public.sp_admin_resolve_app_error(jsonb) to authenticated;
