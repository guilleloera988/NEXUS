-- The public page of a challenge (deep review of December 2026, docs/STATUS.md).
--
-- Companies share their challenges on WhatsApp. Whoever opened the link without an account landed on the sign-in form,
-- with no idea of what it was about. /retos/<id> now tells them, and leads from the sign-up to the application:
--   * only calls of verified companies whose information the company marked as public; a confidential challenge, a draft
--     and an archived one answer nothing, and their page asks to sign in, as before;
--   * what a student reads before applying: never who supervises it, who applied or who takes part;
--   * once the work begins, only that the call closed: its title and its company.
-- Read only: no table or stored data changes.

create function public.sp_public_challenge(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'title', c.title, 'is_demo', c.is_demo, 'open', c.status = 'recruiting')
    || case when c.status not in ('published', 'recruiting') then jsonb_build_object('closed', true, 'organization', jsonb_build_object('name', o.name))
    else jsonb_build_object(
      'closed', false, 'summary', c.summary, 'description', c.description, 'problem', c.problem, 'objective', c.objective, 'industry', c.industry,
      'modality', c.modality, 'location', c.location, 'duration_weeks', c.duration_weeks, 'start_date', c.start_date, 'end_date', c.end_date,
      'estimated_vath', c.estimated_vath, 'conditions', c.conditions, 'compensation_type', c.compensation_type, 'compensation_details', c.compensation_details,
      'ip_policy', c.ip_policy, 'publication_policy', c.publication_policy,
      'places_left', greatest(0, c.max_participants - (select count(*) from public.assignments a where a.challenge_id = c.id and a.status in ('active', 'completed'))),
      'organization', jsonb_build_object('name', o.name, 'industry', o.industry, 'location', o.location, 'website', o.website, 'description', o.description),
      'competencies', (select coalesce(jsonb_agg(public.sp_competency_json(k) || jsonb_build_object('required_level', cc.required_level) order by cc.required_level desc, k.name_es), '[]'::jsonb)
        from public.challenge_competencies cc join public.competencies k on k.id = cc.competency_id where cc.challenge_id = c.id),
      'deliverables', (select coalesce(jsonb_agg(jsonb_build_object('title', d.title, 'description', d.description, 'due_date', d.due_date) order by d.sort_order), '[]'::jsonb)
        from public.challenge_deliverables d where d.challenge_id = c.id)) end
  from public.challenges c join public.organizations o on o.id = c.organization_id
  where c.id = nullif(p ->> 'id', '')::uuid and o.kind = 'company' and o.verification_status = 'verified'
    and c.confidentiality = 'public' and c.status in ('published', 'recruiting', 'active', 'under_review', 'completed')
$$;

-- Supabase grants new functions to the API roles by default: say who may call it.
revoke all on function public.sp_public_challenge(jsonb) from public, anon, authenticated;
grant execute on function public.sp_public_challenge(jsonb) to anon, authenticated;
