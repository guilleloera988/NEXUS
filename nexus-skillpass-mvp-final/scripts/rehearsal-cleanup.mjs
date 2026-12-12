#!/usr/bin/env node
/*
 * Removes what the general rehearsal left in production (docs/ENSAYO-GENERAL.md §13): the «ENSAYO …»
 * organizations, the accounts used for it and everything that hangs from them (challenges, applications, tasks,
 * evidence, hours, validations, credentials, certificates, invitations, university requests, notifications,
 * queued e-mails, incidents and their audit entries).
 *
 *   node scripts/rehearsal-cleanup.mjs --org <uuid> [--org <uuid>] --email <address> [--email …] [--apply]
 *
 * It prints SQL for the Supabase SQL editor or the Management API: a temporary function (gone when the session
 * ends) and one call to it, so the whole cleanup is a single statement and either all of it happens or none of it.
 * The call returns a JSON report. Without --apply it only reports what would go (dry run). It refuses, changing
 * nothing, when:
 *   - an organization is not a company or university named «ENSAYO …»;
 *   - someone the organizations' records point to is neither listed (--email) nor an account already deleted from
 *     the app, so a real person who took part (say, a student who applied to the rehearsal challenge) stops it;
 *   - a listed account is an admin, or has records outside those organizations;
 *   - (with --apply) evidence files of those accounts are still in Storage: delete them first in Supabase →
 *     Storage → evidence. The database row is not the file, and Supabase deletes files only through its API.
 * The immutability guards (append-only decisions and audit log, credentials, decided hours and evidence,
 * certificates) are switched off only inside that statement, and the audit log keeps one "rehearsal_cleanup" entry
 * with the organization names and the counts (no e-mail addresses).
 */
import { pathToFileURL } from 'node:url';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@'"\\;]+@[^\s@'"\\;]+\.[^\s@'"\\;]+$/;

/** The guards the cleanup switches off while it runs, and on again before it ends: [table, trigger]. */
export const GUARDS = [
  ['audit_logs', 'sp_append_only'],
  ['validation_decisions', 'sp_append_only'],
  ['competency_assessments', 'sp_append_only'],
  ['vath_entries', 'sp_guard_vath'],
  ['evidence', 'sp_guard_evidence'],
  ['credentials', 'sp_guard_credential'],
  ['hour_certificates', 'sp_guard_hour_certificate'],
];

const toggle = (state) => GUARDS.map(([table, trigger]) => `  alter table public.${table} ${state} trigger ${trigger};`).join('\n');

/** CREATE FUNCTION pg_temp.skillpass_rehearsal_cleanup(orgs uuid[], emails text[], apply boolean) returns jsonb. */
export const CLEANUP_FUNCTION = `create or replace function pg_temp.skillpass_rehearsal_cleanup(p_orgs uuid[], p_emails text[], p_apply boolean)
returns jsonb language plpgsql set search_path = public, pg_temp as $fn$
declare
  v_orgs uuid[] := array(select distinct o from unnest(coalesce(p_orgs, '{}'::uuid[])) o where o is not null);
  v_emails text[] := array(select distinct lower(btrim(e)) from unnest(coalesce(p_emails, '{}'::text[])) e where btrim(e) <> '');
  v_challenges uuid[];
  v_requests uuid[];
  v_people uuid[];
  v_related uuid[];
  v_ids uuid[];
  v_problem jsonb;
  v_files jsonb;
  v_stored jsonb := '[]'::jsonb;
  v_counts jsonb;
  v_report jsonb;
begin
  perform set_config('lock_timeout', '5s', true);

  -- 1. Organizations: exactly the ones given, companies or universities named «ENSAYO …».
  if cardinality(v_orgs) = 0 then raise exception 'rehearsal_cleanup: give at least one organization (--org)'; end if;
  select jsonb_agg(o) into v_problem from unnest(v_orgs) o where not exists(select 1 from public.organizations where id = o);
  if v_problem is not null then raise exception 'rehearsal_cleanup: organization not found: %', v_problem; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind)) into v_problem from public.organizations
   where id = any(v_orgs) and (name !~* '^ensayo([[:space:][:punct:]]|$)' or kind not in ('company', 'university') or is_demo);
  if v_problem is not null then
    raise exception 'rehearsal_cleanup: only companies or universities named «ENSAYO …» are removed: %', v_problem;
  end if;
  v_challenges := array(select id from public.challenges where organization_id = any(v_orgs));
  v_requests := array(select id from public.validation_requests where challenge_id = any(v_challenges));

  -- 2. People: the listed accounts (one deleted from the app no longer has an e-mail)...
  v_people := array(select u.id from auth.users u where lower(u.email) = any(v_emails));
  -- ...and everyone the organizations' records point to. Admins act on everything, so they never count.
  v_related := array(select p.id from public.profiles p where p.role <> 'admin' and p.id in (
      select user_id from public.organization_members where organization_id = any(v_orgs)
      union select invited_by from public.invitations where organization_id = any(v_orgs)
      union select accepted_by from public.invitations where organization_id = any(v_orgs)
      union select created_by from public.university_join_links where university_id = any(v_orgs)
      union select student_id from public.university_requests where university_id = any(v_orgs)
      union select student_id from public.university_refusals where university_id = any(v_orgs)
      union select id from public.profiles where university_id = any(v_orgs)
      union select created_by from public.organizations where id = any(v_orgs)
      union select supervisor_id from public.challenges where id = any(v_challenges)
      union select created_by from public.challenges where id = any(v_challenges)
      union select student_id from public.applications where challenge_id = any(v_challenges)
      union select decided_by from public.applications where challenge_id = any(v_challenges)
      union select student_id from public.assignments where challenge_id = any(v_challenges)
      union select assigned_by from public.assignments where challenge_id = any(v_challenges)
      union select assignee_id from public.tasks where challenge_id = any(v_challenges)
      union select created_by from public.tasks where challenge_id = any(v_challenges)
      union select student_id from public.evidence where challenge_id = any(v_challenges)
      union select reviewed_by from public.evidence where challenge_id = any(v_challenges)
      union select student_id from public.vath_entries where challenge_id = any(v_challenges)
      union select validated_by from public.vath_entries where challenge_id = any(v_challenges)
      union select student_id from public.validation_requests where id = any(v_requests)
      union select supervisor_id from public.validation_requests where id = any(v_requests)
      union select completed_by from public.validation_requests where id = any(v_requests)
      union select decided_by from public.validation_decisions where request_id = any(v_requests)
      union select student_id from public.competency_assessments where challenge_id = any(v_challenges)
      union select assessor_id from public.competency_assessments where challenge_id = any(v_challenges)
      union select student_id from public.credentials where challenge_id = any(v_challenges)
      union select issued_by from public.credentials where challenge_id = any(v_challenges)
      union select revoked_by from public.credentials where challenge_id = any(v_challenges)));
  select jsonb_agg(jsonb_build_object('id', p.id, 'role', p.role, 'name', p.full_name) order by p.full_name) into v_problem
    from public.profiles p where p.id = any(v_related) and not p.id = any(v_people) and p.deleted_at is null;
  if v_problem is not null then
    raise exception 'rehearsal_cleanup: these accounts take part in the rehearsal organizations but are not listed (--email); nothing was removed: %', v_problem;
  end if;
  -- An account deleted from the app during the rehearsal keeps an anonymous profile and goes too.
  v_people := v_people || array(select id from public.profiles where id = any(v_related) and deleted_at is not null and not id = any(v_people));

  -- 3. Nobody listed is an admin or has anything outside the rehearsal.
  select jsonb_agg(jsonb_build_object('id', id, 'name', full_name)) into v_problem from public.profiles where id = any(v_people) and role = 'admin';
  if v_problem is not null then raise exception 'rehearsal_cleanup: admin accounts are never removed: %', v_problem; end if;
  select jsonb_agg(distinct jsonb_build_object('id', x.person, 'record', x.what)) into v_problem from (
    select m.user_id as person, 'organization_member' as what from public.organization_members m where m.user_id = any(v_people) and not m.organization_id = any(v_orgs)
    union all select p.id, 'university' from public.profiles p where p.id = any(v_people) and p.university_id is not null and not p.university_id = any(v_orgs)
    union all select r.student_id, 'university_request' from public.university_requests r where r.student_id = any(v_people) and not r.university_id = any(v_orgs)
    union all select r.student_id, 'university_refusal' from public.university_refusals r where r.student_id = any(v_people) and not r.university_id = any(v_orgs)
    union all select i.x, 'invitation' from public.invitations n, unnest(array[n.invited_by, n.accepted_by]) i(x) where i.x = any(v_people) and not n.organization_id = any(v_orgs)
    union all select i.x, 'challenge' from public.challenges c, unnest(array[c.supervisor_id, c.created_by]) i(x) where i.x = any(v_people) and not c.id = any(v_challenges)
    union all select i.x, 'application' from public.applications a, unnest(array[a.student_id, a.decided_by]) i(x) where i.x = any(v_people) and not a.challenge_id = any(v_challenges)
    union all select i.x, 'assignment' from public.assignments s, unnest(array[s.student_id, s.assigned_by]) i(x) where i.x = any(v_people) and not s.challenge_id = any(v_challenges)
    union all select i.x, 'task' from public.tasks t, unnest(array[t.assignee_id, t.created_by]) i(x) where i.x = any(v_people) and not t.challenge_id = any(v_challenges)
    union all select i.x, 'evidence' from public.evidence e, unnest(array[e.student_id, e.reviewed_by]) i(x) where i.x = any(v_people) and not e.challenge_id = any(v_challenges)
    union all select i.x, 'vath_entry' from public.vath_entries v, unnest(array[v.student_id, v.validated_by]) i(x) where i.x = any(v_people) and not v.challenge_id = any(v_challenges)
    union all select i.x, 'validation_request' from public.validation_requests r, unnest(array[r.student_id, r.supervisor_id, r.completed_by]) i(x) where i.x = any(v_people) and not r.id = any(v_requests)
    union all select d.decided_by, 'validation_decision' from public.validation_decisions d where d.decided_by = any(v_people) and not d.request_id = any(v_requests)
    union all select i.x, 'competency_assessment' from public.competency_assessments a, unnest(array[a.student_id, a.assessor_id]) i(x) where i.x = any(v_people) and not a.challenge_id = any(v_challenges)
    union all select i.x, 'credential' from public.credentials c, unnest(array[c.student_id, c.issued_by, c.revoked_by]) i(x) where i.x = any(v_people) and not c.challenge_id = any(v_challenges)
  ) x;
  if v_problem is not null then
    raise exception 'rehearsal_cleanup: these accounts also have records outside the rehearsal organizations; nothing was removed: %', v_problem;
  end if;

  -- 4. What goes.
  v_ids := v_orgs || v_challenges || v_people || v_requests
    || array(select id from public.challenge_deliverables where challenge_id = any(v_challenges))
    || array(select id from public.applications where challenge_id = any(v_challenges))
    || array(select id from public.assignments where challenge_id = any(v_challenges))
    || array(select id from public.tasks where challenge_id = any(v_challenges))
    || array(select id from public.evidence where challenge_id = any(v_challenges))
    || array(select id from public.vath_entries where challenge_id = any(v_challenges))
    || array(select id from public.credentials where challenge_id = any(v_challenges))
    || array(select id from public.hour_certificates where student_id = any(v_people))
    || array(select id from public.invitations where organization_id = any(v_orgs));
  -- Problems reported by those accounts or about those records (AINDEV's handling of them is in the audit log too).
  v_ids := v_ids || array(select id from public.incidents where reported_by = any(v_people) or entity_id = any(v_ids));
  v_counts := jsonb_build_object(
    'organizations', cardinality(v_orgs),
    'accounts', cardinality(v_people),
    'challenges', cardinality(v_challenges),
    'applications', (select count(*) from public.applications where challenge_id = any(v_challenges)),
    'assignments', (select count(*) from public.assignments where challenge_id = any(v_challenges)),
    'tasks', (select count(*) from public.tasks where challenge_id = any(v_challenges)),
    'evidence', (select count(*) from public.evidence where challenge_id = any(v_challenges)),
    'vath_entries', (select count(*) from public.vath_entries where challenge_id = any(v_challenges)),
    'validation_requests', cardinality(v_requests),
    'validation_decisions', (select count(*) from public.validation_decisions where request_id = any(v_requests)),
    'competency_assessments', (select count(*) from public.competency_assessments where challenge_id = any(v_challenges)),
    'credentials', (select count(*) from public.credentials where challenge_id = any(v_challenges)),
    'hour_certificates', (select count(*) from public.hour_certificates where student_id = any(v_people)),
    'invitations', (select count(*) from public.invitations where organization_id = any(v_orgs)),
    'university_requests', (select count(*) from public.university_requests where university_id = any(v_orgs) or student_id = any(v_people)),
    'notifications', (select count(*) from public.notifications n where n.user_id = any(v_people)
      or exists(select 1 from unnest(v_ids) i where n.link like '%' || i || '%')),
    'email_outbox', (select count(*) from public.email_outbox o where o.user_id = any(v_people) or o.to_email = any(v_emails)
      or o.params ->> 'organization_id' = any(v_orgs::text[]) or exists(select 1 from unnest(v_ids) i where o.link like '%' || i || '%')),
    'incidents', (select count(*) from public.incidents where reported_by = any(v_people) or entity_id = any(v_ids)),
    'audit_logs', (select count(*) from public.audit_logs where actor_id = any(v_people) or subject_id = any(v_people)
      or organization_id = any(v_orgs) or challenge_id = any(v_challenges) or entity_id = any(v_ids)));

  -- 5. Evidence files live in Storage, under the folder of the student who uploaded them.
  select coalesce(jsonb_agg(distinct storage_path), '[]'::jsonb) into v_files
    from public.evidence where challenge_id = any(v_challenges) and storage_path is not null;
  if to_regclass('storage.objects') is not null then
    execute $q$select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from storage.objects
               where bucket_id = 'evidence' and split_part(name, '/', 1) = any($1)$q$
      into v_stored using array(select p::text from unnest(v_people) p);
  end if;

  v_report := jsonb_build_object(
    'mode', case when p_apply then 'applied' else 'dry_run' end,
    'organizations', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind, 'status', verification_status) order by name)
      from public.organizations where id = any(v_orgs)),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'role', p.role, 'name', p.full_name, 'email', u.email,
        'deleted_from_app', p.deleted_at is not null) order by p.role, p.full_name), '[]'::jsonb)
      from public.profiles p left join auth.users u on u.id = p.id where p.id = any(v_people)),
    'emails_without_account', to_jsonb(array(select e from unnest(v_emails) e where not exists(select 1 from auth.users u where lower(u.email) = e))),
    'challenges', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'status', status) order by created_at), '[]'::jsonb)
      from public.challenges where id = any(v_challenges)),
    'credentials', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'status', status) order by issued_at), '[]'::jsonb)
      from public.credentials where challenge_id = any(v_challenges)),
    'counts', v_counts,
    'evidence_files', v_files,
    'files_in_storage', v_stored);
  if not p_apply then return v_report; end if;
  if jsonb_array_length(v_stored) > 0 then
    raise exception 'rehearsal_cleanup: delete these files first in Supabase → Storage → evidence; nothing was removed: %', v_stored;
  end if;

  -- 6. Remove it all, children first, with the immutability guards off only for this statement.
${toggle('disable')}
  delete from public.audit_logs where actor_id = any(v_people) or subject_id = any(v_people)
    or organization_id = any(v_orgs) or challenge_id = any(v_challenges) or entity_id = any(v_ids);
  delete from public.incidents where reported_by = any(v_people) or entity_id = any(v_ids);
  delete from public.notifications n where n.user_id = any(v_people) or exists(select 1 from unnest(v_ids) i where n.link like '%' || i || '%');
  delete from public.email_outbox o where o.user_id = any(v_people) or o.to_email = any(v_emails)
    or o.params ->> 'organization_id' = any(v_orgs::text[]) or exists(select 1 from unnest(v_ids) i where o.link like '%' || i || '%');
  update public.validation_requests set issued_credential_id = null where id = any(v_requests) and issued_credential_id is not null;
  delete from public.hour_certificates where student_id = any(v_people);
  delete from public.credentials where challenge_id = any(v_challenges);
  delete from public.competency_assessments where challenge_id = any(v_challenges);
  delete from public.validation_decisions where request_id = any(v_requests);
  delete from public.validation_requests where id = any(v_requests);
  delete from public.vath_entries where challenge_id = any(v_challenges);
  delete from public.evidence where challenge_id = any(v_challenges);
  delete from public.challenges where id = any(v_challenges);
  delete from public.organizations where id = any(v_orgs);
  delete from public.profiles where id = any(v_people);
  delete from auth.users where id = any(v_people);
${toggle('enable')}

  -- 7. Nothing of it may remain, and the guards must be on again; otherwise everything above is undone.
  if exists(select 1 from public.organizations where id = any(v_orgs))
     or exists(select 1 from public.challenges where id = any(v_challenges))
     or exists(select 1 from public.profiles where id = any(v_people))
     or exists(select 1 from auth.users where id = any(v_people))
     or exists(select 1 from public.credentials where id = any(v_ids) or student_id = any(v_people))
     or exists(select 1 from public.hour_certificates where student_id = any(v_people))
     or exists(select 1 from public.notifications where user_id = any(v_people))
     or exists(select 1 from public.audit_logs where actor_id = any(v_people) or subject_id = any(v_people) or entity_id = any(v_ids))
     or exists(select 1 from pg_trigger where not tgisinternal and tgenabled = 'D' and tgrelid::regclass::text in (
       ${GUARDS.map(([table]) => `'public.${table}'`).join(', ')}, ${GUARDS.map(([table]) => `'${table}'`).join(', ')})) then
    raise exception 'rehearsal_cleanup: something was left behind; nothing was removed';
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, after)
  values (null, 'rehearsal_cleanup', 'rehearsal', jsonb_build_object(
    'organizations', (select jsonb_agg(o ->> 'name') from jsonb_array_elements(v_report -> 'organizations') o), 'counts', v_counts));
  return v_report;
end $fn$;`;

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** The call: dry run unless apply is true. Values must already be validated. */
export const cleanupCall = ({ orgs, emails, apply = false }) =>
  `select pg_temp.skillpass_rehearsal_cleanup(array[${orgs.map(literal).join(', ')}]::uuid[], array[${emails.map(literal).join(', ')}]::text[], ${apply ? 'true' : 'false'}) as report;`;

/** Reads --org, --email and --apply. Throws with a usage message on anything else. */
export function parseCleanupArgs(argv) {
  const orgs = [];
  const emails = [];
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') { apply = true; continue; }
    const [flag, inline] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    if (flag !== '--org' && flag !== '--email') throw new Error(`Unknown argument: ${arg}`);
    const value = (inline ?? argv[(i += 1)] ?? '').trim();
    if (flag === '--org') {
      if (!UUID.test(value)) throw new Error(`--org needs an organization id (uuid), got "${value}"`);
      orgs.push(value.toLowerCase());
    } else {
      if (!EMAIL.test(value)) throw new Error(`--email needs an e-mail address, got "${value}"`);
      emails.push(value.toLowerCase());
    }
  }
  if (orgs.length === 0) throw new Error('Give the rehearsal organizations: --org <uuid> (one per organization).');
  if (emails.length === 0) throw new Error('Give the rehearsal accounts: --email <address> (one per account).');
  return { orgs: [...new Set(orgs)], emails: [...new Set(emails)], apply };
}

/** Everything to paste into the SQL editor (or send to the Management API): the function, then the call. */
export function cleanupSql({ orgs, emails, apply = false }) {
  const mode = apply
    ? 'APPLY: removes the rehearsal data in one statement (all or nothing) and returns what it removed.'
    : 'DRY RUN: changes nothing; returns what --apply would remove.';
  return `-- SkillPass · cleanup after the general rehearsal (docs/ENSAYO-GENERAL.md §13), from scripts/rehearsal-cleanup.mjs.
-- ${mode}
-- Run it in the production project (Supabase → SQL Editor, or the Management API). The result is one JSON report.
${CLEANUP_FUNCTION}
${cleanupCall({ orgs, emails, apply })}
`;
}

const USAGE = 'Usage: node scripts/rehearsal-cleanup.mjs --org <uuid> [--org <uuid>] --email <address> [--email …] [--apply]';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.stdout.write(cleanupSql(parseCleanupArgs(process.argv.slice(2))));
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : error}\n${USAGE}`);
    process.exitCode = 1;
  }
}
