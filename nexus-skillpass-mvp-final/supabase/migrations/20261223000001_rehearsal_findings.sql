-- SkillPass — what the general rehearsal in production found in the database (docs/ENSAYO-GENERAL.md).
--
-- · Hours: "no future dates" was checked against the day in UTC, so from 6 p.m. in central Mexico tomorrow's date was
--   accepted (and the form proposed it).
-- · Credentials issued before the challenge's planned end carried that end, a date still to come: the period now stops
--   on the day of issue. Credentials already issued do not change (their snapshot is immutable).
-- · The hours certificate of a deleted account kept showing the person's name, program, university and projects to
--   anyone with its code. Now it only says that it is no longer valid, as the credential already did.
-- · The pilot board counted certificates that public verification calls outdated (a credential they list was revoked or
--   hidden). It counts the current ones, and says when a student's is outdated.
-- CREATE OR REPLACE keeps each existing function's owner and EXECUTE grants.

create or replace function public.sp_save_vath(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); v public.vath_entries; v_asg public.assignments; c public.challenges;
  v_id uuid := public.sp_uuid(p, 'id', false); v_date date := public.sp_date(p, 'activity_date');
  v_activity text := public.sp_text(p, 'activity', 3, 160); v_hours numeric := public.sp_num(p, 'hours', 0.25, 16);
  v_task uuid := public.sp_uuid(p, 'task_id', false); v_evidence uuid[] := public.sp_uuid_array(p, 'evidence_ids', 10); v_day numeric;
begin
  if a.role <> 'student' then perform public.sp_forbidden('students_only'); end if;
  if v_id is not null then
    select * into v from public.vath_entries where id = v_id for update;
    if not found or v.student_id <> a.id then perform public.sp_forbidden(); end if;
    if v.status <> 'draft' then perform public.sp_raise('vath_locked'); end if;
    v_asg := public.sp_student_assignment(v.challenge_id);
  else
    v_asg := public.sp_student_assignment(public.sp_uuid(p, 'challenge_id'));
  end if;
  select * into c from public.challenges where id = v_asg.challenge_id;

  -- "Today" is the day in Mexico, not in UTC (where the next day starts at 6 p.m. of central Mexico). Cancún is the
  -- first of the country's time zones to reach a new day, so nobody is refused the date on their own clock.
  if v_date > (now() at time zone 'America/Cancun')::date then perform public.sp_raise('vath_future_date', 'activity_date'); end if;
  if c.start_date is not null and v_date < c.start_date - 14 then perform public.sp_raise('vath_outside_challenge', 'activity_date'); end if;
  if v_task is not null and not exists(select 1 from public.tasks where id = v_task and challenge_id = c.id) then
    perform public.sp_raise('invalid_field', 'task_id');
  end if;
  if exists(select 1 from unnest(v_evidence) x where not exists(
      select 1 from public.evidence e where e.id = x and e.student_id = a.id and e.challenge_id = c.id and e.status <> 'rejected')) then
    perform public.sp_raise('invalid_field', 'evidence_ids');
  end if;
  select coalesce(sum(submitted_hours), 0) into v_day from public.vath_entries
    where student_id = a.id and activity_date = v_date and status <> 'rejected' and id is distinct from v_id;
  if v_day + v_hours > 16 then perform public.sp_raise('vath_daily_limit', 'hours'); end if;
  if exists(select 1 from public.vath_entries where assignment_id = v_asg.id and activity_date = v_date
            and lower(btrim(activity)) = lower(v_activity) and status <> 'rejected' and id is distinct from v_id) then
    perform public.sp_raise('vath_duplicate', 'activity');
  end if;

  if v_id is null then
    insert into public.vath_entries(challenge_id, assignment_id, student_id, task_id, activity_date, activity, description, submitted_hours)
    values (c.id, v_asg.id, a.id, v_task, v_date, v_activity, public.sp_text(p, 'description', 10, 2000), v_hours)
    returning * into v;
  else
    update public.vath_entries set task_id = v_task, activity_date = v_date, activity = v_activity,
      description = public.sp_text(p, 'description', 10, 2000), submitted_hours = v_hours
    where id = v_id returning * into v;
  end if;
  delete from public.vath_entry_evidence where vath_entry_id = v.id;
  insert into public.vath_entry_evidence(vath_entry_id, evidence_id) select v.id, x from unnest(v_evidence) x;
  perform public.sp_audit('vath_saved', 'vath_entry', v.id, c.organization_id, c.id, a.id, '{}'::jsonb,
    jsonb_build_object('hours', v_hours, 'activity_date', v_date));
  return jsonb_build_object('id', v.id);
end $$;

create or replace function public.sp_build_credential_snapshot(p_assignment uuid, p_issuer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'student_name', s.full_name,
    'challenge_title', c.title,
    'organization_name', o.name,
    'industry', c.industry,
    'modality', c.modality,
    -- The challenge's planned dates, never later than the day the credential is issued.
    'start_date', case when c.start_date > d.today then d.today else c.start_date end,
    'end_date', case when c.end_date > d.today then d.today else c.end_date end,
    'verified_hours', (select coalesce(sum(verified_hours), 0) from public.vath_entries v
      where v.assignment_id = a.id and v.status in ('verified','adjusted')),
    'competencies', (select coalesce(jsonb_agg(jsonb_build_object('competency_id', k.id, 'slug', k.slug, 'name_es', k.name_es,
        'name_en', k.name_en, 'category', k.category, 'level', x.level) order by x.level desc, k.name_en), '[]'::jsonb)
      from (select competency_id, max(level) as level from public.competency_assessments where assignment_id = a.id
            group by competency_id having max(level) >= 3) x join public.competencies k on k.id = x.competency_id),
    'supervisor_name', i.full_name,
    'supervisor_title', i.headline,
    'publication_policy', c.publication_policy,
    'evidence_approved', (select count(*) from public.evidence where assignment_id = a.id and status = 'approved'),
    'deliverables', (select count(*) from public.challenge_deliverables where challenge_id = c.id),
    'issuer', 'SkillPass by AINDEV NEXUS')
  from public.assignments a
  join public.challenges c on c.id = a.challenge_id
  join public.organizations o on o.id = c.organization_id
  join public.profiles s on s.id = a.student_id
  join public.profiles i on i.id = p_issuer
  cross join (select (now() at time zone 'America/Mexico_City')::date as today) d
  where a.id = p_assignment
$$;

create or replace function public.sp_public_hour_certificate(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.hour_certificates; v_code text := upper(btrim(coalesce(p->>'code', ''))); v_now jsonb;
begin
  if v_code !~ '^CST-[0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$' then return null; end if;
  select * into c from public.hour_certificates where code = v_code;
  if not found then return null; end if;
  if c.status = 'revoked' then
    -- Only deleting the account revokes a certificate: whoever holds the code learns that, and nothing else about the person.
    return jsonb_build_object('code', c.code, 'status', c.status, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at, 'is_demo', c.is_demo,
      'certificate', null, 'credentials_now', '{}'::jsonb,
      'verification', jsonb_build_object('status', 'revoked', 'checked_at', now()));
  end if;
  select coalesce(jsonb_object_agg(x.code, coalesce(
           (select case when cr.status = 'revoked' then 'revoked' when cr.verification_enabled then 'valid' else 'hidden' end
            from public.credentials cr where cr.code = x.code), 'hidden')), '{}'::jsonb)
    into v_now from (select e->>'code' as code from jsonb_array_elements(c.snapshot->'credentials') e) x;
  return jsonb_build_object(
    'code', c.code, 'status', c.status, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at, 'is_demo', c.is_demo,
    'certificate', c.snapshot, 'credentials_now', v_now,
    'verification', jsonb_build_object(
      'status', case when exists(select 1 from jsonb_each_text(v_now) s where s.value <> 'valid') then 'outdated' else 'valid' end,
      'checked_at', now()));
end $$;

-- Whether every credential a certificate lists is still active and public (what verification calls "valid").
create function public.sp_certificate_is_current(p_certificate uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists(
    select 1 from public.hour_certificates h
      cross join jsonb_array_elements(h.snapshot->'credentials') e
      left join public.credentials cr on cr.code = e->>'code' and cr.status = 'active' and cr.verification_enabled
    where h.id = p_certificate and cr.id is null)
$$;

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
      'stalled', (select count(distinct s.student_id) from public.assignments s where s.student_id = any(v_students) and s.status = 'active'
        and not exists(select 1 from public.vath_entries v where v.assignment_id = s.id and v.created_at > now() - interval '14 days'))),
    'students', (select coalesce(jsonb_agg(x order by x.verified_hours desc, x.full_name), '[]'::jsonb) from (
      select pr.id, pr.full_name, nullif(btrim(pr.career), '') as career, pr.semester, pr.is_demo,
        coalesce((v_hours->>pr.id::text)::numeric, 0) as verified_hours,
        case when v_goal is null then null else least(100, round(coalesce((v_hours->>pr.id::text)::numeric, 0) * 100 / v_goal))::int end as progress,
        (select count(*) from public.credentials cr where cr.student_id = pr.id and cr.status = 'active') as credentials,
        case when exists(select 1 from public.assignments s where s.student_id = pr.id and s.status = 'active') then 'active'
             when exists(select 1 from public.assignments s where s.student_id = pr.id and s.status = 'completed') then 'completed'
             when exists(select 1 from public.applications ap where ap.student_id = pr.id) then 'applied'
             else 'not_started' end as status,
        exists(select 1 from public.assignments s where s.student_id = pr.id and s.status = 'active'
          and not exists(select 1 from public.vath_entries v where v.assignment_id = s.id and v.created_at > now() - interval '14 days')) as stalled,
        (select jsonb_build_object('code', x.code, 'issued_at', x.issued_at, 'total_hours', x.total_hours, 'current', x.is_current)
          from (select c.code, c.issued_at, c.snapshot->'total_hours' as total_hours, public.sp_certificate_is_current(c.id) as is_current
            from public.hour_certificates c where c.student_id = pr.id and c.status = 'active') x
          order by x.is_current desc, x.issued_at desc limit 1) as certificate
      from public.profiles pr where pr.id = any(v_students) limit 500) x));
end $$;

-- Supabase grants new functions to the API roles by default: this one is a step of the board, not an entry point.
revoke all on function public.sp_certificate_is_current(uuid) from public, anon, authenticated;
