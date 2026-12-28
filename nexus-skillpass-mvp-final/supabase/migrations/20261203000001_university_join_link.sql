-- University sign-up link (pilot readiness, docs/STATUS.md B8).
--
-- A university shares one link, and its QR code, with its students: /join/<token>. Whoever opens it signs up as a
-- student (or signs in) and joins that university in one step:
--   * linked at once when the link has automatic approval on (the university vouches for whoever it handed the
--     link to), or when the student's confirmed e-mail is on one of the university's student domains;
--   * otherwise as a pending request, which the university's staff approve as before.
-- A refusal still wins: a student the university rejected or removed stays refused, and only staff can approve them.
-- Managers (owner, manager) or AINDEV create the link, change it (the old one stops working at once), switch
-- automatic approval, choose how long it lasts (1 to 90 days) and turn it off; any member of the university sees it
-- to share it. The token carries 122 random bits. Every use is recorded in the audit log, which is also where the
-- count of students who joined with the link comes from.

alter table public.profiles drop constraint profiles_university_verified_via_check;
alter table public.profiles add constraint profiles_university_verified_via_check
  check (university_verified_via in ('email_domain', 'university', 'admin', 'seed', 'join_link'));

create table public.university_join_links (
  university_id uuid primary key references public.organizations(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22}$'),
  auto_approve boolean not null default false,
  expires_at timestamptz not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.university_join_links enable row level security;
revoke all on public.university_join_links from public, anon, authenticated;

create index audit_logs_join_link_idx on public.audit_logs(organization_id, subject_id) where action = 'university_join_link_used';

-- A random v4 UUID as URL-safe base64: 22 characters.
create function public.sp_new_join_token() returns text
language sql volatile set search_path = public, pg_temp as $$
  select rtrim(translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/', '-_'), '=')
$$;

-- The link of the caller's university (any member, or AINDEV with organization_id), and how many students have
-- joined with a link of this university. Null when the caller has no university.
create function public.sp_university_join_link(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o public.organizations := public.sp_membership_university(p); l public.university_join_links;
begin
  if o.id is null then return null; end if;
  select * into l from public.university_join_links where university_id = o.id;
  return jsonb_build_object(
    'organization_id', o.id, 'verified', o.verification_status = 'verified', 'can_manage', public.sp_is_org_manager(o.id),
    'joined', (select count(distinct subject_id) from public.audit_logs where action = 'university_join_link_used' and organization_id = o.id),
    'link', case when l.university_id is null then null else jsonb_build_object(
      'token', l.token, 'auto_approve', l.auto_approve, 'expires_at', l.expires_at, 'expired', l.expires_at <= now(),
      'created_at', l.created_at, 'updated_at', l.updated_at) end);
end $$;

-- p = {organization_id, action: save | rotate | disable, auto_approve?, days?}. Managers or AINDEV, verified
-- universities only. "save" creates the link or changes its settings (days counts from now); "rotate" replaces the
-- token, so the old link stops working, and starts a new period; "disable" removes the link.
create function public.sp_set_university_join_link(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); o public.organizations; l public.university_join_links;
  v_action text := public.sp_choice(p, 'action', array['save', 'rotate', 'disable']);
  v_days integer := public.sp_int(p, 'days', 1, 90, false);
begin
  o := public.sp_membership_university(jsonb_build_object('organization_id', public.sp_uuid(p, 'organization_id')));
  if o.id is null or not public.sp_is_org_manager(o.id) then perform public.sp_forbidden(); end if;
  if o.verification_status <> 'verified' then perform public.sp_raise('university_not_verified'); end if;
  if p ? 'auto_approve' and jsonb_typeof(p -> 'auto_approve') <> 'boolean' then perform public.sp_raise('invalid_field', 'auto_approve'); end if;
  select * into l from public.university_join_links where university_id = o.id for update;
  if v_action = 'disable' then
    if l.university_id is not null then
      delete from public.university_join_links where university_id = o.id;
      perform public.sp_audit('university_join_link_disabled', 'organization', o.id, o.id, null, null);
    end if;
  elsif v_action = 'rotate' and l.university_id is null then
    perform public.sp_raise('not_found');
  else
    insert into public.university_join_links(university_id, token, auto_approve, expires_at, created_by)
    values (o.id, public.sp_new_join_token(), coalesce((p ->> 'auto_approve')::boolean, false),
            now() + make_interval(days => coalesce(v_days, 30)), a.id)
    on conflict (university_id) do update set
      token = case when v_action = 'rotate' then excluded.token else university_join_links.token end,
      auto_approve = case when p ? 'auto_approve' then excluded.auto_approve else university_join_links.auto_approve end,
      expires_at = case when v_days is not null or v_action = 'rotate' then excluded.expires_at else university_join_links.expires_at end,
      updated_at = now();
    perform public.sp_audit(case when l.university_id is null then 'university_join_link_created'
        when v_action = 'rotate' then 'university_join_link_rotated' else 'university_join_link_updated' end,
      'organization', o.id, o.id, null, null, '{}'::jsonb,
      (select jsonb_build_object('auto_approve', x.auto_approve, 'expires_at', x.expires_at) from public.university_join_links x where x.university_id = o.id));
  end if;
  return public.sp_university_join_link(jsonb_build_object('organization_id', o.id));
end $$;

-- What the public join page shows for a token: the university, its student e-mail domains and whether joining is
-- immediate. Null for unknown, expired or removed links and for universities that are not verified.
create function public.sp_public_join_link(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
      'university', jsonb_build_object('id', o.id, 'name', o.name, 'campus', nullif(o.campus, ''), 'is_demo', o.is_demo),
      'domains', to_jsonb(o.student_email_domains), 'auto_approve', l.auto_approve, 'expires_at', l.expires_at)
  from public.university_join_links l join public.organizations o on o.id = l.university_id
  where l.token = p ->> 'token' and l.expires_at > now() and o.kind = 'university' and o.verification_status = 'verified'
$$;

-- p = {token}: the signed-in student joins the university of a valid link.
-- Returns {status: linked | pending | refused | already, university, via}.
create function public.sp_join_university(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.profiles := public.sp_actor(); l public.university_join_links; o public.organizations;
  cur public.profiles; v_refusal text; v_via text; v_status text;
begin
  if a.role <> 'student' then perform public.sp_raise('join_students_only'); end if;
  if coalesce(p ->> 'token', '') !~ '^[A-Za-z0-9_-]{22}$' then perform public.sp_raise('join_link_invalid'); end if;
  select * into l from public.university_join_links where token = p ->> 'token';
  if l.university_id is null or l.expires_at <= now() then perform public.sp_raise('join_link_invalid'); end if;
  select * into o from public.organizations where id = l.university_id and kind = 'university' and verification_status = 'verified';
  if o.id is null then perform public.sp_raise('join_link_invalid'); end if;
  -- Profile first, then the request: the order every writer of university membership uses.
  select * into cur from public.profiles where id = a.id for update;
  perform 1 from public.university_requests where student_id = a.id for update;
  if cur.university_id is not distinct from o.id then
    return jsonb_build_object('status', 'already', 'university', o.name, 'via', cur.university_verified_via);
  end if;
  select kind into v_refusal from public.university_refusals where student_id = a.id and university_id = o.id;
  if v_refusal is null and (l.auto_approve or public.sp_university_email_match(a.id, o.id)) then
    v_via := case when public.sp_university_email_match(a.id, o.id) then 'email_domain' else 'join_link' end;
    perform public.sp_choose_university(a.id, null); -- leaves the current university or request, if any
    perform public.sp_link_university(a.id, o.id, v_via);
    perform public.sp_audit('university_membership_verified', 'profile', a.id, o.id, null, a.id, '{}'::jsonb, jsonb_build_object('via', v_via));
    v_status := 'linked';
  else
    perform public.sp_choose_university(a.id, o.id); -- keeps a refusal; otherwise a pending request for staff
    v_status := case when v_refusal is null then 'pending' else 'refused' end;
  end if;
  perform public.sp_audit('university_join_link_used', 'profile', a.id, o.id, null, a.id, '{}'::jsonb, jsonb_build_object('result', v_status));
  return jsonb_build_object('status', v_status, 'university', o.name, 'via', v_via);
end $$;

-- Supabase grants new functions to the API roles by default: the helper stays internal.
revoke all on function public.sp_new_join_token(), public.sp_university_join_link(jsonb), public.sp_set_university_join_link(jsonb),
  public.sp_public_join_link(jsonb), public.sp_join_university(jsonb) from public, anon, authenticated;
grant execute on function public.sp_university_join_link(jsonb), public.sp_set_university_join_link(jsonb), public.sp_join_university(jsonb) to authenticated;
-- The join page is public: it only says which university a valid link belongs to.
grant execute on function public.sp_public_join_link(jsonb) to anon, authenticated;
