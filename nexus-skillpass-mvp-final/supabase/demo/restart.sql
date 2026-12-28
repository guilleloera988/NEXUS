-- =============================================================================
-- DEMO PROJECT ONLY. Not a migration: never apply it to a project with real users.
--
-- The public demo is one scenario that everybody shares. Its dates are those of the
-- day it was loaded, and once a visitor finishes the guided demo, Maria already has her
-- credential and the next visitor cannot walk it. This function leaves the demo as new:
-- the app calls it when somebody arrives at /demo (src/actions/demo.ts).
--
-- scripts/demo-restart.mjs prints this file with supabase/seed.sql in place of the
-- "@seed" line, ready to run in the demo project. Print and run it again after changing
-- the seed. It refuses to work where there is a single profile that is not fictional.
-- =============================================================================
create or replace function public.sp_demo_restart(p jsonb default '{}'::jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $restart$
declare
  v_today text := (now() at time zone 'America/Mexico_City')::date::text;
  v_unused boolean; v_fresh boolean; v_busy boolean;
begin
  if exists (select 1 from public.profiles where not is_demo) or not exists (select 1 from public.profiles) then
    raise exception 'sp:forbidden';
  end if;
  perform pg_advisory_xact_lock(20261224);

  -- Maria can still walk the guide; the dates are today's; somebody is using it now (the seed's own log is days old).
  v_unused := exists (select 1 from public.assignments a join public.challenges c on c.id = a.challenge_id
    where a.challenge_id = '40000000-0000-4000-8000-000000000001' and a.student_id = '10000000-0000-4000-8000-000000000001' and a.status = 'active' and c.status = 'active');
  v_fresh := exists (select 1 from public.platform_settings where key = 'demo_restarted_on' and value = to_jsonb(v_today));
  v_busy := exists (select 1 from public.audit_logs where created_at > now() - interval '15 minutes');
  -- Only whoever runs it straight in the database can insist.
  if v_unused and (v_fresh or v_busy) and not (auth.uid() is null and p @> '{"force":true}') then return false; end if;

  truncate public.applications, public.assignments, public.audit_logs, public.challenge_competencies, public.challenge_deliverables, public.challenge_matches, public.challenge_outcomes, public.challenges,
    public.competencies, public.competency_assessments, public.credentials, public.declared_skills, public.email_outbox, public.email_settings, public.evidence,
    public.evidence_competencies, public.hour_certificates, public.incidents, public.interview_requests, public.invitations, public.legal_acceptances, public.notifications,
    public.organization_members, public.tasks, public.university_join_links, public.university_refusals, public.university_requests,
    public.validation_decisions, public.validation_request_items, public.validation_requests, public.vath_entries, public.vath_entry_evidence;

  -- What is left are the people, as sign-up created them, without what visitors wrote on them.
  update public.profiles p set role = 'student', full_name = left(btrim(u.raw_user_meta_data->>'full_name'), 160), headline = default, bio = default, location = default,
    university_id = null, university_verified_via = null, university_verified_at = null, career = default, semester = null, interests = default, availability = default,
    hours_per_week = null, onboarding_completed = default, skillpass_public = default, open_to_opportunities = default, interviews_open = default, challenge_alerts = default, public_show_university = default,
    public_show_career = default, deleted_at = null, created_at = now()
  from auth.users u where u.id = p.id;
  -- With a WHERE, as every statement that comes from the app must have in Supabase (safeupdate).
  delete from public.organizations where id is not null;

  -- @seed

  insert into public.platform_settings (key, value) values ('demo_restarted_on', to_jsonb(v_today))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return true;
end $restart$;

revoke all on function public.sp_demo_restart(jsonb) from public, anon;
grant execute on function public.sp_demo_restart(jsonb) to authenticated;
