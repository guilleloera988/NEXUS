-- SkillPass — the period of a credential is the person's, not the project's (docs/ENSAYO-GENERAL.md §16, H39).
--
-- · It started on the project's planned start, so whoever joined halfway got a credential for months they were not
--   there. It now starts on the day they were accepted, or on the planned start if they were accepted before it.
--   Verified hours of an earlier day (work done before being accepted may be logged) take it back to that day.
-- · It ends as until now: on the planned end and, at the latest, on the day of issue. Only when that end had already
--   passed by the day the person started, or there is none, does it end on the day of their last verified hours.
-- Credentials already issued do not change (their snapshot is immutable).
-- CREATE OR REPLACE keeps the function's owner and EXECUTE grants.

create or replace function public.sp_build_credential_snapshot(p_assignment uuid, p_issuer uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'student_name', s.full_name,
    'challenge_title', c.title,
    'organization_name', o.name,
    'industry', c.industry,
    'modality', c.modality,
    'start_date', b.first_day,
    'end_date', case when c.end_date >= b.first_day then least(c.end_date, d.today)
      else least(greatest(h.last_day, b.first_day), d.today) end,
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
  -- LEAST and GREATEST skip nulls: a project without planned dates, or no verified hours yet.
  cross join (select (now() at time zone 'America/Mexico_City')::date as today) d
  cross join lateral (select min(v.activity_date) as first_day, max(v.activity_date) as last_day from public.vath_entries v
    where v.assignment_id = a.id and v.status in ('verified','adjusted') and v.verified_hours > 0) h
  cross join lateral (select least(greatest((a.started_at at time zone 'America/Mexico_City')::date, c.start_date),
    h.first_day, d.today) as first_day) b
  where a.id = p_assignment
$$;
