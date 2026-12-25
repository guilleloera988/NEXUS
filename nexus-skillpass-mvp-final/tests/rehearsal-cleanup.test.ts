import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLEANUP_FUNCTION, GUARDS, cleanupCall, cleanupSql, parseCleanupArgs } from '../scripts/rehearsal-cleanup.mjs';
import { COMP, ORGS, USERS, createDatabase, rpc, type TestDb } from './helpers/pg';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/*
 * The general rehearsal (docs/ENSAYO-GENERAL.md) played with the same RPCs the app calls, on top of the demo seed,
 * then removed with scripts/rehearsal-cleanup.mjs: the database must end exactly as it started, plus one audit entry.
 */
const ACCOUNT = (n: number) => `10000000-0000-4000-8000-0000000e00${String(n).padStart(2, '0')}`;
const UNI = ACCOUNT(1);
const COMPANY = ACCOUNT(2);
const SUPERVISOR = ACCOUNT(3);
const STUDENT = ACCOUNT(4);
const STUDENT2 = ACCOUNT(5);
const EMAILS = ['ensayo+universidad@example.com', 'ensayo+empresa@example.com', 'ensayo+supervisor@example.com',
  'ensayo+estudiante@example.com', 'ensayo+estudiante2@example.com'];

let db: TestDb;
let uniOrg = '';
let companyOrg = '';
let challengeId = '';
let credentialCode = '';
let before: Awaited<ReturnType<typeof tables>> = {};

const signUp = (id: string, email: string, accountType: string, fullName: string) =>
  db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3::jsonb)',
    [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);

/** Every table in public, auth and storage: its row count and a digest of its rows. */
async function tables() {
  const names = (await db.query<{ t: string }>(`select format('%I.%I', table_schema, table_name) as t from information_schema.tables
    where table_type = 'BASE TABLE' and table_schema in ('public', 'auth', 'storage') order by 1`)).rows.map((r) => r.t);
  const out: Record<string, { rows: number; digest: string }> = {};
  for (const name of names) {
    const [row] = (await db.query<{ rows: number; digest: string }>(
      `select count(*)::int as rows, coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as digest from ${name} x`)).rows;
    out[name] = { rows: Number(row.rows), digest: row.digest };
  }
  return out;
}
const counts = async () => Object.fromEntries(Object.entries(await tables()).map(([name, t]) => [name, t.rows]));

const cleanup = async (orgs: string[], emails: string[], apply: boolean) =>
  (await db.query<{ report: Json }>('select pg_temp.skillpass_rehearsal_cleanup($1::uuid[], $2::text[], $3) as report', [orgs, emails, apply])).rows[0].report;

/** A refused cleanup changes nothing at all. */
async function expectRefused(orgs: string[], emails: string[], pattern: RegExp, apply = true) {
  const snapshot = await tables();
  await expect(cleanup(orgs, emails, apply)).rejects.toThrow(pattern);
  expect(await tables()).toEqual(snapshot);
}

beforeAll(async () => {
  db = await createDatabase();
  // As in production once e-mail notices are on (B5): notices and invitations queue e-mails.
  await db.query(`insert into public.platform_settings(key, value) values ('email_gate', to_jsonb(repeat('a', 64)))
    on conflict (key) do update set value = excluded.value`);
  // Supabase Storage's table, which PGlite lacks: the cleanup checks the evidence files are gone from it.
  await db.exec('create schema storage; create table storage.objects (bucket_id text not null, name text not null, primary key (bucket_id, name));');
  await db.exec(CLEANUP_FUNCTION);
  before = await tables();
});
afterAll(async () => { await db?.close(); });

describe('rehearsal cleanup (docs/ENSAYO-GENERAL.md §13)', () => {
  it('plays the rehearsal: organizations, team, sign-up link, challenge, student, validation, credential and certificate', async () => {
    // The day in Mexico, as the forms propose it: in the evening current_date (UTC) is already tomorrow.
    const [{ today, end }] = (await db.query<{ today: string; end: string }>(
      `select d::text as today, (d + 14)::text as "end" from (select (now() at time zone 'America/Mexico_City')::date as d) x`)).rows;

    // 1. The university and the company register; AINDEV verifies them.
    await signUp(UNI, EMAILS[0], 'university', 'Ensayo Universidad');
    await signUp(COMPANY, EMAILS[1], 'company', 'Ensayo Empresa');
    uniOrg = (await rpc<Json>(db, UNI, 'sp_complete_onboarding', {
      full_name: 'Ensayo Universidad', organization_name: 'ENSAYO Universidad AINDEV', programs: ['Ingeniería en Sistemas'] })).organization_id;
    companyOrg = (await rpc<Json>(db, COMPANY, 'sp_complete_onboarding', {
      full_name: 'Ensayo Empresa', organization_name: 'ENSAYO Empresa AINDEV', website: 'https://aindev.com.mx', industry: 'technology' })).organization_id;
    for (const organization of [uniOrg, companyOrg]) {
      await rpc(db, USERS.admin, 'sp_admin_set_org_status', { organization_id: organization, status: 'verified' });
    }

    // 2. The company invites its supervisor (and someone who never answers); the university shares its link and sets a goal.
    await rpc(db, COMPANY, 'sp_invite_member', { organization_id: companyOrg, email: EMAILS[2], member_role: 'supervisor' });
    await rpc(db, COMPANY, 'sp_invite_member', { organization_id: companyOrg, email: 'ensayo+sin-respuesta@example.com', member_role: 'manager' });
    await signUp(SUPERVISOR, EMAILS[2], 'company', 'Ensayo Supervisor');
    const [invitation] = await rpc<Json[]>(db, SUPERVISOR, 'sp_my_invitations');
    await rpc(db, SUPERVISOR, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true });
    await rpc(db, SUPERVISOR, 'sp_complete_onboarding', { full_name: 'Ensayo Supervisor', headline: 'Supervisor de prueba' });
    const token = (await rpc<Json>(db, UNI, 'sp_set_university_join_link', { organization_id: uniOrg, action: 'save' })).link.token as string;
    await rpc(db, UNI, 'sp_set_university_hours_goal', { organization_id: uniOrg, hours_goal: 10 });

    // 3. The company saves a draft (the form's defaults plus the three fields it requires), completes it and opens the call.
    const draft = await rpc<Json>(db, COMPANY, 'sp_save_challenge', {
      organization_id: companyOrg, title: 'ENSAYO · Reto de prueba', problem: 'Problema de prueba del ensayo general.', objective: 'Recorrer SkillPass de punta a punta.',
      modality: 'hybrid', duration_weeks: 6, max_participants: 3, estimated_vath: 40, compensation_type: 'stipend', ip_policy: 'to_be_agreed',
      confidentiality: 'public', publication_policy: 'public_allowed' });
    challengeId = draft.id;
    await rpc(db, COMPANY, 'sp_save_challenge', {
      id: challengeId, organization_id: companyOrg, title: 'ENSAYO · Reto de prueba', summary: 'Reto de prueba del ensayo general.',
      description: 'No es una convocatoria real.', problem: 'Problema de prueba del ensayo general.', objective: 'Recorrer SkillPass de punta a punta.',
      industry: 'technology', modality: 'remote', duration_weeks: 2, start_date: today, end_date: end, max_participants: 1, estimated_vath: 4,
      supervisor_id: SUPERVISOR, conditions: 'Reto de prueba del ensayo general.', compensation_type: 'none', ip_policy: 'to_be_agreed',
      confidentiality: 'public', publication_policy: 'public_allowed',
      competencies: [{ competency_id: COMP(5), required_level: 3 }, { competency_id: COMP(20), required_level: 3 }],
      deliverables: [{ title: 'Informe de prueba', description: 'Un PDF corto.', due_date: end }],
    });
    expect((await rpc<Json>(db, COMPANY, 'sp_set_challenge_status', { challenge_id: challengeId, status: 'recruiting' })).status).toBe('recruiting');

    // 4. Two students open the link; the university approves one and rejects the other.
    await signUp(STUDENT, EMAILS[3], 'student', 'Ensayo Estudiante');
    await signUp(STUDENT2, EMAILS[4], 'student', 'Ensayo Estudiante Dos');
    for (const student of [STUDENT, STUDENT2]) {
      await rpc(db, student, 'sp_join_university', { token });
      await rpc(db, student, 'sp_complete_onboarding', {
        full_name: student === STUDENT ? 'Ensayo Estudiante' : 'Ensayo Estudiante Dos', university_id: uniOrg, career: 'Ingeniería en Sistemas',
        semester: 6, interests: ['software'], skill_ids: [COMP(5), COMP(20), COMP(1)], availability: 'part_time', hours_per_week: 10,
        bio: 'Cuenta de prueba del ensayo general.', open_to_opportunities: true });
    }
    await rpc(db, UNI, 'sp_decide_university_request', { organization_id: uniOrg, student_id: STUDENT, decision: 'approve' });
    await rpc(db, UNI, 'sp_decide_university_request', { organization_id: uniOrg, student_id: STUDENT2, decision: 'reject' });

    // 5. The student applies; the company shortlists and accepts.
    const application = await rpc<Json>(db, STUDENT, 'sp_apply', { challenge_id: challengeId, motivation: 'Quiero probar el recorrido completo del piloto.' });
    await rpc(db, COMPANY, 'sp_decide_application', { application_id: application.id, decision: 'shortlist' });
    await rpc(db, COMPANY, 'sp_decide_application', { application_id: application.id, decision: 'accept', note: 'Bienvenida al ensayo.' });
    await rpc(db, COMPANY, 'sp_set_challenge_status', { challenge_id: challengeId, status: 'active' });

    // 6. Task, a file as evidence, hours, and off to validation.
    const [{ id: deliverableId }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [challengeId])).rows;
    const task = await rpc<Json>(db, STUDENT, 'sp_save_task', { challenge_id: challengeId, title: 'Redactar el informe de prueba', deliverable_id: deliverableId });
    const storagePath = `${STUDENT}/${challengeId}/a1b2c3d4-ensayo.pdf`;
    const evidence = await rpc<Json>(db, STUDENT, 'sp_add_evidence', {
      challenge_id: challengeId, title: 'Informe de prueba', kind: 'pdf', storage_path: storagePath, file_name: 'ensayo.pdf',
      mime_type: 'application/pdf', size_bytes: 2048, task_id: task.id, deliverable_id: deliverableId, competency_ids: [COMP(5)] });
    await db.query("insert into storage.objects(bucket_id, name) values ('evidence', $1)", [storagePath]);
    const hours = await rpc<Json>(db, STUDENT, 'sp_save_vath', {
      challenge_id: challengeId, activity_date: today, activity: 'Prueba del ensayo', description: 'Redacción del informe de prueba.',
      hours: 2, evidence_ids: [evidence.id], task_id: task.id });
    const request = (await rpc<Json>(db, STUDENT, 'sp_submit_for_validation', { challenge_id: challengeId, note: 'Entrega del ensayo.' })).request_id;

    // 7. The supervisor validates and issues the credential.
    const detail = await rpc<Json>(db, SUPERVISOR, 'sp_validation', { id: request });
    const result = await rpc<Json>(db, SUPERVISOR, 'sp_complete_validation', {
      request_id: request, vath: [{ id: hours.id, decision: 'verify' }],
      evidence: detail.evidence.filter((e: Json) => e.in_request).map((e: Json) => ({ id: e.id, decision: 'approve' })),
      competencies: [{ competency_id: COMP(5), level: 4, comment: 'Bien resuelto.' }, { competency_id: COMP(20), level: 3 }],
      summary_comment: 'Ensayo completo.', issue_credential: true });
    credentialCode = result.credential_code;
    expect(credentialCode).toMatch(/^SKP-/);

    // 8. The student publishes, issues the hours certificate and reports a problem; AINDEV handles it and revokes the credential.
    await rpc(db, STUDENT, 'sp_update_privacy', { skillpass_public: true, open_to_opportunities: true });
    expect((await rpc<Json>(db, STUDENT, 'sp_issue_hour_certificate')).code).toMatch(/^CST-/);
    const [{ id: credentialId }] = (await db.query<{ id: string }>('select id from public.credentials where code = $1', [credentialCode])).rows;
    const incident = await rpc<Json>(db, STUDENT, 'sp_report_incident', { entity_type: 'credential', entity_id: credentialId, category: 'technical',
      description: 'Reporte de prueba del ensayo general.' });
    await rpc(db, USERS.admin, 'sp_admin_update_incident', { incident_id: incident.id, status: 'resolved', resolution: 'Reporte de prueba atendido.' });
    await rpc(db, USERS.admin, 'sp_revoke_credential', { credential_id: credentialId, reason: 'Ensayo general: datos de prueba.' });

    // 9. The company closes the challenge; the student deletes the account (it has history, so it stays anonymous).
    await rpc(db, COMPANY, 'sp_set_challenge_status', { challenge_id: challengeId, status: 'completed' });
    expect(await rpc<Json>(db, STUDENT, 'sp_delete_my_account', { confirm: 'delete' })).toEqual({ status: 'deleted' });
    const [anonymous] = (await db.query<Json>('select full_name, deleted_at is not null as deleted from public.profiles where id = $1', [STUDENT])).rows;
    expect(anonymous).toEqual({ full_name: 'Cuenta eliminada', deleted: true });

    // The rehearsal left records across the schema, e-mails in the queue included.
    const during = await counts();
    for (const table of ['public.organizations', 'public.challenges', 'public.credentials', 'public.hour_certificates', 'public.audit_logs',
      'public.notifications', 'public.email_outbox', 'public.incidents', 'public.university_refusals', 'public.invitations', 'auth.users']) {
      expect(during[table], table).toBeGreaterThan(before[table].rows);
    }
  });

  it('reports what it would remove, changing nothing (dry run)', async () => {
    const snapshot = await tables();
    const report = await cleanup([uniOrg, companyOrg], EMAILS, false);
    expect(await tables()).toEqual(snapshot);
    expect(report.mode).toBe('dry_run');
    expect(report.organizations.map((o: Json) => o.name)).toEqual(['ENSAYO Empresa AINDEV', 'ENSAYO Universidad AINDEV']);
    expect(report.accounts.map((a: Json) => [a.id, a.deleted_from_app]).sort()).toEqual(
      [[UNI, false], [COMPANY, false], [SUPERVISOR, false], [STUDENT, true], [STUDENT2, false]].sort());
    expect(report.emails_without_account).toEqual([EMAILS[3]]); // deleted from the app: found through its records instead
    expect(report.credentials).toEqual([{ code: credentialCode, status: 'revoked' }]);
    expect(report.counts).toMatchObject({ organizations: 2, accounts: 5, challenges: 1, applications: 1, evidence: 1, vath_entries: 1,
      validation_requests: 1, credentials: 1, hour_certificates: 1, invitations: 2, incidents: 1 });
    expect(report.counts.audit_logs).toBeGreaterThan(10);
    expect(report.counts.email_outbox).toBeGreaterThan(0);
    expect(report.evidence_files).toEqual([`${STUDENT}/${challengeId}/a1b2c3d4-ensayo.pdf`]);
    expect(report.files_in_storage).toEqual(report.evidence_files);
  });

  it('refuses, changing nothing, whatever is not plainly rehearsal data', async () => {
    const orgs = [uniOrg, companyOrg];
    // An organization not named «ENSAYO …», or one that does not exist.
    await expectRefused([...orgs, ORGS.nova], EMAILS, /only companies or universities named «ENSAYO …»/);
    await expectRefused([...orgs, '20000000-0000-4000-8000-0000000000ff'], EMAILS, /organization not found/);
    // Someone who took part but is not listed: here the supervisor, then a real student who applied to the rehearsal challenge.
    await expectRefused(orgs, EMAILS.filter((e) => e !== EMAILS[2]), /not listed.*Ensayo Supervisor/);
    await db.query(`insert into public.applications(challenge_id, student_id, motivation, status) values ($1, $2, 'Me interesa este reto de verdad.', 'submitted')`,
      [challengeId, USERS.valeria]);
    await expectRefused(orgs, EMAILS, /not listed.*Valeria/);
    await db.query('delete from public.applications where challenge_id = $1 and student_id = $2', [challengeId, USERS.valeria]);
    // A listed account that is an admin, or that has a life outside the rehearsal.
    await expectRefused(orgs, [...EMAILS, 'admin@demo.skillpass.invalid'], /admin accounts are never removed/);
    await expectRefused(orgs, [...EMAILS, 'maria.torres@demo.skillpass.invalid'], /records outside the rehearsal/);
    // The evidence file is still in Storage.
    await expectRefused(orgs, EMAILS, /delete these files first/);
    // A dry run never refuses because of files: it lists them.
    expect((await cleanup(orgs, EMAILS, false)).files_in_storage).toHaveLength(1);
  });

  it('removes everything the rehearsal left, and nothing else', async () => {
    await db.query("delete from storage.objects where bucket_id = 'evidence' and name like $1", [`${STUDENT}/%`]);
    const report = await cleanup([uniOrg, companyOrg], EMAILS, true);
    expect(report.mode).toBe('applied');
    expect(report.files_in_storage).toEqual([]);

    // Every table is back as it was, row for row; the audit log keeps one entry more.
    const { 'public.audit_logs': audit, ...after } = await tables();
    const { 'public.audit_logs': auditBefore, ...rest } = before;
    expect(after).toEqual(rest);
    expect(audit.rows).toBe(auditBefore.rows + 1);
    const [entry] = (await db.query<Json>("select actor_id, entity_type, after from public.audit_logs where action = 'rehearsal_cleanup'")).rows;
    expect(entry.actor_id).toBeNull();
    expect(entry.entity_type).toBe('rehearsal');
    expect(entry.after.organizations.sort()).toEqual(['ENSAYO Empresa AINDEV', 'ENSAYO Universidad AINDEV']);
    expect(entry.after.counts).toEqual(report.counts);
    expect(JSON.stringify(entry.after)).not.toContain('@');

    expect(await rpc(db, null, 'sp_public_credential', { code: credentialCode })).toBeNull();
    // The demo data around it is intact: María's credential still verifies.
    expect((await rpc<Json>(db, null, 'sp_public_credential', { code: 'SKP-2026-4A7C-91D2' })).verification.status).toBe('valid');
  });

  it('leaves every integrity guard on', async () => {
    const guards = (await db.query<{ t: string; g: string; on: string }>(
      `select c.relname as t, tg.tgname as g, tg.tgenabled as on from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
       where not tg.tgisinternal and (c.relname, tg.tgname) in (${GUARDS.map(([t, g]) => `('${t}', '${g}')`).join(', ')}) order by 1, 2`)).rows;
    expect(guards).toHaveLength(GUARDS.length);
    expect(guards.every((g) => g.on === 'O')).toBe(true);
    await expect(db.query("delete from public.credentials where code = 'SKP-2026-4A7C-91D2'")).rejects.toThrow(/credential_immutable/);
    await expect(db.query('update public.audit_logs set action = action')).rejects.toThrow(/append_only/);
  });

  it('prints the SQL to run from the command line, refusing anything but organization ids and e-mail addresses', async () => {
    const options = parseCleanupArgs(['--org', uniOrg, `--org=${companyOrg.toUpperCase()}`, '--email', 'Ensayo+Uno@Example.com', '--email', 'ensayo+uno@example.com']);
    expect(options).toEqual({ orgs: [uniOrg, companyOrg], emails: ['ensayo+uno@example.com'], apply: false });
    expect(parseCleanupArgs(['--org', uniOrg, '--email', 'a@b.co', '--apply']).apply).toBe(true);
    for (const argv of [[], ['--org', uniOrg], ['--email', 'a@b.co'], ['--org', 'nova', '--email', 'a@b.co'],
      ['--org', uniOrg, '--email', "x'); drop table x; --@b.co"], ['--org', uniOrg, '--email', 'a@b.co', '--force']]) {
      expect(() => parseCleanupArgs(argv), argv.join(' ')).toThrow();
    }
    const dryRun = cleanupSql({ orgs: [uniOrg], emails: ['a@b.co'] });
    expect(dryRun).toContain('DRY RUN');
    expect(dryRun.trim().endsWith(cleanupCall({ orgs: [uniOrg], emails: ['a@b.co'] }))).toBe(true);
    expect(cleanupSql({ orgs: [uniOrg], emails: ['a@b.co'], apply: true })).toMatch(/APPLY[\s\S]*, true\) as report;\s*$/);

    const out = execFileSync('node', ['scripts/rehearsal-cleanup.mjs', '--org', uniOrg, '--email', 'a@b.co'], { encoding: 'utf8' });
    expect(out).toBe(cleanupSql({ orgs: [uniOrg], emails: ['a@b.co'] }));
    expect(() => execFileSync('node', ['scripts/rehearsal-cleanup.mjs', '--org', 'nova'], { stdio: 'pipe' })).toThrow();
    // What it prints runs as is: here, a dry run of organizations that no longer exist is refused by the database.
    await expect(db.exec(dryRun)).rejects.toThrow(/organization not found/);
  });
});
