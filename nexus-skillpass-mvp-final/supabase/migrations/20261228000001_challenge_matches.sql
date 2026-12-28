-- «Hay un reto que va contigo»: when a company opens its call, the students it suits hear of it (docs/STATUS.md, third innovation
-- after the review of December 2026). Until now each one had to come back and look, and a company waited to be found.
--   * It suits who has, verified or declared, at least half of what it asks for and 50 points or more of the compatibility
--     that the challenge page already shows («Eres compatible»). The rules are the same: sp_match is the calculation of
--     sp_match_score without its permission check, so there is only one.
--   * Once for each challenge, best match first and up to 20 people for each place (30 to 200): a company with three places
--     does not need five hundred candidates. Everybody still finds it in the list, with the same compatibility.
--   * Not to who said they are not available, already applied or turned these notices off (profiles.challenge_alerts).
--   * The company reads how many were told and how many of them applied, never who. AINDEV reads it for every call, and
--     which ones suit nobody yet: those are the students to look for.
--   * By e-mail too, but these can wait: sp_email_claim leaves them for the end, one a day for each person at most, and never
--     more than the room set for them, because confirming an account uses the same daily messages.
-- The table is closed to the API: every reading goes through the functions below.

alter table public.profiles add column challenge_alerts boolean not null default true;
-- When the students that suit it were told. Empty in the calls that opened before this existed.
alter table public.challenges add column matched_at timestamptz;

create table public.challenge_matches (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  told_at timestamptz not null default now(),
  primary key (challenge_id, student_id)
);
create index challenge_matches_student_idx on public.challenge_matches(student_id, told_at desc);
alter table public.challenge_matches enable row level security;
revoke all on public.challenge_matches from public, anon, authenticated;

create function public.sp_match(p_student uuid, p_challenge uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.profiles; c public.challenges; v_total int; v_credit numeric;
  v_skills numeric; v_interests numeric; v_career numeric; v_avail numeric; v_weekly numeric; v_comps jsonb;
begin
  select * into s from public.profiles where id = p_student and role = 'student';
  select * into c from public.challenges where id = p_challenge;
  if s.id is null or c.id is null then return null; end if;

  select count(*), coalesce(sum(case when vc.competency_id is not null then 1.0 when ds.competency_id is not null then 0.6 else 0 end), 0),
         coalesce(jsonb_agg(jsonb_build_object('competency_id', k.id, 'slug', k.slug, 'name_es', k.name_es, 'name_en', k.name_en,
           'required_level', cc.required_level,
           'source', case when vc.competency_id is not null then 'verified' when ds.competency_id is not null then 'declared' else 'missing' end)
           order by k.name_en), '[]'::jsonb)
    into v_total, v_credit, v_comps
  from public.challenge_competencies cc
  join public.competencies k on k.id = cc.competency_id
  left join public.student_verified_competencies vc on vc.competency_id = cc.competency_id and vc.student_id = p_student
  left join public.declared_skills ds on ds.competency_id = cc.competency_id and ds.student_id = p_student
  where cc.challenge_id = p_challenge;

  v_skills := case when v_total = 0 then 30 else round(60 * v_credit / v_total, 1) end;
  v_interests := case when s.interests && c.tags then 15 else 0 end;
  v_career := case
    when cardinality(c.target_careers) = 0 then 10
    when s.career <> '' and exists(select 1 from unnest(c.target_careers) t
      where position(lower(t) in lower(s.career)) > 0 or position(lower(s.career) in lower(t)) > 0) then 10
    else 0 end;
  v_weekly := round(c.estimated_vath / greatest(c.duration_weeks, 1), 1);
  v_avail := case
    when s.availability = 'not_available' then 0
    when s.hours_per_week is null then 7.5
    when s.hours_per_week >= v_weekly then 15
    else round(15 * s.hours_per_week / v_weekly, 1) end;

  return jsonb_build_object(
    'score', least(100, round(v_skills + v_interests + v_career + v_avail))::int,
    'skills', v_skills, 'interests', v_interests, 'career', v_career, 'availability', v_avail,
    'weekly_hours', v_weekly, 'competencies', v_comps);
end $$;

-- The same rules as before for who may ask (20261007000004); the calculation is the one above.
create or replace function public.sp_match_score(p_student uuid, p_challenge uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not ((p_student = auth.uid() and public.sp_can_view_challenge(p_challenge)) or public.sp_is_admin()
          or (public.sp_can_review_challenge(p_challenge)
              and exists(select 1 from public.applications ap where ap.challenge_id = p_challenge and ap.student_id = p_student
                         and ap.status <> 'withdrawn'))) then
    return null;
  end if;
  return public.sp_match(p_student, p_challenge);
end $$;

-- A failure here never stops a company from opening its call.
create function public.sp_on_challenge_open() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_params jsonb;
begin
  begin
    select jsonb_build_object('challenge', new.title, 'organization', o.name, 'weeks', new.duration_weeks, 'hours', new.estimated_vath,
      'modality', new.modality, 'compensation', new.compensation_type, 'asked', (select count(*) from public.challenge_competencies where challenge_id = new.id))
      into v_params from public.organizations o where o.id = new.organization_id;
    for r in
      with has as (
        select d.student_id, d.competency_id from public.declared_skills d join public.challenge_competencies cc on cc.competency_id = d.competency_id and cc.challenge_id = new.id
        union
        select v.student_id, v.competency_id from public.student_verified_competencies v join public.challenge_competencies cc on cc.competency_id = v.competency_id and cc.challenge_id = new.id
      ), enough as (
        select student_id, count(*) as have from has group by student_id having count(*) * 2 >= (v_params ->> 'asked')::int
      ), scored as materialized (
        select e.student_id, e.have, (public.sp_match(e.student_id, new.id) ->> 'score')::int as score
        from enough e join public.profiles s on s.id = e.student_id
        where s.role = 'student' and s.onboarding_completed and s.deleted_at is null and s.challenge_alerts and s.availability <> 'not_available' and s.is_demo = new.is_demo
          and not exists(select 1 from public.applications ap where ap.challenge_id = new.id and ap.student_id = s.id)
          and not exists(select 1 from public.challenge_matches m where m.challenge_id = new.id and m.student_id = s.id)
      )
      select * from scored where score >= 50 order by score desc, student_id limit least(200, greatest(30, 20 * new.max_participants))
    loop
      insert into public.challenge_matches(challenge_id, student_id, score) values (new.id, r.student_id, r.score);
      perform public.sp_notify(r.student_id, 'challenge_match', v_params || jsonb_build_object('have', r.have, 'score', r.score), '/challenges/' || new.id);
    end loop;
    update public.challenges set matched_at = now() where id = new.id;
  exception when others then
    raise warning 'sp_on_challenge_open: %', sqlerrm;
  end;
  return new;
end $$;
create trigger on_challenge_open after update of status on public.challenges
  for each row when (new.status = 'recruiting' and old.status is distinct from new.status) execute function public.sp_on_challenge_open();

-- How far a call went, for who runs it: how many it suits were told, and how many of them applied since. Never who.
create function public.sp_challenge_reach(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.challenges;
begin
  perform public.sp_actor();
  select * into c from public.challenges where id = public.sp_uuid(p, 'challenge_id');
  if not found or not public.sp_can_manage_challenge(c.id) then perform public.sp_forbidden(); end if;
  if c.matched_at is null then return null; end if;
  return (select jsonb_build_object('told', count(*), 'applied', count(ap.id)) from public.challenge_matches m
    left join public.applications ap on ap.challenge_id = m.challenge_id and ap.student_id = m.student_id and ap.status <> 'withdrawn' where m.challenge_id = c.id);
end $$;

-- AINDEV's view of every call: how many it reached and what came of it, and what the open ones that suit nobody ask for.
create function public.sp_admin_reach(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_limit int := coalesce(public.sp_num(p, 'limit', 1, 100, false), 50);
begin
  if not public.sp_is_admin() then perform public.sp_forbidden('admin_only'); end if;
  return (
    with calls as (
      select c.id, c.title, c.status, c.matched_at, c.is_demo, o.name as organization, count(m.student_id) as told, count(ap.id) as applied, count(ap.id) filter (where ap.status = 'accepted') as accepted
      from public.challenges c join public.organizations o on o.id = c.organization_id left join public.challenge_matches m on m.challenge_id = c.id
        left join public.applications ap on ap.challenge_id = m.challenge_id and ap.student_id = m.student_id and ap.status <> 'withdrawn'
      where c.matched_at is not null group by c.id, o.name)
    select jsonb_build_object(
      'summary', (select jsonb_build_object('calls', count(*), 'told', coalesce(sum(told), 0), 'applied', coalesce(sum(applied), 0), 'accepted', coalesce(sum(accepted), 0),
        'nobody', count(*) filter (where told = 0 and status = 'recruiting')) from calls),
      'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.matched_at desc, x.id), '[]'::jsonb) from (
        select k.*, case when k.told = 0 and k.status = 'recruiting' then (select jsonb_agg(jsonb_build_object('name_es', n.name_es, 'name_en', n.name_en) order by n.name_en)
            from public.challenge_competencies cc join public.competencies n on n.id = cc.competency_id where cc.challenge_id = k.id) end as asks
        from calls k order by k.matched_at desc, k.id limit v_limit) x)));
end $$;

-- The ones that follow, as they were (20261114000001, 20261002000004 and 20261225000004), with these notices added.
create or replace function public.sp_email_claim(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_limit integer := 20; v_cooldown integer := 900;
  r record; v_batch uuid; v_items jsonb; v_to text; v_name text; v_locale text; v_out jsonb := '[]'::jsonb;
  v_room integer;
begin
  if jsonb_typeof(p -> 'gate') is distinct from 'string' or not public.sp_email_gate_ok(p ->> 'gate') then
    perform public.sp_raise('email_unavailable');
  end if;
  if p ? 'limit' then
    if jsonb_typeof(p -> 'limit') is distinct from 'number' or (p ->> 'limit') !~ '^[0-9]{1,2}$' then perform public.sp_raise('invalid_data', 'limit'); end if;
    v_limit := least(greatest((p ->> 'limit')::integer, 1), 50);
  end if;
  if p ? 'cooldown' then
    if jsonb_typeof(p -> 'cooldown') is distinct from 'number' or (p ->> 'cooldown') !~ '^[0-9]{1,5}$' then perform public.sp_raise('invalid_data', 'cooldown'); end if;
    v_cooldown := least((p ->> 'cooldown')::integer, 86400);
  end if;

  -- Housekeeping: old notices are not worth sending, abandoned claims go back to the queue, history is kept 30 days.
  update public.email_outbox set status = 'skipped', error = 'expired' where status = 'pending' and created_at < now() - interval '3 days';
  update public.email_outbox set claimed_at = null, batch_id = null where status = 'pending' and claimed_at < now() - interval '10 minutes';
  delete from public.email_outbox where id in (
    select id from public.email_outbox where status <> 'pending' and created_at < now() - interval '30 days' limit 200);
  -- Not worth an e-mail any more: already read in the platform, e-mails turned off, DEMO account, or no confirmed address.
  update public.email_outbox o set status = 'skipped', error = 'read'
  from public.notifications n
  where o.status = 'pending' and o.claimed_at is null and n.id = o.notification_id and n.read_at is not null;
  update public.email_outbox o set status = 'skipped', error = 'disabled'
  where o.status = 'pending' and o.claimed_at is null and o.user_id is not null
    and exists(select 1 from public.email_settings s where s.user_id = o.user_id and not s.enabled);
  update public.email_outbox o set status = 'skipped', error = 'no_address'
  where o.status = 'pending' and o.claimed_at is null and o.user_id is not null
    and (exists(select 1 from public.profiles pr where pr.id = o.user_id and pr.is_demo)
         or not exists(select 1 from auth.users u where u.id = o.user_id and u.email is not null and u.email_confirmed_at is not null));
  -- A challenge that suits somebody: not once its call closed, they applied or they turned these notices off.
  update public.email_outbox o set status = 'skipped', error = 'closed'
  where o.status = 'pending' and o.claimed_at is null and o.kind = 'challenge_match'
    and not exists(select 1 from public.challenge_matches m join public.challenges c on c.id = m.challenge_id join public.profiles s on s.id = m.student_id
      where m.student_id = o.user_id and o.link = '/challenges/' || m.challenge_id and c.status = 'recruiting' and s.challenge_alerts
        and not exists(select 1 from public.applications ap where ap.challenge_id = c.id and ap.student_id = s.id));

  -- Those notices can wait and the plan's daily messages cannot be spent on them: a message with nothing else goes after everybody
  -- else's, once a day for each person and only while there is room (platform_settings 'challenge_match_emails', 30 if it is not set).
  v_room := coalesce((select (value #>> '{}')::integer from public.platform_settings where key = 'challenge_match_emails' and value #>> '{}' ~ '^[0-9]{1,6}$'), 30)
    - (select count(*) from (select batch_id from public.email_outbox where batch_id is not null and (sent_at > now() - interval '24 hours' or status = 'pending')
        group by batch_id having bool_and(kind = 'challenge_match')) b);

  for r in
    select o.user_id, o.to_email, min(o.created_at) as first_at, bool_and(o.kind = 'challenge_match') as can_wait
    from public.email_outbox o
    where o.status = 'pending' and o.claimed_at is null and o.attempts < 5 and (o.retry_at is null or o.retry_at <= now())
      and not exists(
        select 1 from public.email_outbox s
        where s.sent_at > now() - make_interval(secs => v_cooldown)
          and ((o.user_id is not null and s.user_id = o.user_id) or (o.to_email is not null and s.to_email = o.to_email)))
    group by o.user_id, o.to_email
    having not bool_and(o.kind = 'challenge_match') or not exists(
      select 1 from public.email_outbox s where s.user_id = o.user_id and s.kind = 'challenge_match' and s.sent_at > now() - interval '20 hours')
    -- Of the ones that wait, whoever suits best first.
    order by can_wait, first_at, max(case when o.kind = 'challenge_match' then (o.params ->> 'score')::integer end) desc nulls last
    limit v_limit
  loop
    if r.can_wait then
      exit when v_room <= 0;
      v_room := v_room - 1;
    end if;
    v_batch := gen_random_uuid();
    with claimed as (
      update public.email_outbox o set claimed_at = now(), batch_id = v_batch, attempts = o.attempts + 1
      where o.id in (
        select id from public.email_outbox
        where status = 'pending' and claimed_at is null and attempts < 5 and (retry_at is null or retry_at <= now())
          and ((r.user_id is not null and user_id = r.user_id) or (r.to_email is not null and to_email = r.to_email))
        order by created_at limit 20 for update skip locked)
      returning o.id, o.kind, o.params, o.link, o.created_at)
    select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'params', params, 'link', link, 'created_at', created_at) order by created_at)
    into v_items from claimed;
    if v_items is null then continue; end if;

    if r.user_id is not null then
      select u.email, pr.full_name,
        coalesce(s.locale,
          case when u.raw_user_meta_data ->> 'locale' in ('es', 'en') then u.raw_user_meta_data ->> 'locale' end,
          case when u.raw_user_meta_data ->> 'legal_locale' in ('es', 'en') then u.raw_user_meta_data ->> 'legal_locale' end,
          'es')
      into v_to, v_name, v_locale
      from auth.users u join public.profiles pr on pr.id = u.id left join public.email_settings s on s.user_id = u.id
      where u.id = r.user_id;
    else
      v_to := r.to_email; v_name := null; v_locale := 'es';
    end if;
    v_out := v_out || jsonb_build_object('batch_id', v_batch, 'to', lower(v_to), 'name', v_name, 'locale', v_locale, 'items', v_items);
  end loop;
  return v_out;
end $$;

create or replace function public.sp_update_privacy(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor();
begin
  if a.role <> 'student' then perform public.sp_forbidden('students_only'); end if;
  update public.profiles set
    skillpass_public = public.sp_bool(p, 'skillpass_public', a.skillpass_public),
    open_to_opportunities = public.sp_bool(p, 'open_to_opportunities', a.open_to_opportunities),
    public_show_university = public.sp_bool(p, 'public_show_university', a.public_show_university),
    public_show_career = public.sp_bool(p, 'public_show_career', a.public_show_career),
    interviews_open = public.sp_bool(p, 'interviews_open', a.interviews_open),
    challenge_alerts = public.sp_bool(p, 'challenge_alerts', a.challenge_alerts)
  where id = a.id;
  perform public.sp_audit('privacy_updated', 'profile', a.id, null, null, a.id,
    jsonb_build_object('skillpass_public', a.skillpass_public, 'open_to_opportunities', a.open_to_opportunities, 'interviews_open', a.interviews_open,
      'challenge_alerts', a.challenge_alerts),
    (select jsonb_build_object('skillpass_public', skillpass_public, 'open_to_opportunities', open_to_opportunities, 'interviews_open', interviews_open,
      'challenge_alerts', challenge_alerts) from public.profiles where id = a.id));
  return jsonb_build_object('id', a.id);
end $$;

create or replace function public.sp_queue_notification_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if new.kind in ('application_received', 'application_shortlisted', 'application_rejected', 'challenge_assigned',
        'validation_requested', 'validation_completed', 'credential_issued', 'credential_revoked', 'challenge_invitation',
        'organization_membership', 'organization_status', 'assignment_ended', 'university_request',
        'university_membership_approved', 'university_membership_rejected', 'university_membership_removed', 'app_error',
        'member_role_changed', 'challenge_outcome_received', 'organization_waiting',
        'interview_waiting', 'interview_requested', 'interview_accepted', 'interview_declined', 'interview_hired', 'challenge_match')
       and public.sp_email_active() then
      insert into public.email_outbox(user_id, notification_id, kind, params, link)
      values (new.user_id, new.id, new.kind, new.params, new.link);
    end if;
  exception when others then
    raise warning 'sp_queue_notification_email: %', sqlerrm;
  end;
  return new;
end $$;

-- Also: the challenges it recommends are the best of all the open ones, not the best of any twelve.
create or replace function public.sp_student_dashboard(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return null; end if;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'active_challenges', (select count(*) from public.assignments where student_id = v_uid and status = 'active'),
      'completed_challenges', (select count(*) from public.assignments where student_id = v_uid and status = 'completed'),
      'verified_vath', (select coalesce(sum(v.verified_hours), 0) from public.vath_entries v where v.student_id = v_uid and v.status in ('verified','adjusted')
        and not exists(select 1 from public.credentials c where c.assignment_id = v.assignment_id and c.status = 'revoked')),
      'pending_vath', (select coalesce(sum(submitted_hours), 0) from public.vath_entries where student_id = v_uid and status = 'submitted'),
      'draft_vath', (select coalesce(sum(submitted_hours), 0) from public.vath_entries where student_id = v_uid and status = 'draft'),
      'pending_validations', (select count(*) from public.validation_requests where student_id = v_uid and status = 'pending'),
      'verified_competencies', (select count(*) from public.student_verified_competencies where student_id = v_uid),
      'credentials', (select count(*) from public.credentials where student_id = v_uid and status = 'active'),
      'open_applications', (select count(*) from public.applications where student_id = v_uid and status in ('submitted','shortlisted'))),
    'assignments', (select coalesce(jsonb_agg(x order by x.status, x.end_date nulls last), '[]'::jsonb) from (
      select a.id, a.status, a.challenge_id, c.title, c.status as challenge_status, c.end_date, c.estimated_vath, o.name as organization_name,
        (select count(*) from public.tasks t where t.challenge_id = c.id) as tasks_total,
        (select count(*) from public.tasks t where t.challenge_id = c.id and t.status = 'done') as tasks_done,
        (select coalesce(sum(verified_hours), 0) from public.vath_entries v where v.assignment_id = a.id and v.status in ('verified','adjusted')) as verified_hours,
        (select coalesce(sum(submitted_hours), 0) from public.vath_entries v where v.assignment_id = a.id and v.status = 'submitted') as pending_hours,
        (select code from public.credentials cr where cr.assignment_id = a.id and cr.status = 'active') as credential_code
      from public.assignments a join public.challenges c on c.id = a.challenge_id join public.organizations o on o.id = c.organization_id
      where a.student_id = v_uid and a.status in ('active','completed')) x),
    'applications', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select ap.id, ap.status, ap.challenge_id, ap.created_at, ap.match_score, ap.decision_note, c.title, o.name as organization_name
      from public.applications ap join public.challenges c on c.id = ap.challenge_id join public.organizations o on o.id = c.organization_id
      where ap.student_id = v_uid and ap.status in ('submitted','shortlisted','rejected') order by ap.created_at desc limit 6) x),
    'recommended', (select coalesce(jsonb_agg(x order by (x.match->>'score')::int desc), '[]'::jsonb) from (
      select * from (
        select c.id, c.title, c.summary, c.duration_weeks, c.modality, c.estimated_vath, o.name as organization_name,
          public.sp_match_score(v_uid, c.id) as match
        from public.challenges c join public.organizations o on o.id = c.organization_id
        where c.status = 'recruiting' and not exists(select 1 from public.applications ap where ap.challenge_id = c.id and ap.student_id = v_uid)) open
      where (open.match->>'score')::int > 0 order by (open.match->>'score')::int desc limit 12) x),
    'progress', (select jsonb_build_object(
      'profile', pr.onboarding_completed and pr.bio <> '' and (select count(*) from public.declared_skills where student_id = v_uid) >= 3,
      'applied', exists(select 1 from public.applications where student_id = v_uid),
      'assigned', exists(select 1 from public.assignments where student_id = v_uid and status in ('active','completed')),
      'evidence', exists(select 1 from public.evidence where student_id = v_uid and status <> 'draft'),
      'hours_verified', exists(select 1 from public.vath_entries where student_id = v_uid and status in ('verified','adjusted')),
      'competency_verified', exists(select 1 from public.student_verified_competencies where student_id = v_uid),
      'credential', exists(select 1 from public.credentials where student_id = v_uid and status = 'active'),
      'public', pr.skillpass_public) from public.profiles pr where pr.id = v_uid),
    'notifications', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select id, kind, params, link, read_at, created_at from public.notifications where user_id = v_uid order by created_at desc limit 5) x));
end $$;

create or replace function public.sp_export_my_data(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); v_email text := public.sp_auth_email();
begin
  return jsonb_build_object(
    'format', 'skillpass-personal-data', 'version', 1, 'generated_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'email_confirmed_at', u.email_confirmed_at, 'created_at', u.created_at)
                from auth.users u where u.id = a.id),
    'profile', to_jsonb(a) - 'deleted_at',
    'declared_skills', (select coalesce(jsonb_agg(jsonb_build_object('competency', k.slug, 'name_es', k.name_es, 'name_en', k.name_en, 'since', d.created_at) order by k.slug), '[]'::jsonb)
      from public.declared_skills d join public.competencies k on k.id = d.competency_id where d.student_id = a.id),
    'organizations', (select coalesce(jsonb_agg(jsonb_build_object('organization', o.name, 'kind', o.kind, 'member_role', m.member_role, 'since', m.created_at) order by m.created_at), '[]'::jsonb)
      from public.organization_members m join public.organizations o on o.id = m.organization_id where m.user_id = a.id),
    'invitations_received', (select coalesce(jsonb_agg(jsonb_build_object('organization', o.name, 'member_role', i.member_role, 'status', i.status, 'created_at', i.created_at) order by i.created_at), '[]'::jsonb)
      from public.invitations i join public.organizations o on o.id = i.organization_id where i.email = v_email),
    'university_requests', (select coalesce(jsonb_agg(jsonb_build_object('university', o.name, 'status', r.status, 'requested_at', r.requested_at, 'decided_at', r.decided_at)), '[]'::jsonb)
      from public.university_requests r join public.organizations o on o.id = r.university_id where r.student_id = a.id),
    'applications', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'organization', o.name, 'status', ap.status, 'motivation', ap.motivation,
        'availability_note', ap.availability_note, 'match_score', ap.match_score, 'decision_note', ap.decision_note, 'decided_at', ap.decided_at, 'created_at', ap.created_at) order by ap.created_at), '[]'::jsonb)
      from public.applications ap join public.challenges c on c.id = ap.challenge_id join public.organizations o on o.id = c.organization_id where ap.student_id = a.id),
    'challenge_matches', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'organization', o.name, 'match_score', m.score, 'told_at', m.told_at) order by m.told_at), '[]'::jsonb)
      from public.challenge_matches m join public.challenges c on c.id = m.challenge_id join public.organizations o on o.id = c.organization_id where m.student_id = a.id),
    'participations', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'organization', o.name, 'team_role', s.team_role, 'status', s.status,
        'started_at', s.started_at, 'completed_at', s.completed_at) order by s.created_at), '[]'::jsonb)
      from public.assignments s join public.challenges c on c.id = s.challenge_id join public.organizations o on o.id = c.organization_id where s.student_id = a.id),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'title', t.title, 'description', t.description, 'status', t.status, 'due_date', t.due_date,
        'assigned_to_me', t.assignee_id = a.id, 'created_by_me', t.created_by = a.id, 'created_at', t.created_at) order by t.created_at), '[]'::jsonb)
      from public.tasks t join public.challenges c on c.id = t.challenge_id where t.assignee_id = a.id or t.created_by = a.id),
    'evidence', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'challenge', c.title, 'title', e.title, 'description', e.description, 'kind', e.kind, 'url', e.url,
        'file_name', e.file_name, 'mime_type', e.mime_type, 'size_bytes', e.size_bytes, 'version', e.version, 'status', e.status, 'is_public', e.is_public,
        'submitted_at', e.submitted_at, 'reviewed_at', e.reviewed_at, 'review_comment', e.review_comment, 'created_at', e.created_at) order by e.created_at), '[]'::jsonb)
      from public.evidence e join public.challenges c on c.id = e.challenge_id where e.student_id = a.id),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'activity_date', v.activity_date, 'activity', v.activity, 'description', v.description,
        'submitted_hours', v.submitted_hours, 'verified_hours', v.verified_hours, 'status', v.status, 'validation_comment', v.validation_comment, 'validated_at', v.validated_at) order by v.activity_date), '[]'::jsonb)
      from public.vath_entries v join public.challenges c on c.id = v.challenge_id where v.student_id = a.id),
    'validations', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'status', r.status, 'student_note', r.student_note, 'outcome', r.outcome,
        'summary_comment', r.summary_comment, 'completed_at', r.completed_at, 'created_at', r.created_at,
        'decisions', (select coalesce(jsonb_agg(jsonb_build_object('item_type', d.item_type, 'decision', d.decision, 'previous_value', d.previous_value, 'new_value', d.new_value,
            'comment', d.comment, 'decided_at', d.decided_at) order by d.decided_at), '[]'::jsonb) from public.validation_decisions d where d.request_id = r.id)) order by r.created_at), '[]'::jsonb)
      from public.validation_requests r join public.challenges c on c.id = r.challenge_id where r.student_id = a.id),
    'competency_assessments', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'competency', k.slug, 'name_es', k.name_es, 'name_en', k.name_en,
        'level', s.level, 'comment', s.comment, 'created_at', s.created_at) order by s.created_at), '[]'::jsonb)
      from public.competency_assessments s join public.challenges c on c.id = s.challenge_id join public.competencies k on k.id = s.competency_id where s.student_id = a.id),
    'credentials', (select coalesce(jsonb_agg(jsonb_build_object('code', cr.code, 'status', cr.status, 'issued_at', cr.issued_at, 'verification_enabled', cr.verification_enabled,
        'revoked_at', cr.revoked_at, 'revocation_reason', cr.revocation_reason, 'snapshot', cr.snapshot) order by cr.issued_at), '[]'::jsonb)
      from public.credentials cr where cr.student_id = a.id),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('kind', n.kind, 'params', n.params, 'read_at', n.read_at, 'created_at', n.created_at) order by n.created_at), '[]'::jsonb)
      from public.notifications n where n.user_id = a.id),
    'email_settings', (select to_jsonb(s) - 'user_id' from public.email_settings s where s.user_id = a.id),
    'legal_acceptances', (select coalesce(jsonb_agg(to_jsonb(l) - 'user_id' order by l.accepted_at), '[]'::jsonb) from public.legal_acceptances l where l.user_id = a.id),
    'hour_certificates', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'status', c.status, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at,
        'certificate', c.snapshot) order by c.issued_at), '[]'::jsonb) from public.hour_certificates c where c.student_id = a.id),
    'incidents_reported', (select coalesce(jsonb_agg(jsonb_build_object('category', i.category, 'description', i.description, 'status', i.status, 'resolution', i.resolution,
        'created_at', i.created_at) order by i.created_at), '[]'::jsonb) from public.incidents i where i.reported_by = a.id),
    'challenges_created', (select coalesce(jsonb_agg(jsonb_build_object('title', c.title, 'status', c.status, 'created_at', c.created_at) order by c.created_at), '[]'::jsonb)
      from public.challenges c where c.created_by = a.id),
    'challenge_outcomes', (select coalesce(jsonb_agg(jsonb_build_object('challenge', c.title, 'useful', r.useful, 'would_hire', r.would_hire, 'would_repeat', r.would_repeat,
        'change_note', r.change_note, 'quotable', r.quotable, 'answered_at', r.answered_at, 'updated_at', r.updated_at) order by r.answered_at), '[]'::jsonb)
      from public.challenge_outcomes r join public.challenges c on c.id = r.challenge_id where r.answered_by = a.id),
    'interviews_received', (select coalesce(jsonb_agg(jsonb_build_object('organization', o.name, 'position', i.position, 'kind', i.kind, 'status', i.status, 'message', i.message,
        'student_note', i.student_note, 'sent_at', i.sent_at, 'decided_at', i.decided_at, 'result', i.result) order by i.sent_at), '[]'::jsonb)
      from public.interview_requests i join public.organizations o on o.id = i.organization_id where i.student_id = a.id and i.sent_at is not null),
    'interviews_requested', (select coalesce(jsonb_agg(jsonb_build_object('student', s.full_name, 'position', i.position, 'kind', i.kind, 'status', i.status, 'message', i.message,
        'created_at', i.created_at, 'decided_at', i.decided_at, 'result', i.result) order by i.created_at), '[]'::jsonb)
      from public.interview_requests i join public.profiles s on s.id = i.student_id where i.requested_by = a.id),
    'reviews_done', jsonb_build_object(
      'validation_decisions', (select count(*) from public.validation_decisions where decided_by = a.id),
      'competency_assessments', (select count(*) from public.competency_assessments where assessor_id = a.id),
      'credentials_issued', (select count(*) from public.credentials where issued_by = a.id)),
    'audit_log', (select coalesce(jsonb_agg(jsonb_build_object('action', l.action, 'entity_type', l.entity_type, 'created_at', l.created_at,
        'role', case when l.actor_id = a.id and l.subject_id = a.id then 'actor_and_subject' when l.actor_id = a.id then 'actor' else 'subject' end) order by l.created_at), '[]'::jsonb)
      from public.audit_logs l where l.actor_id = a.id or l.subject_id = a.id));
end $$;

create or replace function public.sp_forget_account(p_user uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare pr public.profiles; m record; v_challenge record;
begin
  select * into pr from public.profiles where id = p_user;
  if not found or pr.deleted_at is not null then return 'none'; end if;

  -- An account with no history goes completely (everything else cascades from the profile).
  begin
    delete from public.profiles where id = p_user;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id) values (null, 'account_deleted', 'profile', p_user);
    return 'deleted';
  exception when foreign_key_violation or insufficient_privilege or raise_exception then
    null; -- referenced by work, decisions or the audit log: keep an anonymous record instead
  end;

  -- Work in progress ends; the people waiting on it are told.
  for v_challenge in select distinct s.challenge_id, c.title from public.assignments s join public.challenges c on c.id = s.challenge_id
                     where s.student_id = p_user and s.status = 'active' loop
    perform public.sp_notify_reviewers(v_challenge.challenge_id, 'participant_left', jsonb_build_object('challenge', v_challenge.title), '/challenges/' || v_challenge.challenge_id);
  end loop;
  update public.assignments set status = 'withdrawn' where student_id = p_user and status = 'active';
  update public.applications set status = 'withdrawn' where student_id = p_user and status in ('submitted','shortlisted');
  update public.validation_requests set status = 'cancelled' where student_id = p_user and status = 'pending';
  update public.applications set motivation = 'Eliminado a petición de su titular.', availability_note = '' where student_id = p_user;
  update public.validation_requests set student_note = '' where student_id = p_user;
  delete from public.vath_entries where student_id = p_user and status = 'draft';
  delete from public.evidence e where e.student_id = p_user and e.status = 'draft' and not exists(select 1 from public.evidence n where n.previous_id = e.id);
  update public.evidence set is_public = false where student_id = p_user and is_public;
  update public.credentials set status = 'revoked', revoked_at = now(), revoked_by = null, revocation_reason = 'Cuenta eliminada por su titular.'
    where student_id = p_user and status = 'active';
  update public.credentials set verification_enabled = false where student_id = p_user and verification_enabled;
  update public.hour_certificates set status = 'revoked', revoked_at = now() where student_id = p_user and status = 'active';
  -- What a company answered stays with its challenge, but nobody is left to be quoted by name.
  update public.challenge_outcomes set quotable = false where answered_by = p_user and quotable;
  -- Interviews: nobody waits for an answer that will not come, nor keeps what the person wrote.
  update public.interview_requests set status = 'withdrawn', updated_at = now() where student_id = p_user and status in ('waiting', 'sent');
  update public.interview_requests set student_note = '' where student_id = p_user and student_note <> '';

  -- Organizations: leave them; one left empty goes too when nothing else refers to it.
  for m in select organization_id from public.organization_members where user_id = p_user loop
    delete from public.organization_members where organization_id = m.organization_id and user_id = p_user;
    if not exists(select 1 from public.organization_members where organization_id = m.organization_id) then
      begin
        delete from public.organizations where id = m.organization_id;
      exception when foreign_key_violation or insufficient_privilege or raise_exception then
        null; -- it has challenges, credentials or audit history: AINDEV decides what to do with it
      end;
    end if;
  end loop;

  -- Personal data that serves nobody once the person is gone.
  delete from public.declared_skills where student_id = p_user;
  delete from public.challenge_matches where student_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.email_outbox where user_id = p_user;
  delete from public.email_settings where user_id = p_user;
  delete from public.university_requests where student_id = p_user;
  delete from public.university_refusals where student_id = p_user;
  update public.profiles set full_name = 'Cuenta eliminada', slug = 'cuenta-eliminada-' || lower(public.sp_random_hex(8)),
    headline = '', bio = '', location = '', university_id = null, university_verified_via = null, university_verified_at = null,
    career = '', semester = null, interests = '{}', hours_per_week = null, skillpass_public = false, open_to_opportunities = false,
    public_show_university = false, public_show_career = false, deleted_at = now()
  where id = p_user;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, subject_id) values (null, 'account_anonymized', 'profile', p_user, p_user);
  return 'anonymized';
end $$;

-- Supabase grants new functions to the API roles by default: say who may call each one.
revoke all on function public.sp_match(uuid, uuid), public.sp_on_challenge_open(), public.sp_challenge_reach(jsonb), public.sp_admin_reach(jsonb) from public, anon, authenticated;
grant execute on function public.sp_challenge_reach(jsonb), public.sp_admin_reach(jsonb) to authenticated;
