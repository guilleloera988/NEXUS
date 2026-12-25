-- The answer of a company (20261225000002) carries the name of whoever gave it, so it is personal data too:
--   * it is part of «Ver y descargar mis datos»;
--   * the permission to quote it ends when that person deletes their account: what they said stays with the challenge;
--   * `mine` tells whether the caller gave it. Whoever corrects somebody else's answer puts their own name to it, so the
--     form asks them for the permission again.
-- The three functions as they were (20261225000002 and 20261205000001), with those additions.

create or replace function public.sp_challenge_outcome(p jsonb) returns jsonb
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
        'answered_by', (select full_name from public.profiles where id = o.answered_by), 'mine', o.answered_by = auth.uid()) end);
  end if;
  if o.useful = 'yes' and public.sp_is_participant(c.id) then
    return jsonb_build_object('useful', true, 'quote', case when o.quotable then o.change_note end);
  end if;
  return null;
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
