-- «Quiero entrevistar a …»: a company asks, from a credential it can check, to interview its student (docs/STATUS.md, second
-- innovation after the review of December 2026). Every credential that is shared can bring a company.
--   * Only a company asks, through its owners and managers, and only one that AINDEV verified reaches a student. A company
--     that is still waiting may leave its request written: it leaves the day AINDEV verifies it, never before.
--   * The student decides. Until they accept, the company knows nothing that the credential did not already say; when they
--     accept, each one reads the other's e-mail address. A «no» gives no reasons, and that company waits 90 days to ask again.
--   * A student can turn these requests off (profiles.interviews_open), and hears from nobody else than who holds a valid
--     credential of theirs, finds them in the talent they chose to appear in or already worked with them.
--   * They can report a request, and AINDEV reads which company it is about.
--   * Either side says what came out of it. AINDEV reads all of it: how many were asked for, accepted and led to a job.
--   * AINDEV also hears of each organization that registers, which until now it had to go and look for. The notice leads to it.
-- The table is closed to the API: every reading goes through the functions below.

alter table public.profiles add column interviews_open boolean not null default true;

create table public.interview_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by uuid not null references public.profiles(id),
  credential_id uuid references public.credentials(id) on delete set null,
  kind text not null check (kind in ('job', 'internship', 'project')),
  position text not null check (char_length(position) between 2 and 120),
  message text not null default '' check (char_length(message) <= 600),
  status text not null default 'sent' check (status in ('waiting', 'sent', 'accepted', 'declined', 'withdrawn')),
  student_note text not null default '' check (char_length(student_note) <= 400),
  result text check (result in ('hired', 'not_hired')),
  result_by uuid references public.profiles(id) on delete set null,
  result_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  decided_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status in ('waiting', 'withdrawn') or sent_at is not null),
  check (result is null or status = 'accepted')
);
-- One at a time from each company to each person.
create unique index interview_requests_open_idx on public.interview_requests(organization_id, student_id)
  where status in ('waiting', 'sent') or (status = 'accepted' and result is null);
create index interview_requests_student_idx on public.interview_requests(student_id, created_at desc);
create index interview_requests_organization_idx on public.interview_requests(organization_id, created_at desc);
create index interview_requests_requested_by_idx on public.interview_requests(requested_by);
create index interview_requests_credential_idx on public.interview_requests(credential_id);
create index interview_requests_result_by_idx on public.interview_requests(result_by);
alter table public.interview_requests enable row level security;
revoke all on public.interview_requests from public, anon, authenticated;
-- Something about a request may be wrong, and AINDEV has to know which one.
alter table public.incidents drop constraint incidents_entity_type_check;
alter table public.incidents add constraint incidents_entity_type_check check (entity_type in ('credential','evidence','challenge','profile','validation','interview','other'));

-- Whom the caller may ask: by the code of a credential in force and public, or by their profile if the caller can see it as a
-- company (verified talent, or somebody who takes or took part in one of its challenges).
create function public.sp_interview_student(p jsonb) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_code text := upper(btrim(coalesce(p ->> 'code', ''))); v_student uuid;
begin
  if v_code <> '' then
    select student_id into v_student from public.credentials where code = v_code and status = 'active' and verification_enabled;
  else
    v_student := public.sp_uuid(p, 'student_id');
    if not public.sp_in_talent_pool(v_student) and not exists(
      select 1 from public.assignments s join public.challenges c on c.id = s.challenge_id
        join public.organization_members m on m.organization_id = c.organization_id
      where s.student_id = v_student and s.status in ('active', 'completed') and m.user_id = auth.uid() and m.member_role in ('owner', 'manager')) then
      return null;
    end if;
  end if;
  return (select id from public.profiles where id = v_student and role = 'student' and deleted_at is null);
end $$;

-- The company a person asks for: one they own or manage, a verified one first.
create function public.sp_interview_company() returns public.organizations
language sql stable security definer set search_path = public, pg_temp as $$
  select o.* from public.organization_members m join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid() and o.kind = 'company' and m.member_role in ('owner', 'manager')
  order by o.verification_status = 'verified' desc, m.created_at limit 1
$$;

-- What the page of the button needs to say to whoever opens it, signed in or not. By code it tells the name the credential
-- already shows, and nothing more.
create function public.sp_public_interview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_student uuid := public.sp_interview_student(p); s public.profiles; o public.organizations; r public.interview_requests; v_viewer text;
begin
  if v_student is null then return null; end if;
  select * into s from public.profiles where id = v_student;
  if auth.uid() is null then v_viewer := 'visitor';
  elsif auth.uid() = v_student then v_viewer := 'self';
  else
    o := public.sp_interview_company();
    if o.id is not null then
      v_viewer := 'company';
      select * into r from public.interview_requests where organization_id = o.id and student_id = v_student order by created_at desc limit 1;
    else
      select org.* into o from public.organization_members m join public.organizations org on org.id = m.organization_id
        where m.user_id = auth.uid() and org.kind = 'company' order by m.created_at limit 1;
      v_viewer := case when o.id is not null then 'member' else 'other' end;
    end if;
  end if;
  return jsonb_build_object('name', s.full_name, 'is_demo', s.is_demo, 'open', s.interviews_open, 'viewer', v_viewer,
    'organization', case when o.id is not null then jsonb_build_object('name', o.name, 'status', o.verification_status) end,
    'request', case when r.id is not null then jsonb_build_object('id', r.id, 'status', r.status, 'position', r.position, 'result', r.result) end,
    'can_ask', v_viewer = 'company' and s.interviews_open and o.verification_status <> 'rejected' and (r.id is null or r.status = 'withdrawn'
      or r.result is not null or (r.status = 'declined' and r.decided_at < now() - interval '90 days')));
end $$;

create function public.sp_request_interview(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); o public.organizations := public.sp_interview_company(); s public.profiles; v_person uuid; v_id uuid; v_status text;
  v_kind text := public.sp_choice(p, 'kind', array['job', 'internship', 'project']);
  v_position text := public.sp_text(p, 'position', 2, 120);
  v_message text := public.sp_text(p, 'message', 0, 600);
begin
  if o.id is null then perform public.sp_forbidden('interview_companies_only'); end if;
  if o.verification_status = 'rejected' then perform public.sp_forbidden('interview_not_verified'); end if;
  select * into s from public.profiles where id = public.sp_interview_student(p);
  if not found or not s.interviews_open then perform public.sp_raise('interview_unavailable'); end if;
  if exists(select 1 from public.interview_requests where organization_id = o.id and student_id = s.id
      and (status in ('waiting', 'sent') or (status = 'accepted' and result is null))) then
    perform public.sp_raise('interview_already_asked');
  end if;
  if exists(select 1 from public.interview_requests where organization_id = o.id and student_id = s.id and status = 'declined' and decided_at > now() - interval '90 days') then
    perform public.sp_raise('interview_too_soon');
  end if;
  -- Nobody writes to half a school at once.
  if (select count(*) from public.interview_requests where organization_id = o.id and status in ('waiting', 'sent'))
      >= (case when o.verification_status = 'verified' then 20 else 5 end) then
    perform public.sp_raise('interview_too_many');
  end if;

  v_status := case when o.verification_status = 'verified' then 'sent' else 'waiting' end;
  insert into public.interview_requests(student_id, organization_id, requested_by, credential_id, kind, position, message, status, sent_at)
  values (s.id, o.id, a.id, (select id from public.credentials where code = upper(btrim(coalesce(p ->> 'code', '')))), v_kind, v_position, v_message, v_status,
    case when v_status = 'sent' then now() end)
  returning id into v_id;
  perform public.sp_audit('interview_requested', 'interview', v_id, o.id, null, s.id, '{}'::jsonb, jsonb_build_object('kind', v_kind, 'status', v_status));
  if v_status = 'sent' then
    perform public.sp_notify(s.id, 'interview_requested', jsonb_build_object('organization', o.name, 'position', v_position), '/interviews');
  else
    for v_person in select id from public.profiles where role = 'admin' and deleted_at is null loop
      perform public.sp_notify(v_person, 'interview_waiting', jsonb_build_object('organization', o.name, 'student', s.full_name), '/dashboard#' || o.id);
    end loop;
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status);
exception when unique_violation then
  perform public.sp_raise('interview_already_asked');
end $$;

-- The student's answer reaches whoever asked, or the managers of the company if that person is no longer in it.
create function public.sp_decide_interview(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); r public.interview_requests; v_person uuid; v_stays boolean;
  v_decision text := public.sp_choice(p, 'decision', array['accept', 'decline']); v_note text := public.sp_text(p, 'note', 0, 400);
  v_status text := case v_decision when 'accept' then 'accepted' else 'declined' end;
begin
  select * into r from public.interview_requests where id = public.sp_uuid(p, 'interview_id') for update;
  if not found or r.student_id <> a.id then perform public.sp_forbidden(); end if;
  if r.status <> 'sent' then perform public.sp_raise('interview_closed'); end if;
  update public.interview_requests set status = v_status, student_note = v_note, decided_at = now(), updated_at = now() where id = r.id;
  perform public.sp_audit('interview_decided', 'interview', r.id, r.organization_id, null, a.id, jsonb_build_object('status', 'sent'), jsonb_build_object('status', v_status));
  v_stays := exists(select 1 from public.organization_members where organization_id = r.organization_id and user_id = r.requested_by);
  for v_person in select user_id from public.organization_members where organization_id = r.organization_id
      and case when v_stays then user_id = r.requested_by else member_role in ('owner', 'manager') end loop
    perform public.sp_notify(v_person, case v_decision when 'accept' then 'interview_accepted' else 'interview_declined' end, jsonb_build_object('student', a.full_name, 'position', r.position), '/interviews');
  end loop;
  return jsonb_build_object('id', r.id, 'status', v_status);
end $$;

create function public.sp_withdraw_interview(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.interview_requests;
begin
  perform public.sp_actor();
  select * into r from public.interview_requests where id = public.sp_uuid(p, 'interview_id') for update;
  if not found or not public.sp_is_org_manager(r.organization_id) or public.sp_is_admin() then perform public.sp_forbidden(); end if;
  if r.status not in ('waiting', 'sent') then perform public.sp_raise('interview_closed'); end if;
  update public.interview_requests set status = 'withdrawn', updated_at = now() where id = r.id;
  perform public.sp_audit('interview_withdrawn', 'interview', r.id, r.organization_id, null, r.student_id, jsonb_build_object('status', r.status), jsonb_build_object('status', 'withdrawn'));
  if r.status = 'sent' then
    perform public.sp_notify(r.student_id, 'interview_withdrawn', jsonb_build_object('organization', (select name from public.organizations where id = r.organization_id)), '/interviews');
  end if;
  return jsonb_build_object('id', r.id);
end $$;

-- What came out of it, from whichever side says it. The first «yes» is news for AINDEV.
create function public.sp_save_interview_result(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); r public.interview_requests; v_person uuid; v_result text := public.sp_choice(p, 'result', array['hired', 'not_hired']);
begin
  select * into r from public.interview_requests where id = public.sp_uuid(p, 'interview_id') for update;
  if not found or not (r.student_id = a.id or (public.sp_is_org_manager(r.organization_id) and not public.sp_is_admin())) then perform public.sp_forbidden(); end if;
  if r.status <> 'accepted' then perform public.sp_raise('interview_not_accepted'); end if;
  update public.interview_requests set result = v_result, result_by = a.id, result_at = now(), updated_at = now() where id = r.id;
  perform public.sp_audit('interview_result_saved', 'interview', r.id, r.organization_id, null, r.student_id,
    case when r.result is null then '{}'::jsonb else jsonb_build_object('result', r.result) end, jsonb_build_object('result', v_result));
  if v_result = 'hired' and r.result is distinct from 'hired' then
    for v_person in select id from public.profiles where role = 'admin' and deleted_at is null loop
      perform public.sp_notify(v_person, 'interview_hired', jsonb_build_object('student', (select full_name from public.profiles where id = r.student_id),
        'organization', (select name from public.organizations where id = r.organization_id)), '/admin/outcomes?tab=interviews');
    end loop;
  end if;
  return jsonb_build_object('id', r.id, 'result', v_result);
end $$;

-- One's own interviews: the ones a student was asked for (never one that waits for its company to be verified), or the ones a
-- company asked for. The address of the other side comes only with an accepted one.
create function public.sp_interviews(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); o public.organizations;
begin
  if a.role = 'student' then
    return jsonb_build_object('side', 'student', 'open', a.interviews_open, 'items', (select coalesce(jsonb_agg(x.j order by x.status = 'sent' desc, x.sent_at desc), '[]'::jsonb) from (
      select i.status, i.sent_at, jsonb_build_object('id', i.id, 'status', i.status, 'kind', i.kind, 'position', i.position, 'message', i.message, 'note', i.student_note,
        'result', i.result, 'sent_at', i.sent_at, 'decided_at', i.decided_at,
        'organization', jsonb_build_object('name', org.name, 'industry', org.industry, 'location', org.location, 'website', org.website, 'verified', org.verification_status = 'verified'),
        'contact', jsonb_build_object('name', c.full_name, 'role', c.headline, 'email', case when i.status = 'accepted' then (select u.email from auth.users u where u.id = c.id) end)) as j
      from public.interview_requests i join public.organizations org on org.id = i.organization_id join public.profiles c on c.id = i.requested_by
      where i.student_id = a.id and i.sent_at is not null order by i.sent_at desc limit 50) x));
  end if;
  o := public.sp_interview_company();
  if o.id is null then return jsonb_build_object('side', 'company', 'organization', null, 'items', '[]'::jsonb); end if;
  return jsonb_build_object('side', 'company', 'organization', jsonb_build_object('name', o.name, 'status', o.verification_status),
    'items', (select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
      select i.created_at, jsonb_build_object('id', i.id, 'status', i.status, 'kind', i.kind, 'position', i.position, 'message', i.message, 'note', i.student_note,
        'result', i.result, 'created_at', i.created_at, 'sent_at', i.sent_at, 'decided_at', i.decided_at, 'asked_by', c.full_name,
        'student', jsonb_build_object('name', s.full_name, 'email', case when i.status = 'accepted' then (select u.email from auth.users u where u.id = s.id) end,
          'credential', (select cr.code from public.credentials cr where cr.id = i.credential_id and cr.status = 'active' and cr.verification_enabled))) as j
      from public.interview_requests i join public.profiles s on s.id = i.student_id join public.profiles c on c.id = i.requested_by
      where i.organization_id = o.id order by i.created_at desc limit 50) x));
end $$;

-- AINDEV's view: how many interviews the credentials bring and how many end in a job, and which companies wait to be verified to ask.
create function public.sp_admin_interviews(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_limit int := coalesce(public.sp_num(p, 'limit', 0, 100, false), 50);
begin
  if not public.sp_is_admin() then perform public.sp_forbidden('admin_only'); end if;
  return jsonb_build_object(
    'summary', (select jsonb_build_object('asked', count(*), 'waiting', count(*) filter (where status = 'waiting'), 'sent', count(*) filter (where status = 'sent'),
      'accepted', count(*) filter (where status = 'accepted'), 'declined', count(*) filter (where status = 'declined'),
      'hired', count(*) filter (where result = 'hired'), 'not_hired', count(*) filter (where result = 'not_hired')) from public.interview_requests),
    'items', (select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
      select i.created_at, jsonb_build_object('id', i.id, 'status', i.status, 'kind', i.kind, 'position', i.position, 'result', i.result,
        'result_side', case when i.result is not null then case when i.result_by = i.student_id then 'student' else 'company' end end,
        'organization', o.name, 'student', s.full_name, 'asked_by', c.full_name, 'created_at', i.created_at, 'sent_at', i.sent_at, 'decided_at', i.decided_at, 'result_at', i.result_at) as j
      from public.interview_requests i join public.organizations o on o.id = i.organization_id join public.profiles s on s.id = i.student_id join public.profiles c on c.id = i.requested_by
      order by i.created_at desc limit v_limit) x),
    'waiting_for', (select coalesce(jsonb_object_agg(w.organization_id, w.n), '{}'::jsonb) from (
      select organization_id, count(*) as n from public.interview_requests where status = 'waiting' group by organization_id) w));
end $$;

-- The day AINDEV verifies a company its requests leave. One that has to be verified again (it changed its name) waits as at the
-- beginning, with what it had not been answered; one that is turned down asks nobody.
create function public.sp_on_organization_status() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  if new.verification_status = 'verified' then
    -- Whoever turned these requests off in the meantime is not bothered.
    update public.interview_requests i set status = 'declined', sent_at = now(), decided_at = now(), updated_at = now() from public.profiles s
      where s.id = i.student_id and i.organization_id = new.id and i.status = 'waiting' and not s.interviews_open;
    for r in update public.interview_requests set status = 'sent', sent_at = now(), updated_at = now()
        where organization_id = new.id and status = 'waiting' returning student_id, position loop
      perform public.sp_notify(r.student_id, 'interview_requested', jsonb_build_object('organization', new.name, 'position', r.position), '/interviews');
    end loop;
  else
    update public.interview_requests set status = case new.verification_status when 'rejected' then 'withdrawn' else 'waiting' end, updated_at = now()
      where organization_id = new.id and status in ('waiting', 'sent');
  end if;
  return new;
end $$;
create trigger on_organization_status after update of verification_status on public.organizations
  for each row when (old.verification_status is distinct from new.verification_status) execute function public.sp_on_organization_status();

create function public.sp_on_organization_waiting() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_person uuid;
begin
  for v_person in select id from public.profiles where role = 'admin' and deleted_at is null loop
    perform public.sp_notify(v_person, 'organization_waiting', jsonb_build_object('organization', new.name), '/dashboard#' || new.id);
  end loop;
  return new;
end $$;
create trigger on_organization_waiting after insert on public.organizations
  for each row when (new.verification_status = 'pending') execute function public.sp_on_organization_waiting();

-- The five that follow, as they were (20261002000003, 20261225000002 and 20261225000003), with the interviews added.
create or replace function public.sp_report_incident(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); v_id uuid; v_entity uuid := public.sp_uuid(p, 'entity_id', false);
begin
  if (select count(*) from public.incidents where reported_by = a.id and created_at > now() - interval '1 hour') >= 10 then
    perform public.sp_raise('rate_limited');
  end if;
  -- Of an interview, only one's own: AINDEV reads there which company it is about.
  if p ->> 'entity_type' = 'interview' and not exists(select 1 from public.interview_requests where id = v_entity and student_id = a.id and sent_at is not null) then
    perform public.sp_forbidden();
  end if;
  insert into public.incidents(reported_by, entity_type, entity_id, category, description)
  values (a.id, public.sp_choice(p, 'entity_type', array['credential','evidence','challenge','profile','validation','interview','other'], 'other'),
    v_entity, public.sp_choice(p, 'category', array['incorrect_data','misconduct','privacy','suspected_fraud','technical','other']),
    public.sp_text(p, 'description', 10, 2000))
  returning id into v_id;
  perform public.sp_audit('incident_reported', 'incident', v_id, null, null, a.id);
  return jsonb_build_object('id', v_id);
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
    interviews_open = public.sp_bool(p, 'interviews_open', a.interviews_open)
  where id = a.id;
  perform public.sp_audit('privacy_updated', 'profile', a.id, null, null, a.id,
    jsonb_build_object('skillpass_public', a.skillpass_public, 'open_to_opportunities', a.open_to_opportunities, 'interviews_open', a.interviews_open),
    (select jsonb_build_object('skillpass_public', skillpass_public, 'open_to_opportunities', open_to_opportunities, 'interviews_open', interviews_open) from public.profiles where id = a.id));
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
        'interview_waiting', 'interview_requested', 'interview_accepted', 'interview_declined', 'interview_hired')
       and public.sp_email_active() then
      insert into public.email_outbox(user_id, notification_id, kind, params, link)
      values (new.user_id, new.id, new.kind, new.params, new.link);
    end if;
  exception when others then
    raise warning 'sp_queue_notification_email: %', sqlerrm;
  end;
  return new;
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
revoke all on function public.sp_interview_student(jsonb), public.sp_interview_company(), public.sp_public_interview(jsonb), public.sp_request_interview(jsonb),
  public.sp_decide_interview(jsonb), public.sp_withdraw_interview(jsonb), public.sp_save_interview_result(jsonb), public.sp_interviews(jsonb),
  public.sp_admin_interviews(jsonb), public.sp_on_organization_status(), public.sp_on_organization_waiting() from public, anon, authenticated;
grant execute on function public.sp_public_interview(jsonb) to anon, authenticated;
grant execute on function public.sp_request_interview(jsonb), public.sp_decide_interview(jsonb), public.sp_withdraw_interview(jsonb),
  public.sp_save_interview_result(jsonb), public.sp_interviews(jsonb), public.sp_admin_interviews(jsonb) to authenticated;
