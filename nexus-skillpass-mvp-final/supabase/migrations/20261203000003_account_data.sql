-- SkillPass — "Descargar mis datos" and "Eliminar mi cuenta" (improvement C11; docs/LEGAL.md item 9).
--
-- Export: sp_export_my_data returns, as one JSON document, what SkillPass holds about the caller:
--   account, profile, skills, organizations, invitations, applications, participations, tasks, evidence,
--   hours, validations, assessments, credentials, notifications, consents, requests, incidents, and the
--   audit entries about them (actions and dates only: their details can name other people).
-- Deletion: the database keeps validated work (append-only decisions and audit log, immutable
--   credentials and reviewed evidence), so an account with history cannot simply disappear. Deleting the
--   Auth user now runs sp_forget_account (trigger sp_on_auth_user_deleted), whoever deletes it (the
--   person through sp_delete_my_account, or AINDEV from the Supabase dashboard):
--   * an account with no history is deleted with everything that cascades from it;
--   * otherwise the profile stays as an anonymous record ("Cuenta eliminada", deleted_at) that the
--     work still points to: personal fields, skills, notifications, settings and university requests
--     are deleted; open applications, participations and validation requests are withdrawn or
--     cancelled (reviewers are told); drafts are deleted; evidence stops being public; credentials are
--     revoked and stop being verifiable (their immutable record keeps the name they were issued
--     with); the person leaves their organizations, and an organization left empty is deleted when
--     nothing else refers to it.
--   Either way the Auth user is gone: no sign-in, and the e-mail address is free again.
--   The person deletes their own account only when nothing blocks it (sp_account_deletion_preview):
--   demo and admin accounts, the only owner of a team, a supervisor of an unfinished challenge, and the
--   only member of an organization with unfinished challenges.
-- profiles.id no longer references auth.users: the anonymous record outlives its Auth user on purpose.
-- sp_actor and sp_me ignore deleted profiles, so a leftover access token can no longer act or read itself.

alter table public.profiles add column deleted_at timestamptz;
alter table public.profiles drop constraint profiles_id_fkey;

create or replace function public.sp_actor() returns public.profiles
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r public.profiles;
begin
  if auth.uid() is null then perform public.sp_forbidden('auth_required'); end if;
  select * into r from public.profiles where id = auth.uid() and deleted_at is null;
  if not found then perform public.sp_forbidden('profile_required'); end if;
  return r;
end $$;

-- A deleted account has no session to describe either.
create or replace function public.sp_me(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v jsonb;
begin
  if auth.uid() is null then return null; end if;
  select jsonb_build_object(
    'profile', to_jsonb(pr),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('organization_id', m.organization_id, 'member_role', m.member_role,
        'organization', jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'slug', o.slug,
          'verification_status', o.verification_status, 'is_demo', o.is_demo)) order by o.name)
      from public.organization_members m join public.organizations o on o.id = m.organization_id where m.user_id = auth.uid()), '[]'::jsonb),
    'university', (select jsonb_build_object('id', o.id, 'name', o.name, 'verification_status', o.verification_status)
      from public.organizations o where o.id = pr.university_id),
    'unread_notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null),
    'pending_validations', (select count(*) from public.validation_requests r
      where r.status = 'pending' and r.student_id <> auth.uid() and public.sp_can_review_challenge(r.challenge_id)),
    'pending_invitations', (select count(*) from public.invitations i where i.status = 'pending' and i.email = public.sp_auth_email()))
  into v from public.profiles pr where pr.id = auth.uid() and pr.deleted_at is null;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Export
-- ---------------------------------------------------------------------------
create function public.sp_export_my_data(p jsonb default '{}'::jsonb) returns jsonb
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

-- ---------------------------------------------------------------------------
-- Deletion
-- ---------------------------------------------------------------------------
-- What stops the person from deleting their own account (AINDEV can still delete it from the dashboard).
create function public.sp_account_deletion_blockers(p_user uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select array_remove(array[
    case when pr.is_demo then 'delete_demo_account' end,
    case when pr.role = 'admin' then 'delete_admin_account' end,
    case when exists(select 1 from public.organization_members m where m.user_id = pr.id and m.member_role = 'owner'
        and (select count(*) from public.organization_members x where x.organization_id = m.organization_id and x.member_role = 'owner') = 1
        and (select count(*) from public.organization_members x where x.organization_id = m.organization_id) > 1) then 'delete_last_owner' end,
    case when exists(select 1 from public.challenges c where c.supervisor_id = pr.id and c.status not in ('completed','archived')) then 'delete_supervises_challenges' end,
    case when exists(select 1 from public.organization_members m where m.user_id = pr.id
        and (select count(*) from public.organization_members x where x.organization_id = m.organization_id) = 1
        and exists(select 1 from public.challenges c where c.organization_id = m.organization_id and c.status not in ('completed','archived'))) then 'delete_organization_in_use' end
  ], null)
  from public.profiles pr where pr.id = p_user
$$;

-- What deleting the account would do, for the confirmation dialog.
create function public.sp_account_deletion_preview(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor();
begin
  return jsonb_build_object(
    'blockers', to_jsonb(public.sp_account_deletion_blockers(a.id)),
    'active_credentials', (select count(*) from public.credentials where student_id = a.id and status = 'active'),
    'active_participations', (select count(*) from public.assignments where student_id = a.id and status = 'active'),
    'open_applications', (select count(*) from public.applications where student_id = a.id and status in ('submitted','shortlisted')),
    'organizations', (select coalesce(jsonb_agg(o.name order by o.name), '[]'::jsonb) from public.organization_members m join public.organizations o on o.id = m.organization_id where m.user_id = a.id),
    -- Files of drafts: the person may still delete them from Storage (policy evidence_delete_own_draft); reviewed files stay with the challenge record.
    'draft_files', (select coalesce(jsonb_agg(e.storage_path), '[]'::jsonb) from public.evidence e where e.student_id = a.id and e.status = 'draft' and e.storage_path is not null),
    'kept_files', (select count(*) from public.evidence e where e.student_id = a.id and e.status <> 'draft' and e.storage_path is not null));
end $$;

-- Forgets an account whose Auth user is being deleted. Internal: runs from the trigger below.
create function public.sp_forget_account(p_user uuid) returns text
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

create function public.sp_on_auth_user_deleted() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.sp_forget_account(old.id);
  return old;
end $$;
create trigger sp_on_auth_user_deleted after delete on auth.users
  for each row execute function public.sp_on_auth_user_deleted();

-- The person deletes their own account. The app confirms the password first.
create function public.sp_delete_my_account(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); v_blockers text[];
begin
  if coalesce(p->>'confirm', '') <> 'delete' then perform public.sp_raise('invalid_field', 'confirm'); end if;
  v_blockers := public.sp_account_deletion_blockers(a.id);
  if cardinality(v_blockers) > 0 then perform public.sp_raise(v_blockers[1]); end if;
  delete from auth.users where id = a.id; -- sp_on_auth_user_deleted forgets the account
  return jsonb_build_object('status', 'deleted');
end $$;

-- Supabase grants new functions to the API roles by default: only the three RPCs are callable, and
-- only by signed-in users.
revoke all on function public.sp_export_my_data(jsonb), public.sp_account_deletion_blockers(uuid), public.sp_account_deletion_preview(jsonb),
  public.sp_forget_account(uuid), public.sp_on_auth_user_deleted(), public.sp_delete_my_account(jsonb)
  from public, anon, authenticated;
grant execute on function public.sp_export_my_data(jsonb), public.sp_account_deletion_preview(jsonb), public.sp_delete_my_account(jsonb) to authenticated;
