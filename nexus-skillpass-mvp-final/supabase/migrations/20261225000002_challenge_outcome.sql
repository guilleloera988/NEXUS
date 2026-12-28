-- How a challenge turned out, in the company's words (docs/STATUS.md, first innovation after the review of December 2026).
--
-- When a company closes a challenge it may say, in three taps, whether the result was useful, whether it would hire
-- somebody from the team and whether it would do another one. If it wants, it adds what changed, in a sentence that
-- AINDEV may only quote with its permission. From here come the cases that convince the next company.
--   * One answer per closed challenge that had a team. Its owners, its managers and the supervisor of the challenge give
--     it and may correct it. AINDEV reads it but never answers for a company.
--   * The company and AINDEV read all of it. Who took part learns only that it was useful and, if it may be quoted, the
--     sentence: never a «no», nor whether they would be hired. Nobody else reads anything, and the table is closed to the API.
--   * Nothing is quoted without a sentence, from a «no» or from a confidential challenge.
--   * AINDEV's admins are told of each first answer, by e-mail too if they have it on: a company that would repeat is
--     worth a call that same day.

create table public.challenge_outcomes (
  challenge_id uuid primary key references public.challenges(id) on delete cascade,
  useful text not null check (useful in ('yes', 'partly', 'no')),
  would_hire text check (would_hire in ('yes', 'maybe', 'no')),
  would_repeat text check (would_repeat in ('yes', 'maybe', 'no')),
  change_note text not null default '' check (char_length(change_note) <= 400),
  quotable boolean not null default false,
  answered_by uuid not null references public.profiles(id),
  answered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not quotable or change_note <> '')
);
create index challenge_outcomes_answered_by_idx on public.challenge_outcomes(answered_by);
alter table public.challenge_outcomes enable row level security;
revoke all on public.challenge_outcomes from public, anon, authenticated;

-- The company itself: its owners and managers, and the supervisor of the challenge. Not AINDEV.
create function public.sp_answers_for_company(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.challenges c join public.organization_members m on m.organization_id = c.organization_id
    where c.id = p_challenge and m.user_id = auth.uid() and (m.member_role in ('owner', 'manager') or c.supervisor_id = m.user_id))
$$;

-- When a challenge closed: the audit log knows (archiving it later is another change).
create function public.sp_challenge_closed_at(c public.challenges) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select max(l.created_at) from public.audit_logs l
    where l.challenge_id = c.id and l.action = 'challenge_status_changed' and l.after ->> 'status' = 'completed'), c.updated_at)
$$;

-- For the company, what it needs before closing (who has no credential yet, what waits for a review) and its answer.
-- For who took part, the good news. For anybody else, nothing.
create function public.sp_challenge_outcome(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.challenges; o public.challenge_outcomes; v_company boolean; v_team int; v_closed boolean;
begin
  perform public.sp_actor();
  select * into c from public.challenges where id = public.sp_uuid(p, 'challenge_id');
  if not found then return null; end if;
  select * into o from public.challenge_outcomes where challenge_id = c.id;
  v_company := public.sp_answers_for_company(c.id);
  if v_company or public.sp_is_admin() then
    v_closed := c.status in ('completed', 'archived');
    v_team := (select count(*) from public.assignments where challenge_id = c.id and status in ('active', 'completed'));
    return jsonb_build_object(
      'company', v_company,
      'closed', v_closed,
      'team', v_team,
      'can_answer', v_company and v_closed and v_team > 0,
      'pending_validations', (select count(*) from public.validation_requests where challenge_id = c.id and status = 'pending'),
      'without_credential', (select coalesce(jsonb_agg(pr.full_name order by pr.full_name), '[]'::jsonb)
        from public.assignments a join public.profiles pr on pr.id = a.student_id where a.challenge_id = c.id and a.status = 'active'),
      'quote_allowed', c.confidentiality = 'public',
      'answer', case when o.challenge_id is not null then jsonb_build_object('useful', o.useful, 'would_hire', o.would_hire, 'would_repeat', o.would_repeat,
        'change_note', o.change_note, 'quotable', o.quotable, 'answered_at', o.answered_at, 'updated_at', o.updated_at,
        'answered_by', (select full_name from public.profiles where id = o.answered_by)) end);
  end if;
  if o.useful = 'yes' and public.sp_is_participant(c.id) then
    return jsonb_build_object('useful', true, 'quote', case when o.quotable then o.change_note end);
  end if;
  return null;
end $$;

create function public.sp_save_challenge_outcome(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); c public.challenges; o public.organizations; v_old public.challenge_outcomes; v_person uuid;
  v_scale text[] := array['yes', 'maybe', 'no'];
  v_useful text := public.sp_choice(p, 'useful', array['yes', 'partly', 'no']);
  -- Only the first question has to be answered.
  v_hire text := case when coalesce(btrim(p ->> 'would_hire'), '') <> '' then public.sp_choice(p, 'would_hire', v_scale) end;
  v_repeat text := case when coalesce(btrim(p ->> 'would_repeat'), '') <> '' then public.sp_choice(p, 'would_repeat', v_scale) end;
  v_note text := public.sp_text(p, 'change_note', 0, 400);
  v_quotable boolean := public.sp_bool(p, 'quotable', false);
begin
  select * into c from public.challenges where id = public.sp_uuid(p, 'challenge_id') for update;
  if not found or not public.sp_answers_for_company(c.id) then perform public.sp_forbidden(); end if;
  if c.status not in ('completed', 'archived') then perform public.sp_raise('challenge_still_open'); end if;
  if not exists(select 1 from public.assignments where challenge_id = c.id and status in ('active', 'completed')) then
    perform public.sp_raise('outcome_without_team');
  end if;
  v_quotable := v_quotable and v_note <> '' and v_useful <> 'no' and c.confidentiality = 'public';
  select * into o from public.organizations where id = c.organization_id;
  select * into v_old from public.challenge_outcomes where challenge_id = c.id;

  insert into public.challenge_outcomes(challenge_id, useful, would_hire, would_repeat, change_note, quotable, answered_by)
  values (c.id, v_useful, v_hire, v_repeat, v_note, v_quotable, a.id)
  on conflict (challenge_id) do update set useful = excluded.useful, would_hire = excluded.would_hire, would_repeat = excluded.would_repeat,
    change_note = excluded.change_note, quotable = excluded.quotable, answered_by = excluded.answered_by, updated_at = now();

  perform public.sp_audit('challenge_outcome_saved', 'challenge', c.id, c.organization_id, c.id, null,
    case when v_old.challenge_id is null then '{}'::jsonb
      else jsonb_build_object('useful', v_old.useful, 'would_hire', v_old.would_hire, 'would_repeat', v_old.would_repeat, 'quotable', v_old.quotable) end,
    jsonb_build_object('useful', v_useful, 'would_hire', v_hire, 'would_repeat', v_repeat, 'quotable', v_quotable));

  if v_old.challenge_id is null then
    for v_person in select id from public.profiles where role = 'admin' and deleted_at is null loop
      perform public.sp_notify(v_person, 'challenge_outcome_received', jsonb_build_object('organization', o.name, 'challenge', c.title), '/admin/outcomes');
    end loop;
  end if;
  -- Once each, however many times the company corrects its answer.
  if v_useful = 'yes' then
    for v_person in select s.student_id from public.assignments s where s.challenge_id = c.id and s.status in ('active', 'completed')
        and not exists(select 1 from public.notifications n where n.user_id = s.student_id and n.kind = 'challenge_outcome' and n.link = '/workspace/' || c.id) loop
      perform public.sp_notify(v_person, 'challenge_outcome', jsonb_build_object('organization', o.name, 'challenge', c.title), '/workspace/' || c.id);
    end loop;
  end if;
  return jsonb_build_object('challenge_id', c.id, 'first', v_old.challenge_id is null);
end $$;

-- What the home of a company reminds it of: challenges closed in the last 30 days that it has said nothing about.
create function public.sp_outcomes_pending(p jsonb default '{}'::jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title) order by x.closed_at desc), '[]'::jsonb) from (
    select c.id, c.title, public.sp_challenge_closed_at(c) as closed_at
    from public.organization_members m join public.challenges c on c.organization_id = m.organization_id
    where m.user_id = auth.uid() and (m.member_role in ('owner', 'manager') or c.supervisor_id = m.user_id)
      and c.status = 'completed' and public.sp_challenge_closed_at(c) > now() - interval '30 days'
      and exists(select 1 from public.assignments s where s.challenge_id = c.id and s.status in ('active', 'completed'))
      and not exists(select 1 from public.challenge_outcomes o where o.challenge_id = c.id)
    order by 3 desc limit 5) x
$$;

-- AINDEV's view: how the closed challenges went, each answer as a case, and which companies have not said.
create function public.sp_admin_outcomes(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_limit int := coalesce(public.sp_num(p, 'limit', 1, 100, false), 50); v_offset int := coalesce(public.sp_num(p, 'offset', 0, 100000, false), 0);
begin
  if not public.sp_is_admin() then perform public.sp_forbidden('admin_only'); end if;
  return (
    with closed as (
      select c.id, c.title, c.confidentiality, c.is_demo, c.industry, public.sp_challenge_closed_at(c) as closed_at, org.name as organization,
        (select count(*) from public.assignments s where s.challenge_id = c.id and s.status in ('active', 'completed')) as team
      from public.challenges c join public.organizations org on org.id = c.organization_id where c.status in ('completed', 'archived')
    ), known as (
      select k.*, r.useful, r.would_hire, r.would_repeat, r.change_note, r.quotable, r.answered_by, r.answered_at, r.updated_at as corrected_at
      from closed k left join public.challenge_outcomes r on r.challenge_id = k.id where k.team > 0
    )
    select jsonb_build_object(
      'summary', (select jsonb_build_object('finished', count(*), 'answered', count(useful), 'useful', count(*) filter (where useful = 'yes'),
        'partly', count(*) filter (where useful = 'partly'), 'hire', count(*) filter (where would_hire = 'yes'), 'hire_maybe', count(*) filter (where would_hire = 'maybe'),
        'repeat', count(*) filter (where would_repeat = 'yes'), 'repeat_maybe', count(*) filter (where would_repeat = 'maybe'),
        'quotable', count(*) filter (where quotable)) from known),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('challenge_id', x.id, 'title', x.title, 'organization', x.organization, 'industry', x.industry,
          'confidentiality', x.confidentiality, 'is_demo', x.is_demo, 'team', x.team, 'useful', x.useful, 'would_hire', x.would_hire, 'would_repeat', x.would_repeat,
          'change_note', x.change_note, 'quotable', x.quotable, 'answered_at', x.answered_at, 'corrected_at', x.corrected_at,
          'answered_by', (select pr.full_name from public.profiles pr where pr.id = x.answered_by),
          'answered_by_role', (select pr.headline from public.profiles pr where pr.id = x.answered_by),
          'verified_hours', (select coalesce(sum(v.verified_hours), 0) from public.vath_entries v where v.challenge_id = x.id and v.status in ('verified', 'adjusted')),
          'credentials', (select count(*) from public.credentials cr where cr.challenge_id = x.id and cr.status = 'active')) order by x.answered_at desc, x.id), '[]'::jsonb)
        from (select * from known where useful is not null order by answered_at desc, id limit v_limit offset v_offset) x),
      'waiting', (select coalesce(jsonb_agg(jsonb_build_object('challenge_id', x.id, 'title', x.title, 'organization', x.organization, 'is_demo', x.is_demo,
          'closed_at', x.closed_at) order by x.closed_at desc), '[]'::jsonb)
        from (select * from known where useful is null order by closed_at desc limit 20) x)));
end $$;

-- A first answer is worth an e-mail to AINDEV; the good news of who took part stays inside the platform.
create or replace function public.sp_queue_notification_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if new.kind in ('application_received', 'application_shortlisted', 'application_rejected', 'challenge_assigned',
        'validation_requested', 'validation_completed', 'credential_issued', 'credential_revoked', 'challenge_invitation',
        'organization_membership', 'organization_status', 'assignment_ended', 'university_request',
        'university_membership_approved', 'university_membership_rejected', 'university_membership_removed', 'app_error',
        'member_role_changed', 'challenge_outcome_received')
       and public.sp_email_active() then
      insert into public.email_outbox(user_id, notification_id, kind, params, link)
      values (new.user_id, new.id, new.kind, new.params, new.link);
    end if;
  exception when others then
    raise warning 'sp_queue_notification_email: %', sqlerrm;
  end;
  return new;
end $$;

-- A challenge that finished is over for everybody who took part, also for whoever got no credential: it is not on the way to
-- one, and their university does not hear that they stopped logging hours. Both functions, as they were, with that condition.
create or replace function public.sp_skillpass_me(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); pr public.profiles;
begin
  select * into pr from public.profiles where id = v_uid and role = 'student';
  if not found then return null; end if;
  return jsonb_build_object(
    'profile', to_jsonb(pr) || jsonb_build_object('university', (select name from public.organizations o where o.id = pr.university_id)),
    'credentials', (select coalesce(jsonb_agg(public.sp_credential_public_json(cr.id) || jsonb_build_object('id', cr.id,
        'verification_enabled', cr.verification_enabled, 'challenge_id', cr.challenge_id,
        'real_challenge_title', cr.snapshot->>'challenge_title', 'real_organization_name', cr.snapshot->>'organization_name',
        'publication_policy', cr.snapshot->>'publication_policy') order by cr.issued_at desc), '[]'::jsonb)
      from public.credentials cr where cr.student_id = v_uid),
    'verified_competencies', (select coalesce(jsonb_agg(public.sp_competency_json(k) || jsonb_build_object('level', vc.level,
        'challenges', vc.challenges, 'last_assessed_at', vc.last_assessed_at,
        'credentialed', exists(select 1 from public.competency_assessments ca join public.credentials cr on cr.assignment_id = ca.assignment_id
          where ca.student_id = v_uid and ca.competency_id = k.id and ca.level >= 3 and cr.status = 'active')) order by vc.level desc, k.name_en), '[]'::jsonb)
      from public.student_verified_competencies vc join public.competencies k on k.id = vc.competency_id where vc.student_id = v_uid),
    'developing', (select coalesce(jsonb_agg(public.sp_competency_json(k) || jsonb_build_object('level', x.level) order by k.name_en), '[]'::jsonb)
      from (select competency_id, max(level) as level from public.competency_assessments where student_id = v_uid group by competency_id having max(level) < 3) x
      join public.competencies k on k.id = x.competency_id),
    'in_progress', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select a.challenge_id, c.title, o.name as organization_name,
        (select coalesce(sum(verified_hours), 0) from public.vath_entries v where v.assignment_id = a.id and v.status in ('verified','adjusted')) as verified_hours,
        (select coalesce(sum(submitted_hours), 0) from public.vath_entries v where v.assignment_id = a.id and v.status = 'submitted') as pending_hours
      from public.assignments a join public.challenges c on c.id = a.challenge_id join public.organizations o on o.id = c.organization_id
      where a.student_id = v_uid and a.status = 'active' and c.status not in ('completed', 'archived')) x),
    'declared_skills', (select coalesce(jsonb_agg(public.sp_competency_json(k) order by k.name_en), '[]'::jsonb)
      from public.declared_skills ds join public.competencies k on k.id = ds.competency_id where ds.student_id = v_uid),
    'totals', jsonb_build_object(
      'credentialed_vath', (select coalesce(sum((snapshot->>'verified_hours')::numeric), 0) from public.credentials where student_id = v_uid and status = 'active'),
      'verified_vath', (select coalesce(sum(v.verified_hours), 0) from public.vath_entries v where v.student_id = v_uid and v.status in ('verified','adjusted')
        and not exists(select 1 from public.credentials c where c.assignment_id = v.assignment_id and c.status = 'revoked')),
      'verified_projects', (select count(*) from public.credentials where student_id = v_uid and status = 'active'),
      'verified_competencies', (select count(*) from public.student_verified_competencies where student_id = v_uid)));
end $$;

create or replace function public.sp_university_pilot(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.organizations; v_students uuid[]; v_goal int; v_hours jsonb;
begin
  select org.* into o from public.organization_members m join public.organizations org on org.id = m.organization_id
    where m.user_id = auth.uid() and org.kind = 'university' limit 1;
  if o.id is null then
    if public.sp_is_admin() and nullif(p->>'organization_id', '') is not null then
      select * into o from public.organizations where id = (p->>'organization_id')::uuid and kind = 'university';
    end if;
    if o.id is null then return jsonb_build_object('organization', null); end if;
  end if;
  if o.verification_status <> 'verified' then
    return jsonb_build_object('organization', jsonb_build_object('id', o.id, 'name', o.name), 'pending', true);
  end if;
  v_goal := o.hours_goal;
  select coalesce(array_agg(id), '{}') into v_students from public.profiles where university_id = o.id and role = 'student' and deleted_at is null;
  -- Verified hours per student, counted as on the dashboard (none from a revoked credential).
  select coalesce(jsonb_object_agg(s, h), '{}'::jsonb) into v_hours from (
    select v.student_id as s, sum(v.verified_hours) as h from public.vath_entries v
    where v.student_id = any(v_students) and v.status in ('verified','adjusted')
      and not exists(select 1 from public.credentials c where c.assignment_id = v.assignment_id and c.status = 'revoked')
    group by v.student_id) x;

  return jsonb_build_object(
    'organization', jsonb_build_object('id', o.id, 'name', o.name, 'hours_goal', v_goal,
      'can_manage', public.sp_is_org_manager(o.id) or public.sp_is_admin(), 'verified_at', o.verified_at),
    'funnel', jsonb_build_object(
      'linked', cardinality(v_students),
      'onboarded', (select count(*) from public.profiles where id = any(v_students) and onboarding_completed),
      'applied', (select count(distinct student_id) from public.applications where student_id = any(v_students)),
      'participating', (select count(distinct student_id) from public.assignments where student_id = any(v_students) and status in ('active','completed')),
      'hours_verified', (select count(*) from jsonb_object_keys(v_hours)),
      'credentialed', (select count(distinct student_id) from public.credentials where student_id = any(v_students) and status = 'active'),
      'certified', (select count(distinct student_id) from public.hour_certificates where student_id = any(v_students) and status = 'active' and public.sp_certificate_is_current(id))),
    'goal', case when v_goal is null then null else jsonb_build_object(
      'hours', v_goal,
      'reached', (select count(*) from jsonb_each_text(v_hours) h where h.value::numeric >= v_goal),
      'in_progress', (select count(*) from jsonb_each_text(v_hours) h where h.value::numeric > 0 and h.value::numeric < v_goal),
      'not_started', cardinality(v_students) - (select count(*) from jsonb_each_text(v_hours) h where h.value::numeric > 0)) end,
    'weekly', (select coalesce(jsonb_agg(x order by x.week), '[]'::jsonb) from (
      select to_char(w, 'YYYY-MM-DD') as week,
        (select count(*) from public.profiles pr where pr.id = any(v_students) and pr.university_verified_at >= w and pr.university_verified_at < w + interval '7 days') as linked,
        (select count(*) from public.applications ap where ap.student_id = any(v_students) and ap.created_at >= w and ap.created_at < w + interval '7 days') as applications,
        (select coalesce(sum(v.verified_hours), 0) from public.vath_entries v where v.student_id = any(v_students) and v.status in ('verified','adjusted')
          and v.validated_at >= w and v.validated_at < w + interval '7 days') as verified_hours,
        (select count(*) from public.credentials cr where cr.student_id = any(v_students) and cr.status = 'active'
          and cr.issued_at >= w and cr.issued_at < w + interval '7 days') as credentials
      from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') w) x),
    'attention', jsonb_build_object(
      'pending_requests', (select count(*) from public.university_requests r where r.university_id = o.id and r.status = 'pending'),
      'hours_waiting', (select count(*) from public.vath_entries v where v.student_id = any(v_students) and v.status = 'submitted'),
      'validations_waiting', (select count(*) from public.validation_requests r where r.student_id = any(v_students) and r.status = 'pending'),
      'oldest_validation_days', (select extract(day from now() - min(r.created_at))::int from public.validation_requests r
        where r.student_id = any(v_students) and r.status = 'pending'),
      'not_applied', (select count(*) from public.profiles pr where pr.id = any(v_students) and pr.onboarding_completed
        and not exists(select 1 from public.applications ap where ap.student_id = pr.id)),
      'stalled', (select count(distinct s.student_id) from public.assignments s join public.challenges c on c.id = s.challenge_id where s.student_id = any(v_students) and s.status = 'active' and c.status not in ('completed', 'archived')
        and not exists(select 1 from public.vath_entries v where v.assignment_id = s.id and v.created_at > now() - interval '14 days'))),
    'students', (select coalesce(jsonb_agg(x order by x.verified_hours desc, x.full_name), '[]'::jsonb) from (
      select pr.id, pr.full_name, nullif(btrim(pr.career), '') as career, pr.semester, pr.is_demo,
        coalesce((v_hours->>pr.id::text)::numeric, 0) as verified_hours,
        case when v_goal is null then null else least(100, round(coalesce((v_hours->>pr.id::text)::numeric, 0) * 100 / v_goal))::int end as progress,
        (select count(*) from public.credentials cr where cr.student_id = pr.id and cr.status = 'active') as credentials,
        case when exists(select 1 from public.assignments s join public.challenges c on c.id = s.challenge_id where s.student_id = pr.id and s.status = 'active' and c.status not in ('completed', 'archived')) then 'active'
             when exists(select 1 from public.assignments s where s.student_id = pr.id and s.status in ('active', 'completed')) then 'completed'
             when exists(select 1 from public.applications ap where ap.student_id = pr.id) then 'applied'
             else 'not_started' end as status,
        exists(select 1 from public.assignments s join public.challenges c on c.id = s.challenge_id where s.student_id = pr.id and s.status = 'active' and c.status not in ('completed', 'archived')
          and not exists(select 1 from public.vath_entries v where v.assignment_id = s.id and v.created_at > now() - interval '14 days')) as stalled,
        (select jsonb_build_object('code', x.code, 'issued_at', x.issued_at, 'total_hours', x.total_hours, 'current', x.is_current)
          from (select c.code, c.issued_at, c.snapshot->'total_hours' as total_hours, public.sp_certificate_is_current(c.id) as is_current
            from public.hour_certificates c where c.student_id = pr.id and c.status = 'active') x
          order by x.is_current desc, x.issued_at desc limit 1) as certificate
      from public.profiles pr where pr.id = any(v_students) limit 500) x));
end $$;

-- Supabase grants new functions to the API roles by default: say who may call each one.
revoke all on function public.sp_answers_for_company(uuid), public.sp_challenge_closed_at(public.challenges), public.sp_challenge_outcome(jsonb), public.sp_save_challenge_outcome(jsonb),
  public.sp_outcomes_pending(jsonb), public.sp_admin_outcomes(jsonb) from public, anon, authenticated;
grant execute on function public.sp_challenge_outcome(jsonb), public.sp_save_challenge_outcome(jsonb), public.sp_outcomes_pending(jsonb),
  public.sp_admin_outcomes(jsonb) to authenticated;
