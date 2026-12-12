-- SkillPass — residual risks R-2, R-4 and R-6 of the security review (docs/SECURITY.md §6).
--
-- R-2 · Owners and managers change a member's role (sp_set_member_role). Before, only AINDEV could
--   (sp_admin_set_member). Owner rules: only an owner (or AINDEV) names an owner or changes one, nobody
--   changes their own role, and an organization never runs out of owners. A company account follows its
--   role there: a supervisor uses the supervisor view (and its second factor), an owner or manager the
--   company view. The person is told (in the platform, and by e-mail once e-mails are on).
-- R-4 · Teammates see each other's submitted work, never how it was reviewed. evidence_select no longer
--   lets a teammate read the row of a teammate's evidence (status, reviewer, review date and comment
--   travelled with it); the workspace lists that work through sp_team_evidence, with the status shown as
--   submitted and the review left out, and files and links still open through sp_can_open_evidence. A
--   deliverable still shows the team whether it has approved work (team progress), not whose or how much.
-- R-6 · A challenge whose credentials are confidential leaves the catalog of signed-in users once its call
--   for applications closes: from then on only its organization, its applicants and participants, and
--   AINDEV can read it, so a masked credential cannot be matched against it. The talent pool no longer
--   counts credentials whose holder turned public verification off.
-- CREATE OR REPLACE keeps each existing function's owner and EXECUTE grants.

-- ---------------------------------------------------------------------------
-- R-2 · owners and managers change a member's role
-- ---------------------------------------------------------------------------
create function public.sp_set_member_role(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); o public.organizations; t public.profiles;
  v_org uuid := public.sp_uuid(p, 'organization_id'); v_user uuid := public.sp_uuid(p, 'user_id');
  v_old text; v_new text; v_owner boolean;
begin
  if not public.sp_is_org_manager(v_org) then perform public.sp_forbidden(); end if;
  select * into o from public.organizations where id = v_org for update; -- serializes the owner count below
  if not found or o.kind = 'aindev' then perform public.sp_forbidden(); end if;
  v_new := public.sp_choice(p, 'member_role', case when o.kind = 'company' then array['owner','manager','supervisor'] else array['owner','manager','staff'] end);
  select member_role into v_old from public.organization_members where organization_id = o.id and user_id = v_user;
  if v_old is null then perform public.sp_raise('not_found'); end if;
  if v_user = a.id then perform public.sp_raise('own_member_role'); end if;
  v_owner := public.sp_is_admin() or exists(select 1 from public.organization_members
    where organization_id = o.id and user_id = a.id and member_role = 'owner');
  if (v_new = 'owner' or v_old = 'owner') and not v_owner then perform public.sp_forbidden(); end if;
  if v_new = v_old then return jsonb_build_object('id', v_user, 'member_role', v_new, 'changed', false); end if;
  if v_old = 'owner' and (select count(*) from public.organization_members where organization_id = o.id and member_role = 'owner') <= 1 then
    perform public.sp_raise('last_owner');
  end if;

  update public.organization_members set member_role = v_new where organization_id = o.id and user_id = v_user;
  select * into t from public.profiles where id = v_user;
  if o.kind = 'company' and v_new = 'supervisor' and t.role = 'company' then
    update public.profiles set role = 'supervisor' where id = v_user;
  elsif o.kind = 'company' and v_new in ('owner','manager') and t.role = 'supervisor' then
    update public.profiles set role = 'company' where id = v_user;
  end if;
  perform public.sp_audit('member_role_changed', 'organization', o.id, o.id, null, v_user,
    jsonb_build_object('member_role', v_old), jsonb_build_object('member_role', v_new));
  perform public.sp_notify(v_user, 'member_role_changed', jsonb_build_object('organization', o.name, 'role', v_new, 'by', a.full_name), '/organization');
  return jsonb_build_object('id', v_user, 'member_role', v_new, 'changed', true);
end $$;

-- Role changes reach the person by e-mail too once e-mail notices are on (as in 20261205000002, plus 'member_role_changed').
create or replace function public.sp_queue_notification_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if new.kind in ('application_received', 'application_shortlisted', 'application_rejected', 'challenge_assigned',
        'validation_requested', 'validation_completed', 'credential_issued', 'credential_revoked', 'challenge_invitation',
        'organization_membership', 'organization_status', 'assignment_ended', 'university_request',
        'university_membership_approved', 'university_membership_rejected', 'university_membership_removed', 'app_error',
        'member_role_changed')
       and public.sp_email_active() then
      insert into public.email_outbox(user_id, notification_id, kind, params, link)
      values (new.user_id, new.id, new.kind, new.params, new.link);
    end if;
  exception when others then
    raise warning 'sp_queue_notification_email: %', sqlerrm;
  end;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- R-4 · a teammate's review stays between them and the reviewers
-- ---------------------------------------------------------------------------
-- The row (with its review) is read by its author, AINDEV and, once submitted, the challenge reviewers.
alter policy evidence_select on public.evidence
  using (student_id = (select auth.uid()) or (select public.sp_is_admin())
         or (status <> 'draft' and public.sp_can_review_challenge(challenge_id)));

-- Who may open an evidence item (its file or link): the same people, plus teammates once it was submitted.
create function public.sp_can_open_evidence(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.evidence e where e.id = p_evidence
    and (e.student_id = auth.uid() or public.sp_is_admin()
         or (e.status <> 'draft' and (public.sp_can_review_challenge(e.challenge_id) or public.sp_is_participant(e.challenge_id)))))
$$;

-- Storage asks this for every evidence file a signed-in user opens (policy evidence_select_visible).
create function public.sp_can_read_evidence_object(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.evidence e where e.storage_path = p_name and public.sp_can_open_evidence(e.id)
    and (e.scanned_at is not null or not public.sp_scan_required()))
$$;

-- Signed-in download lookup: as in 20261105000001, with the visibility rule stated here instead of read from RLS.
create or replace function public.sp_evidence_file(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', e.id, 'storage_path', e.storage_path, 'file_name', e.file_name, 'mime_type', e.mime_type, 'url', e.url,
    'quarantined', e.storage_path is not null and e.scanned_at is null and e.student_id is distinct from auth.uid() and public.sp_scan_required())
  from public.evidence e where e.id = nullif(p->>'evidence_id', '')::uuid and public.sp_can_open_evidence(e.id)
$$;

-- The submitted work of the caller's teammates, as the workspace lists it: the status reads 'submitted', and the
-- reviewer, review date, comment and publication choice (only approved work can be public) are left out.
-- Empty for anyone who is not a participant, and for reviewers, who read the rows themselves.
create function public.sp_team_evidence(p_challenge uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'challenge_id', e.challenge_id, 'assignment_id', e.assignment_id, 'student_id', e.student_id, 'student_name', pr.full_name,
      'deliverable_id', e.deliverable_id, 'task_id', e.task_id, 'title', e.title, 'description', e.description, 'kind', e.kind, 'url', e.url,
      'has_file', e.storage_path is not null, 'file_name', e.file_name, 'mime_type', e.mime_type, 'size_bytes', e.size_bytes,
      'version', e.version, 'previous_id', e.previous_id, 'status', 'submitted', 'is_public', false,
      'review_comment', '', 'reviewed_by', null, 'reviewed_at', null, 'review_hidden', true,
      'submitted_at', e.submitted_at, 'created_at', e.created_at, 'updated_at', coalesce(e.submitted_at, e.created_at), 'is_mine', false,
      'competency_ids', (select coalesce(jsonb_agg(ec.competency_id), '[]'::jsonb) from public.evidence_competencies ec where ec.evidence_id = e.id))
    order by e.created_at desc), '[]'::jsonb)
  from public.evidence e join public.profiles pr on pr.id = e.student_id
  where e.challenge_id = p_challenge and e.status <> 'draft' and e.student_id <> auth.uid()
    and public.sp_is_participant(p_challenge) and not public.sp_can_review_challenge(p_challenge)
$$;

-- Deliverable progress for a participant: their own evidence plus the team's submitted work, and whether the
-- deliverable has approved work at all (0 or 1, never whose or how many).
create function public.sp_team_deliverable_progress(p_challenge uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(d.id::text, jsonb_build_object(
      'evidence_total', (select count(*) from public.evidence e where e.deliverable_id = d.id and (e.student_id = auth.uid() or e.status <> 'draft')),
      'evidence_approved', case when exists(select 1 from public.evidence e where e.deliverable_id = d.id and e.status = 'approved') then 1 else 0 end)), '{}'::jsonb)
  from public.challenge_deliverables d
  where d.challenge_id = p_challenge and public.sp_is_participant(p_challenge)
$$;

-- As in 20261002000004, except the deliverable counts and the evidence list of a participant (see above).
create or replace function public.sp_workspace(p jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); c public.challenges; v_review boolean; v_asg public.assignments; v_progress jsonb := '{}'::jsonb;
begin
  select * into c from public.challenges where id = nullif(p->>'challenge_id', '')::uuid;
  if not found then return null; end if;
  v_review := public.sp_can_review_challenge(c.id);
  select * into v_asg from public.assignments where challenge_id = c.id and student_id = v_uid;
  if not v_review and (v_asg.id is null or v_asg.status = 'withdrawn') then
    return jsonb_build_object('forbidden', true);
  end if;
  if not v_review then v_progress := public.sp_team_deliverable_progress(c.id); end if;
  return jsonb_build_object(
    'role_view', case when v_review then 'reviewer' else 'participant' end,
    'challenge', to_jsonb(c) || jsonb_build_object(
      'organization', (select jsonb_build_object('id', o.id, 'name', o.name, 'verification_status', o.verification_status) from public.organizations o where o.id = c.organization_id),
      'supervisor', (select jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'headline', pr.headline) from public.profiles pr where pr.id = c.supervisor_id)),
    'competencies', (select coalesce(jsonb_agg(public.sp_competency_json(k) || jsonb_build_object('required_level', cc.required_level) order by k.name_en), '[]'::jsonb)
      from public.challenge_competencies cc join public.competencies k on k.id = cc.competency_id where cc.challenge_id = c.id),
    'deliverables', (select coalesce(jsonb_agg(to_jsonb(d) || case when v_review then jsonb_build_object(
        'evidence_total', (select count(*) from public.evidence e where e.deliverable_id = d.id),
        'evidence_approved', (select count(*) from public.evidence e where e.deliverable_id = d.id and e.status = 'approved'))
        else coalesce(v_progress -> (d.id::text), jsonb_build_object('evidence_total', 0, 'evidence_approved', 0)) end order by d.sort_order), '[]'::jsonb)
      from public.challenge_deliverables d where d.challenge_id = c.id),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('assignee_name', pr.full_name) order by t.status = 'done', t.due_date nulls last, t.sort_order), '[]'::jsonb)
      from public.tasks t left join public.profiles pr on pr.id = t.assignee_id where t.challenge_id = c.id),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('assignment_id', a.id, 'student_id', a.student_id, 'full_name', pr.full_name, 'career', pr.career,
        'team_role', a.team_role, 'status', a.status, 'is_me', a.student_id = v_uid,
        'verified_hours', case when v_review or a.student_id = v_uid then (select coalesce(sum(verified_hours), 0) from public.vath_entries v
          where v.assignment_id = a.id and v.status in ('verified','adjusted')) end,
        'pending_hours', case when v_review or a.student_id = v_uid then (select coalesce(sum(submitted_hours), 0) from public.vath_entries v
          where v.assignment_id = a.id and v.status = 'submitted') end,
        'credential_code', (select code from public.credentials cr where cr.assignment_id = a.id and cr.status = 'active')) order by pr.full_name), '[]'::jsonb)
      from public.assignments a join public.profiles pr on pr.id = a.student_id where a.challenge_id = c.id and a.status in ('active','completed')),
    'my_assignment', to_jsonb(v_asg),
    -- RLS gives a reviewer the submitted work and a participant their own; teammates' work comes masked.
    'evidence', (select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
        select e.created_at, to_jsonb(e) - 'storage_path' || jsonb_build_object(
          'student_name', pr.full_name, 'is_mine', e.student_id = v_uid, 'has_file', e.storage_path is not null,
          'competency_ids', (select coalesce(jsonb_agg(ec.competency_id), '[]'::jsonb) from public.evidence_competencies ec where ec.evidence_id = e.id)) as j
        from public.evidence e join public.profiles pr on pr.id = e.student_id where e.challenge_id = c.id
        union all
        select (m.j->>'created_at')::timestamptz, m.j
        from jsonb_array_elements(case when v_review then '[]'::jsonb else public.sp_team_evidence(c.id) end) as m(j)) x),
    'vath', (select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object('student_name', pr.full_name, 'is_mine', v.student_id = v_uid,
        'evidence_ids', (select coalesce(jsonb_agg(ve.evidence_id), '[]'::jsonb) from public.vath_entry_evidence ve where ve.vath_entry_id = v.id),
        'validator_name', (select full_name from public.profiles x where x.id = v.validated_by))
        order by v.activity_date desc, v.created_at desc), '[]'::jsonb)
      from public.vath_entries v join public.profiles pr on pr.id = v.student_id where v.challenge_id = c.id),
    'requests', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('student_name', pr.full_name,
        'completed_by_name', (select full_name from public.profiles x where x.id = r.completed_by),
        'items', (select count(*) from public.validation_request_items i where i.request_id = r.id),
        'credential_code', (select code from public.credentials cr where cr.id = r.issued_credential_id)) order by r.created_at desc), '[]'::jsonb)
      from public.validation_requests r join public.profiles pr on pr.id = r.student_id where r.challenge_id = c.id),
    'assessments', (select coalesce(jsonb_agg(jsonb_build_object('id', ca.id, 'competency_id', ca.competency_id, 'level', ca.level, 'comment', ca.comment,
        'created_at', ca.created_at, 'student_id', ca.student_id, 'assessor_name', pr.full_name) order by ca.created_at desc), '[]'::jsonb)
      from public.competency_assessments ca left join public.profiles pr on pr.id = ca.assessor_id where ca.challenge_id = c.id),
    'credential', (select jsonb_build_object('id', cr.id, 'code', cr.code, 'status', cr.status, 'issued_at', cr.issued_at)
      from public.credentials cr where cr.assignment_id = v_asg.id),
    'activity', public.sp_activity_feed(c.id));
end $$;

-- Storage: teammates keep opening each other's submitted files through sp_can_read_evidence_object.
do $outer$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema not present; skipping';
    return;
  end if;
  execute 'drop policy if exists evidence_select_visible on storage.objects';
  execute $p$
    create policy evidence_select_visible on storage.objects for select to authenticated
    using (
      bucket_id = 'evidence'
      and ((storage.foldername(name))[1] = (select auth.uid())::text or public.sp_can_read_evidence_object(name)))
  $p$;
end
$outer$;

-- ---------------------------------------------------------------------------
-- R-6 · confidential challenges leave the catalog when their call closes
-- ---------------------------------------------------------------------------
create or replace function public.sp_can_view_challenge(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists(
    select 1 from public.challenges c
    where c.id = p_challenge and (
      c.status in ('published','recruiting')
      or (c.status in ('active','under_review','completed') and c.publication_policy <> 'confidential')
      or public.sp_is_admin()
      or public.sp_is_org_member(c.organization_id)
      or exists(select 1 from public.applications a where a.challenge_id = c.id and a.student_id = auth.uid())
      or public.sp_is_participant(c.id)))
$$;

-- As in 20261008000001, counting only credentials their holder keeps publicly verifiable.
create or replace function public.sp_talent(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_q text := nullif(btrim(coalesce(p->>'q', '')), ''); v_comp uuid := nullif(p->>'competency_id', '')::uuid;
  v_verified boolean := coalesce((p->>'verified_only')::boolean, false); v_min numeric := coalesce(nullif(p->>'min_vath', '')::numeric, 0);
  v_career text := nullif(btrim(coalesce(p->>'career', '')), ''); v_uni uuid := nullif(p->>'university_id', '')::uuid;
  v_avail text := nullif(p->>'availability', ''); v_challenge uuid := nullif(p->>'challenge_id', '')::uuid;
  v_sort text := coalesce(nullif(p->>'sort', ''), 'name');
  v_admin boolean := public.sp_is_admin(); v_challenge_visible boolean;
begin
  if not (v_admin or exists(select 1 from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.user_id = auth.uid() and o.kind = 'company' and o.verification_status = 'verified')) then
    return jsonb_build_object('items', '[]'::jsonb, 'allowed', false);
  end if;
  v_challenge_visible := v_challenge is not null and public.sp_can_review_challenge(v_challenge);
  return jsonb_build_object('allowed', true, 'items', (select coalesce(jsonb_agg(x order by
      case when v_sort = 'vath' then -x.verified_vath else 0 end, x.full_name), '[]'::jsonb) from (
    select pr.id, pr.full_name, pr.headline, pr.career, pr.semester, pr.availability, pr.hours_per_week, pr.is_demo,
      (select name from public.organizations o where o.id = pr.university_id and (o.verification_status = 'verified' or v_admin)) as university,
      (select coalesce(sum((cr.snapshot->>'verified_hours')::numeric), 0) from public.credentials cr
        where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled) as verified_vath,
      (select count(*) from public.credentials cr where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled) as credentials,
      (select coalesce(jsonb_agg(z order by z.level desc, z.name_en), '[]'::jsonb) from (
        select k->>'competency_id' as id, k->>'slug' as slug, k->>'name_es' as name_es, k->>'name_en' as name_en, max((k->>'level')::int) as level
        from public.credentials cr, jsonb_array_elements(cr.snapshot->'competencies') k
        where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled group by 1, 2, 3, 4) z) as verified_competencies,
      (select coalesce(jsonb_agg(public.sp_competency_json(k) order by k.name_en), '[]'::jsonb)
        from public.declared_skills ds join public.competencies k on k.id = ds.competency_id where ds.student_id = pr.id) as declared_skills
    from public.profiles pr
    where pr.role = 'student' and pr.open_to_opportunities and pr.onboarding_completed
      and (v_q is null or pr.full_name ilike '%' || v_q || '%' or pr.headline ilike '%' || v_q || '%' or pr.career ilike '%' || v_q || '%')
      and (v_career is null or pr.career ilike '%' || v_career || '%')
      and (v_uni is null or pr.university_id = v_uni)
      and (v_avail is null or pr.availability = v_avail)
      and (v_challenge is null or exists(select 1 from public.credentials cr where cr.student_id = pr.id and cr.challenge_id = v_challenge
        and cr.status = 'active' and cr.verification_enabled and (v_challenge_visible or cr.snapshot->>'publication_policy' <> 'confidential')))
      and (v_comp is null or (
        exists(select 1 from public.credentials cr, jsonb_array_elements(cr.snapshot->'competencies') k
          where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled and k->>'competency_id' = v_comp::text)
        or (not v_verified and exists(select 1 from public.declared_skills ds where ds.student_id = pr.id and ds.competency_id = v_comp))))
      and (not v_verified or exists(select 1 from public.credentials cr where cr.student_id = pr.id and cr.status = 'active' and cr.verification_enabled))
    limit 200) x where x.verified_vath >= v_min));
end $$;

-- Supabase grants new functions to the API roles by default: the rule helper stays internal; the role change, the
-- workspace helpers and the storage check (both called as the signed-in user) are open to signed-in users only.
revoke all on function public.sp_set_member_role(jsonb), public.sp_can_open_evidence(uuid), public.sp_can_read_evidence_object(text),
  public.sp_team_evidence(uuid), public.sp_team_deliverable_progress(uuid)
  from public, anon, authenticated;
grant execute on function public.sp_set_member_role(jsonb), public.sp_can_read_evidence_object(text),
  public.sp_team_evidence(uuid), public.sp_team_deliverable_progress(uuid)
  to authenticated;
