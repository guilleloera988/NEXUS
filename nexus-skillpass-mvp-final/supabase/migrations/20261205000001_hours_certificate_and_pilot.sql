-- SkillPass — verifiable hours certificate ("constancia de horas") and the university pilot board
-- (improvement C10, docs/STATUS.md).
--
-- Certificate: a student issues it from their own active credentials that have public verification on.
--   It freezes, at issuance, their name, career, verified university (and its hours goal), total verified
--   hours and each credential as public verification shows it (confidential challenges stay masked).
--   It has its own code (CST-YYYY-XXXX-XXXX), and anyone holding the code verifies it: the answer says
--   whether it is in force and whether every credential it lists still is (revoked or hidden ones make it
--   "outdated"). Rows are immutable except revocation; the holder, their university staff and AINDEV read
--   them; nobody writes them through the API. Deleting the account revokes them.
-- Pilot board: for the staff of a verified university (or AINDEV), sp_university_pilot adds to the
--   dashboard what running a pilot needs: the funnel from linked student to certificate, the last 12
--   weeks, progress against the university's hours goal, what needs attention (pending link requests,
--   hours and validations waiting, students who never applied, participations without new hours in 14
--   days) and one row per student. University managers set the goal (organizations.hours_goal, e.g. 480
--   for servicio social) with sp_set_university_hours_goal. Students' individual hours entries stay out:
--   only totals, flags and certificate codes.

alter table public.organizations add column hours_goal smallint check (hours_goal between 1 and 2000);

-- ---------------------------------------------------------------------------
-- Certificates
-- ---------------------------------------------------------------------------
create table public.hour_certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^CST-[0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$'),
  student_id uuid not null references public.profiles(id),
  status text not null default 'active' check (status in ('active','revoked')),
  snapshot jsonb not null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  is_demo boolean not null default false,
  check ((status = 'active' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);
create index hour_certificates_student_idx on public.hour_certificates(student_id, issued_at desc);
alter table public.hour_certificates enable row level security;
create policy hour_certificates_select on public.hour_certificates for select to authenticated
  using (student_id = (select auth.uid()) or public.sp_is_university_staff_for(student_id) or (select public.sp_is_admin()));
revoke all on public.hour_certificates from public, anon, authenticated;
grant select on public.hour_certificates to authenticated;

-- A certificate never changes, except that it may be revoked once.
create function public.sp_guard_hour_certificate() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'sp:certificate_immutable' using errcode = '42501'; end if;
  if new.id is distinct from old.id or new.code is distinct from old.code or new.student_id is distinct from old.student_id
     or new.snapshot is distinct from old.snapshot or new.issued_at is distinct from old.issued_at or new.is_demo is distinct from old.is_demo
     or (old.status = 'revoked' and (new.status is distinct from old.status or new.revoked_at is distinct from old.revoked_at)) then
    raise exception 'sp:certificate_immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger sp_guard_hour_certificate before update or delete on public.hour_certificates
  for each row execute function public.sp_guard_hour_certificate();

-- What a certificate issued now would say. Credentials as public verification shows them.
create function public.sp_certificate_snapshot(p_student uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'student_name', pr.full_name,
    'career', nullif(btrim(pr.career), ''),
    'semester', pr.semester,
    'university', u.name,
    'hours_goal', u.hours_goal,
    'total_hours', coalesce((select sum((cr.snapshot->>'verified_hours')::numeric) from public.credentials cr
      where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled), 0),
    'credentials', coalesce((select jsonb_agg(public.sp_credential_public_json(cr.id) - 'public_evidence' - 'status' - 'revoked_at' - 'is_demo' - 'issuer'
      order by cr.issued_at) from public.credentials cr where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled), '[]'::jsonb),
    'issuer', 'SkillPass · AINDEV')
  from public.profiles pr
  left join public.organizations u on u.id = pr.university_id and u.kind = 'university' and u.verification_status = 'verified'
  where pr.id = p_student
$$;

create function public.sp_new_certificate_code() returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v text;
begin
  loop
    v := 'CST-' || to_char(now(), 'YYYY') || '-' || public.sp_random_hex(4) || '-' || public.sp_random_hex(4);
    exit when not exists(select 1 from public.hour_certificates where code = v);
  end loop;
  return v;
end $$;

create function public.sp_issue_hour_certificate(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); v_snapshot jsonb; v_code text; v_id uuid;
begin
  if a.role <> 'student' then perform public.sp_forbidden(); end if;
  v_snapshot := public.sp_certificate_snapshot(a.id);
  if jsonb_array_length(v_snapshot->'credentials') = 0 then perform public.sp_raise('certificate_no_credentials'); end if;
  -- Nothing changed since the last one: hand that one back instead of a duplicate.
  select code into v_code from public.hour_certificates where student_id = a.id and status = 'active' and snapshot = v_snapshot
    order by issued_at desc limit 1;
  if v_code is not null then return jsonb_build_object('code', v_code, 'existing', true); end if;
  if (select count(*) from public.hour_certificates where student_id = a.id and issued_at > now() - interval '1 day') >= 5 then
    perform public.sp_raise('certificate_daily_limit');
  end if;
  v_code := public.sp_new_certificate_code();
  insert into public.hour_certificates(code, student_id, snapshot, is_demo) values (v_code, a.id, v_snapshot, a.is_demo) returning id into v_id;
  perform public.sp_audit('hour_certificate_issued', 'hour_certificate', v_id, null, null, a.id, '{}'::jsonb,
    jsonb_build_object('code', v_code, 'total_hours', v_snapshot->'total_hours'));
  return jsonb_build_object('code', v_code, 'existing', false);
end $$;

-- The student's page: what a new certificate would say, and the ones already issued.
create function public.sp_my_hour_certificates(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor();
begin
  if a.role <> 'student' then return null; end if;
  return jsonb_build_object(
    'preview', public.sp_certificate_snapshot(a.id),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'status', c.status, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at,
        'total_hours', c.snapshot->'total_hours', 'credentials', jsonb_array_length(c.snapshot->'credentials')) order by c.issued_at desc), '[]'::jsonb)
      from public.hour_certificates c where c.student_id = a.id));
end $$;

-- Public verification by code (anon): the frozen content plus whether it, and each credential it lists, still holds.
create function public.sp_public_hour_certificate(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.hour_certificates; v_code text := upper(btrim(coalesce(p->>'code', ''))); v_now jsonb;
begin
  if v_code !~ '^CST-[0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$' then return null; end if;
  select * into c from public.hour_certificates where code = v_code;
  if not found then return null; end if;
  select coalesce(jsonb_object_agg(x.code, coalesce(
           (select case when cr.status = 'revoked' then 'revoked' when cr.verification_enabled then 'valid' else 'hidden' end
            from public.credentials cr where cr.code = x.code), 'hidden')), '{}'::jsonb)
    into v_now from (select e->>'code' as code from jsonb_array_elements(c.snapshot->'credentials') e) x;
  return jsonb_build_object(
    'code', c.code, 'status', c.status, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at, 'is_demo', c.is_demo,
    'certificate', c.snapshot, 'credentials_now', v_now,
    'verification', jsonb_build_object(
      'status', case when c.status = 'revoked' then 'revoked'
                     when exists(select 1 from jsonb_each_text(v_now) s where s.value <> 'valid') then 'outdated' else 'valid' end,
      'checked_at', now()));
end $$;

-- ---------------------------------------------------------------------------
-- Pilot board
-- ---------------------------------------------------------------------------
create function public.sp_set_university_hours_goal(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.organizations; v_goal int;
begin
  perform public.sp_actor();
  select * into o from public.organizations where id = public.sp_uuid(p, 'organization_id') for update;
  if not found or o.kind <> 'university' or not (public.sp_is_org_manager(o.id) or public.sp_is_admin()) then perform public.sp_forbidden(); end if;
  begin
    v_goal := nullif(btrim(coalesce(p->>'hours_goal', '')), '')::int;
  exception when others then
    perform public.sp_raise('invalid_field', 'hours_goal');
  end;
  if v_goal is not null and (v_goal < 1 or v_goal > 2000) then perform public.sp_raise('invalid_field', 'hours_goal'); end if;
  update public.organizations set hours_goal = v_goal where id = o.id;
  perform public.sp_audit('hours_goal_changed', 'organization', o.id, o.id, null, null,
    jsonb_build_object('hours_goal', o.hours_goal), jsonb_build_object('hours_goal', v_goal));
  return jsonb_build_object('id', o.id, 'hours_goal', v_goal);
end $$;

create function public.sp_university_pilot(p jsonb default '{}'::jsonb) returns jsonb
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
      'certified', (select count(distinct student_id) from public.hour_certificates where student_id = any(v_students) and status = 'active')),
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
        (select jsonb_build_object('code', c.code, 'issued_at', c.issued_at, 'total_hours', c.snapshot->'total_hours')
          from public.hour_certificates c where c.student_id = pr.id and c.status = 'active' order by c.issued_at desc limit 1) as certificate
      from public.profiles pr where pr.id = any(v_students) limit 500) x));
end $$;

-- ---------------------------------------------------------------------------
-- Account data (20261203000003): certificates are part of the export, and deleting the account revokes them.
-- ---------------------------------------------------------------------------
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

-- Supabase grants new functions to the API roles by default: helpers stay internal; the public
-- verification is open to anon, the rest only to signed-in users.
revoke all on function public.sp_guard_hour_certificate(), public.sp_certificate_snapshot(uuid), public.sp_new_certificate_code(),
  public.sp_issue_hour_certificate(jsonb), public.sp_my_hour_certificates(jsonb), public.sp_public_hour_certificate(jsonb),
  public.sp_set_university_hours_goal(jsonb), public.sp_university_pilot(jsonb)
  from public, anon, authenticated;
grant execute on function public.sp_issue_hour_certificate(jsonb), public.sp_my_hour_certificates(jsonb),
  public.sp_set_university_hours_goal(jsonb), public.sp_university_pilot(jsonb) to authenticated;
grant execute on function public.sp_public_hour_certificate(jsonb) to anon, authenticated;
