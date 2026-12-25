-- SkillPass — residual risks R-1, R-3 and R-5 of the security review (docs/SECURITY.md §6).
--
-- R-1 · Organization invitations need an explicit answer. Before, an invitation of a verified
--   organization attached the account on its own: at sign-up (sp_handle_new_user) or at the next
--   sign-in (sp_accept_invitations). Now the person sees it (onboarding, dashboard, notification) and
--   accepts or declines it (sp_respond_invitation). A member can also leave on their own
--   (sp_leave_organization), under the same guards as a removal: never the last owner, never someone
--   who still supervises an open challenge.
-- R-3 · The competencies of a challenge are frozen once it has applications that were not withdrawn.
--   Reviewers see each applicant's Skills Match, computed against those competencies; changing them and
--   reading the new scores revealed, one competency at a time, what the applicant had verified.
-- R-5 · A challenge's publication policy only ever becomes stricter for the credentials it already
--   issued. Before, credentials kept the policy of their snapshot, so turning a challenge confidential
--   after issuing left them public. Now the snapshot follows a stricter policy (public_allowed <
--   summary_only < confidential), never a looser one, and every reader of the snapshot (public
--   verification, SkillPass, talent pool, Open Badges, public evidence files) applies it at once.
--   Already downloaded signed badges cannot be recalled; the holder is notified.
-- CREATE OR REPLACE keeps each existing function's owner and EXECUTE grants.

-- ---------------------------------------------------------------------------
-- R-5 · stricter publication reaches issued credentials
-- ---------------------------------------------------------------------------
create function public.sp_publication_rank(p_policy text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case p_policy when 'confidential' then 2 when 'summary_only' then 1 else 0 end
$$;

-- A credential's lineage and snapshot never change, except that its publication policy may become
-- stricter (and nothing else in the snapshot with it). Revocation is final.
create or replace function public.sp_guard_credential() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'sp:credential_immutable' using errcode = '42501'; end if;
  if new.code is distinct from old.code or new.student_id is distinct from old.student_id
     or new.challenge_id is distinct from old.challenge_id or new.assignment_id is distinct from old.assignment_id
     or new.organization_id is distinct from old.organization_id or new.request_id is distinct from old.request_id
     or new.issued_by is distinct from old.issued_by or new.issued_at is distinct from old.issued_at
     or (new.snapshot is distinct from old.snapshot and not (
           new.snapshot - 'publication_policy' = old.snapshot - 'publication_policy'
           and public.sp_publication_rank(new.snapshot->>'publication_policy') > public.sp_publication_rank(old.snapshot->>'publication_policy')))
     or new.is_demo is distinct from old.is_demo
     or (old.status = 'revoked' and (new.status is distinct from old.status or new.revoked_at is distinct from old.revoked_at
         or new.revocation_reason is distinct from old.revocation_reason)) then
    raise exception 'sp:credential_immutable' using errcode = '42501';
  end if;
  return new;
end $$;

create function public.sp_tighten_credential_publication() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ids uuid[]; cr record;
begin
  if public.sp_publication_rank(new.publication_policy) <= public.sp_publication_rank(old.publication_policy) then return null; end if;
  select array_agg(id) into v_ids from public.credentials
    where challenge_id = new.id and public.sp_publication_rank(snapshot->>'publication_policy') < public.sp_publication_rank(new.publication_policy);
  if v_ids is null then return null; end if;
  update public.credentials set snapshot = jsonb_set(snapshot, '{publication_policy}', to_jsonb(new.publication_policy)) where id = any(v_ids);
  for cr in select id, code, student_id from public.credentials where id = any(v_ids) loop
    perform public.sp_audit('credential_publication_tightened', 'credential', cr.id, new.organization_id, new.id, cr.student_id,
      jsonb_build_object('publication_policy', old.publication_policy), jsonb_build_object('publication_policy', new.publication_policy));
    perform public.sp_notify(cr.student_id, 'credential_publication_tightened', jsonb_build_object('code', cr.code), '/my-skillpass');
  end loop;
  return null;
end $$;
create trigger sp_tighten_credential_publication after update of publication_policy on public.challenges
  for each row execute function public.sp_tighten_credential_publication();

-- ---------------------------------------------------------------------------
-- R-3 · competencies are frozen while a challenge has applications
-- ---------------------------------------------------------------------------
-- AFTER row triggers: sp_save_challenge re-upserts unchanged competencies (ON CONFLICT DO UPDATE with
-- the same level), which must keep working; only a real insert, change or removal is refused.
create function public.sp_guard_challenge_competencies() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_challenge uuid := coalesce(new.challenge_id, old.challenge_id);
begin
  if tg_op = 'UPDATE' and new.competency_id = old.competency_id and new.required_level = old.required_level then return null; end if;
  if exists(select 1 from public.applications where challenge_id = v_challenge and status <> 'withdrawn')
     and exists(select 1 from public.challenges where id = v_challenge) -- not a cascade from deleting the challenge
     and not public.sp_is_admin() then
    perform public.sp_raise('competencies_locked', 'competencies');
  end if;
  return null;
end $$;
create trigger sp_guard_challenge_competencies after insert or update or delete on public.challenge_competencies
  for each row execute function public.sp_guard_challenge_competencies();

-- ---------------------------------------------------------------------------
-- R-1 · invitations are accepted or declined explicitly; members may leave
-- ---------------------------------------------------------------------------
alter table public.invitations drop constraint invitations_status_check;
alter table public.invitations add constraint invitations_status_check check (status in ('pending','accepted','declined','revoked'));

-- An account of the kind an organization needs: company (or supervisor) for a company, university for a university.
create function public.sp_invitation_fits(p_kind text, p_role text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select (p_kind = 'company' and p_role in ('company','supervisor')) or (p_kind = 'university' and p_role = 'university')
$$;

-- Sign-up only creates the profile, of the type the person chose. Invitations wait for an answer.
create or replace function public.sp_handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type text := coalesce(new.raw_user_meta_data->>'account_type', 'student');
  v_name text := left(btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), 160);
begin
  if v_type not in ('student','company','university') then v_type := 'student'; end if;
  if v_name = '' then v_name := left(split_part(coalesce(new.email, 'usuario'), '@', 1), 160); end if;
  if v_name = '' then v_name := 'Usuario'; end if;
  insert into public.profiles(id, role, full_name, slug)
  values (new.id, v_type, v_name, left(public.sp_slugify(v_name), 70) || '-' || lower(public.sp_random_hex(6)));
  return new;
end $$;

-- Kept for app versions that still call it after sign-in: it no longer accepts anything.
create or replace function public.sp_accept_invitations(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.sp_actor();
  return jsonb_build_object('accepted', 0);
end $$;

-- Same checks and answers as before; an existing account that could accept now also gets a notice.
create or replace function public.sp_invite_member(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); o public.organizations;
  v_email text := lower(public.sp_text(p, 'email', 5, 254)); v_role text;
begin
  select * into o from public.organizations where id = public.sp_uuid(p, 'organization_id');
  if not found or not public.sp_is_org_manager(o.id) or o.kind = 'aindev' then perform public.sp_forbidden(); end if;
  if o.verification_status <> 'verified' then perform public.sp_raise('organization_not_verified'); end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then perform public.sp_raise('invalid_field', 'email'); end if;
  v_role := public.sp_choice(p, 'member_role', case when o.kind = 'company' then array['manager','supervisor'] else array['manager','staff'] end);

  -- Only facts about the caller's own organization are revealed.
  if exists(select 1 from public.organization_members m join auth.users u on u.id = m.user_id
            where m.organization_id = o.id and lower(u.email) = v_email) then
    perform public.sp_raise('already_member', 'email');
  end if;
  if exists(select 1 from public.invitations where organization_id = o.id and email = v_email and status = 'pending') then
    perform public.sp_raise('already_invited', 'email');
  end if;
  insert into public.invitations(organization_id, email, member_role, invited_by) values (o.id, v_email, v_role, a.id);
  perform public.sp_audit('member_invited', 'organization', o.id, o.id, null, null, '{}'::jsonb, jsonb_build_object('email', v_email, 'member_role', v_role));
  perform public.sp_notify(pr.id, 'organization_invitation', jsonb_build_object('organization', o.name, 'role', v_role, 'invited_by', a.full_name), '/dashboard')
    from auth.users u join public.profiles pr on pr.id = u.id
    where lower(u.email) = v_email and public.sp_invitation_fits(o.kind, pr.role);
  return jsonb_build_object('status', 'invited');
end $$;

-- The caller's open invitations from verified organizations of their account's kind.
-- can_accept is false while they already belong to an organization of that kind.
create function public.sp_my_invitations(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'organization_id', o.id, 'organization_name', o.name, 'organization_kind', o.kind,
      'member_role', i.member_role, 'invited_by', ip.full_name, 'created_at', i.created_at,
      'can_accept', not exists(select 1 from public.organization_members m join public.organizations mo on mo.id = m.organization_id
                               where m.user_id = a.id and mo.kind = o.kind)) order by i.created_at desc), '[]'::jsonb)
    from public.invitations i join public.organizations o on o.id = i.organization_id
    left join public.profiles ip on ip.id = i.invited_by
    where i.status = 'pending' and i.email = public.sp_auth_email() and o.verification_status = 'verified'
      and public.sp_invitation_fits(o.kind, a.role));
end $$;

create function public.sp_respond_invitation(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.profiles := public.sp_actor(); v_accept boolean := public.sp_bool(p, 'accept', false);
  i public.invitations; o public.organizations;
begin
  select * into i from public.invitations where id = public.sp_uuid(p, 'invitation_id') for update;
  if not found or i.email is distinct from public.sp_auth_email() or i.status <> 'pending' then perform public.sp_raise('not_found'); end if;
  select * into o from public.organizations where id = i.organization_id;
  if o.verification_status <> 'verified' or not public.sp_invitation_fits(o.kind, a.role) then perform public.sp_raise('not_found'); end if;

  if not v_accept then
    update public.invitations set status = 'declined' where id = i.id;
    perform public.sp_audit('invitation_declined', 'organization', o.id, o.id, null, a.id);
    perform public.sp_notify(i.invited_by, 'invitation_declined', jsonb_build_object('person', a.full_name, 'organization', o.name), '/organization');
    return jsonb_build_object('status', 'declined');
  end if;

  -- One organization of each kind per account.
  if exists(select 1 from public.organization_members m join public.organizations mo on mo.id = m.organization_id
            where m.user_id = a.id and mo.kind = o.kind) then
    perform public.sp_raise('already_in_organization');
  end if;
  insert into public.organization_members(organization_id, user_id, member_role) values (o.id, a.id, i.member_role);
  if i.member_role = 'supervisor' and a.role = 'company' then update public.profiles set role = 'supervisor' where id = a.id; end if;
  update public.invitations set status = 'accepted', accepted_by = a.id, accepted_at = now() where id = i.id;
  perform public.sp_audit('invitation_accepted', 'organization', o.id, o.id, null, a.id, '{}'::jsonb, jsonb_build_object('member_role', i.member_role));
  perform public.sp_notify(i.invited_by, 'invitation_accepted', jsonb_build_object('person', a.full_name, 'organization', o.name), '/organization');
  return jsonb_build_object('status', 'accepted', 'organization_id', o.id);
end $$;

-- Same guards as sp_remove_member, applied to oneself.
create function public.sp_leave_organization(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); v_org uuid := public.sp_uuid(p, 'organization_id'); v_role text;
begin
  perform 1 from public.organizations where id = v_org for update; -- serializes the owner count below
  select member_role into v_role from public.organization_members where organization_id = v_org and user_id = a.id;
  if v_role is null then perform public.sp_raise('not_found'); end if;
  if v_role = 'owner' and (select count(*) from public.organization_members where organization_id = v_org and member_role = 'owner') <= 1 then
    perform public.sp_raise('leave_last_owner');
  end if;
  if exists(select 1 from public.challenges where organization_id = v_org and supervisor_id = a.id and status not in ('completed','archived')) then
    perform public.sp_raise('leave_supervises_challenges');
  end if;
  delete from public.organization_members where organization_id = v_org and user_id = a.id;
  update public.invitations set status = 'revoked' where organization_id = v_org and invited_by = a.id and status = 'pending';
  perform public.sp_audit('member_left', 'organization', v_org, v_org, null, a.id, jsonb_build_object('member_role', v_role));
  return jsonb_build_object('id', v_org);
end $$;

-- Supabase grants new functions to the API roles by default: helpers and triggers stay internal and
-- only the three RPCs are callable by signed-in users.
revoke all on function public.sp_publication_rank(text), public.sp_tighten_credential_publication(),
  public.sp_guard_challenge_competencies(), public.sp_invitation_fits(text, text),
  public.sp_my_invitations(jsonb), public.sp_respond_invitation(jsonb), public.sp_leave_organization(jsonb)
  from public, anon, authenticated;
grant execute on function public.sp_my_invitations(jsonb), public.sp_respond_invitation(jsonb), public.sp_leave_organization(jsonb) to authenticated;
