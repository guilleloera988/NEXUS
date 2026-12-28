import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { missingForPublish } from '@/lib/challenge-readiness';
import { SEED_COMPETENCIES } from '@/lib/competency-catalog';
import { CHALLENGE, COMP, DELIVERABLE, ORGS, TASK, USERS, createDatabase, rpc, sql, type TestDb } from './helpers/pg';

type Row = Record<string, unknown>;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let db: TestDb;
const APP_TABLES = 38;

const challengeInput = (overrides: Json = {}) => ({
  organization_id: ORGS.nova,
  title: 'Quality Inspection Digital Checklist',
  summary: 'Digitalizar la lista de verificación de calidad.',
  description: 'Reto de prueba automatizada.',
  problem: 'Las inspecciones se registran en papel y se pierden.',
  objective: 'Entregar un prototipo de checklist digital validado en planta.',
  industry: 'manufacturing',
  tags: ['manufacturing', 'software'],
  target_careers: ['Sistemas'],
  modality: 'hybrid',
  location: 'Aguascalientes, Ags.',
  duration_weeks: 4,
  start_date: '2026-03-01',
  end_date: '2026-12-15',
  max_participants: 2,
  estimated_vath: 40,
  supervisor_id: USERS.carlos,
  conditions: 'Visitas a planta acordadas.',
  compensation_type: 'stipend',
  compensation_details: 'Apoyo económico de prueba.',
  ip_policy: 'shared',
  ip_details: 'Acuerdo de prueba.',
  confidentiality: 'public',
  publication_policy: 'public_allowed',
  competencies: [{ competency_id: COMP(5), required_level: 3 }, { competency_id: COMP(20), required_level: 3 }],
  deliverables: [{ title: 'Prototipo de checklist', description: 'Versión funcional', due_date: '2026-11-30' }],
  ...overrides,
});

const expectError = async (promise: Promise<unknown>, pattern: RegExp) => {
  await expect(promise).rejects.toThrow(pattern);
};

/** sp_raise reports "sp:<key>" with the offending field in DETAIL (the app shows that field next to the message). */
const expectSpError = async (promise: Promise<unknown>, key: string, field: string) => {
  const error = await promise.then(() => null, (e: { message?: string; detail?: string }) => e);
  expect(error, `expected sp:${key} (${field})`).not.toBeNull();
  expect({ message: error?.message, detail: error?.detail }).toEqual({ message: `sp:${key}`, detail: field });
};

beforeAll(async () => {
  db = await createDatabase({
    extraSql: 'create table public.unrelated_app(value text); grant select on public.unrelated_app to anon;'
      + ' alter default privileges in schema public grant all on tables to anon, authenticated;'
      + ' alter default privileges in schema public grant execute on functions to anon, authenticated;',
  });
});
afterAll(async () => { await db?.close(); });

describe('schema, grants and RLS baseline', () => {
  it('enables RLS on every application table', async () => {
    const rows = await db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and relname <> 'unrelated_app'");
    expect(rows.rows).toHaveLength(APP_TABLES);
    expect(rows.rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });

  it('never grants direct write privileges to API roles, even with Supabase-style default privileges', async () => {
    const rows = await db.query<Row>(
      "select table_name, privilege_type, grantee from information_schema.role_table_grants where table_schema = 'public' and table_name <> 'unrelated_app' and grantee in ('anon','authenticated') and privilege_type <> 'SELECT'");
    expect(rows.rows).toEqual([]);
    const anon = await db.query<Row>(
      "select table_name from information_schema.role_table_grants where table_schema = 'public' and table_name <> 'unrelated_app' and grantee = 'anon'");
    expect(anon.rows).toEqual([]);
  });

  it('keeps unrelated tables untouched and exposes only the public verification functions to anon', async () => {
    await expect(sql(db, null, 'select * from public.unrelated_app')).resolves.toEqual([]);
    const fns = await db.query<{ proname: string }>(
      "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'sp\\_%' and has_function_privilege('anon', p.oid, 'execute') order by 1");
    expect(fns.rows.map((r) => r.proname)).toEqual(['sp_email_claim', 'sp_email_done', 'sp_health', 'sp_is_public_evidence_object', 'sp_public_challenge', 'sp_public_competencies', 'sp_public_credential', 'sp_public_evidence_file', 'sp_public_hour_certificate', 'sp_public_interview', 'sp_public_join_link', 'sp_public_skillpass', 'sp_rate_limit', 'sp_report_app_error']);
  });

  it('blocks anonymous table reads and private RPCs', async () => {
    await expectError(sql(db, null, 'select * from public.profiles'), /permission denied/);
    await expectError(sql(db, null, 'select * from public.evidence'), /permission denied/);
    await expectError(rpc(db, null, 'sp_me'), /permission denied/);
    await expectError(rpc(db, null, 'sp_save_challenge', challengeInput()), /permission denied/);
  });

  it('rejects direct writes from signed-in users (mutations must use RPCs)', async () => {
    for (const q of [
      "update public.profiles set role = 'admin'",
      "update public.vath_entries set status = 'verified', verified_hours = submitted_hours",
      "insert into public.credentials(code) values ('SKP-2026-AAAA-BBBB')",
      'delete from public.audit_logs',
      "insert into public.competency_assessments(level) values (5)",
    ]) {
      await expectError(sql(db, USERS.maria, q), /permission denied/);
    }
  });
});

describe('account creation and roles', () => {
  it('never grants privileged roles from sign-up metadata', async () => {
    await db.query("insert into auth.users(id, email, raw_user_meta_data) values ('10000000-0000-4000-8000-000000000099', 'hostile@test.invalid', '{\"full_name\":\"Hostile\",\"account_type\":\"admin\"}')");
    const [p] = (await db.query<Row>("select role, onboarding_completed from public.profiles where id = '10000000-0000-4000-8000-000000000099'")).rows;
    expect(p).toEqual({ role: 'student', onboarding_completed: false });
  });

  it('grants supervisor only through an invitation from the organization', async () => {
    await expectError(rpc(db, USERS.maria, 'sp_invite_member', { organization_id: ORGS.nova, email: 'nuevo.supervisor@test.invalid', member_role: 'supervisor' }), /forbidden/);
    const result = await rpc<Json>(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'nuevo.supervisor@test.invalid', member_role: 'supervisor' });
    expect(result.status).toBe('invited');
    await db.query("insert into auth.users(id, email, raw_user_meta_data) values ('10000000-0000-4000-8000-000000000098', 'nuevo.supervisor@test.invalid', '{\"full_name\":\"Nuevo Supervisor\",\"account_type\":\"company\"}')");
    // Joining takes the person's explicit answer (R-1).
    const [invitation] = await rpc<Json[]>(db, '10000000-0000-4000-8000-000000000098', 'sp_my_invitations');
    await rpc(db, '10000000-0000-4000-8000-000000000098', 'sp_respond_invitation', { invitation_id: invitation.id, accept: true });
    const [p] = (await db.query<Row>("select p.role, m.member_role from public.profiles p join public.organization_members m on m.user_id = p.id where p.id = '10000000-0000-4000-8000-000000000098'")).rows;
    expect(p).toEqual({ role: 'supervisor', member_role: 'supervisor' });
  });

  it('does not let a user change their own role through profile updates', async () => {
    const hostile = '10000000-0000-4000-8000-000000000099';
    await rpc(db, hostile, 'sp_update_profile', { full_name: 'Hostile', role: 'admin', skill_ids: [COMP(1)] });
    const me = await rpc<Json>(db, hostile, 'sp_me');
    expect(me.profile.role).toBe('student');
    await expectError(rpc(db, hostile, 'sp_admin_set_user_role', { user_id: hostile, role: 'company' }), /admin_only/);
  });
});

describe('core workflow — acceptance flows 01 to 10', () => {
  let challengeId = '';
  let applicationId = '';
  let evidenceId = '';
  let vathId = '';
  let requestId = '';
  let credentialCode = '';

  it('FLOW 01 · a company creates and publishes a challenge that persists', async () => {
    const created = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput());
    challengeId = created.id;
    const published = await rpc<Json>(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: challengeId, status: 'recruiting' });
    expect(published.status).toBe('recruiting');
    const detail = await rpc<Json>(db, USERS.valeria, 'sp_challenge', { id: challengeId });
    expect(detail.challenge.title).toBe('Quality Inspection Digital Checklist');
    expect(detail.competencies).toHaveLength(2);
    expect(detail.deliverables).toHaveLength(1);
    expect(detail.challenge.compensation_type).toBe('stipend');
  });

  it('FLOW 01 · enforces company authorization, verification and the fair-work guardrail', async () => {
    await expectError(rpc(db, USERS.maria, 'sp_save_challenge', challengeInput()), /forbidden/);
    await expectError(rpc(db, USERS.mariana, 'sp_save_challenge', challengeInput({ id: challengeId })), /forbidden/);
    await expectError(rpc(db, USERS.carlos, 'sp_save_challenge', challengeInput({ id: challengeId })), /forbidden/);
    await expectError(rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ compensation_type: 'none', estimated_vath: 120 })), /fair_work_unpaid_limit/);
    const pending = await rpc<Json>(db, USERS.ruben, 'sp_save_challenge', challengeInput({ organization_id: ORGS.agroPending, supervisor_id: null }));
    await expectError(rpc(db, USERS.ruben, 'sp_set_challenge_status', { challenge_id: pending.id, status: 'recruiting' }), /organization_not_verified/);
    await expectError(rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: challengeId, status: 'completed' }), /invalid_transition/);
    const draft = await rpc<Json>(db, USERS.valeria, 'sp_challenge', { id: pending.id });
    expect(draft).toBeNull();
  });

  it('FLOW 02 · a student applies with a transparent Skills Match and is assigned', async () => {
    const applied = await rpc<Json>(db, USERS.valeria, 'sp_apply', { challenge_id: challengeId, motivation: 'Quiero digitalizar procesos de calidad en planta con datos reales.' });
    applicationId = applied.id;
    expect(applied.match_score).toBeGreaterThanOrEqual(0);
    await expectError(rpc(db, USERS.valeria, 'sp_apply', { challenge_id: challengeId, motivation: 'Segundo intento de aplicación repetida.' }), /already_applied/);
    await expectError(rpc(db, USERS.laura, 'sp_apply', { challenge_id: challengeId, motivation: 'Una empresa no puede aplicar a retos.' }), /students_only/);

    const asCompany = await rpc<Json>(db, USERS.laura, 'sp_challenge', { id: challengeId });
    const app = asCompany.applications.find((a: Json) => a.id === applicationId);
    expect(app.match.score).toBe(app.score);
    expect(app.match.skills + app.match.interests + app.match.career + app.match.availability).toBeCloseTo(app.score, -0.5);

    await expectError(rpc(db, USERS.hector, 'sp_decide_application', { application_id: applicationId, decision: 'accept' }), /forbidden/);
    await expectError(rpc(db, USERS.valeria, 'sp_decide_application', { application_id: applicationId, decision: 'accept' }), /forbidden/);
    const decided = await rpc<Json>(db, USERS.laura, 'sp_decide_application', { application_id: applicationId, decision: 'accept', note: 'Bienvenida al reto.' });
    expect(decided.status).toBe('accepted');

    const workspace = await rpc<Json>(db, USERS.valeria, 'sp_workspace', { challenge_id: challengeId });
    expect(workspace.role_view).toBe('participant');
    expect(workspace.my_assignment.status).toBe('active');
    const outsider = await rpc<Json>(db, USERS.andres, 'sp_workspace', { challenge_id: challengeId });
    expect(outsider).toEqual({ forbidden: true });
  });

  it('FLOW 02 · records the decision history', async () => {
    const detail = await rpc<Json>(db, USERS.laura, 'sp_challenge', { id: challengeId });
    const actions = detail.decision_history.map((h: Json) => h.action);
    expect(actions).toContain('application_decided');
    const decision = detail.decision_history.find((h: Json) => h.action === 'application_decided');
    expect(decision.before.status).toBe('submitted');
    expect(decision.after.status).toBe('accepted');
  });

  it('FLOW 03 · evidence is attached to the challenge and assignment', async () => {
    // Evidence names its task and, as this challenge has deliverables, its deliverable.
    const [{ id: deliverableId }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [challengeId])).rows;
    const task = await rpc<Json>(db, USERS.valeria, 'sp_save_task', { challenge_id: challengeId, title: 'Diseñar el checklist digital', deliverable_id: deliverableId });
    const refs = { task_id: task.id, deliverable_id: deliverableId };
    const link = await rpc<Json>(db, USERS.valeria, 'sp_add_evidence', {
      challenge_id: challengeId, title: 'Prototipo del checklist', description: 'Enlace al prototipo', kind: 'link',
      url: 'https://example.com/checklist', competency_ids: [COMP(5)], ...refs,
    });
    evidenceId = link.id;
    const file = await rpc<Json>(db, USERS.valeria, 'sp_add_evidence', {
      challenge_id: challengeId, title: 'Reporte de pruebas', kind: 'pdf', storage_path: `${USERS.valeria}/${challengeId}/abc123-reporte.pdf`,
      file_name: 'reporte.pdf', mime_type: 'application/pdf', size_bytes: 2048, ...refs,
    });
    expect(file.id).toBeTruthy();
    const [row] = await sql<Row>(db, USERS.valeria, 'select challenge_id, status, student_id, task_id, deliverable_id from public.evidence where id = $1', [evidenceId]);
    expect(row).toEqual({ challenge_id: challengeId, status: 'draft', student_id: USERS.valeria, ...refs });

    await expectError(rpc(db, USERS.valeria, 'sp_add_evidence', { challenge_id: challengeId, title: 'Ruta ajena', kind: 'pdf',
      storage_path: `${USERS.maria}/${challengeId}/x.pdf`, file_name: 'x.pdf', mime_type: 'application/pdf', size_bytes: 10, ...refs }), /invalid_field/);
    await expectError(rpc(db, USERS.valeria, 'sp_add_evidence', { challenge_id: challengeId, title: 'Ejecutable', kind: 'file',
      storage_path: `${USERS.valeria}/${challengeId}/x.exe`, file_name: 'x.exe', mime_type: 'application/x-msdownload', size_bytes: 10, ...refs }), /invalid_file_type/);
    await expectError(rpc(db, USERS.valeria, 'sp_add_evidence', { challenge_id: challengeId, title: 'Inseguro', kind: 'link', url: 'http://example.com', ...refs }), /invalid_field/);
    await expectError(rpc(db, USERS.andres, 'sp_add_evidence', { challenge_id: challengeId, title: 'Intruso', kind: 'link', url: 'https://example.com', ...refs }), /not_assigned/);
  });

  it('FLOW 03 · drafts stay private to their author', async () => {
    const reviewerView = await sql<Row>(db, USERS.carlos, 'select id from public.evidence where id = $1', [evidenceId]);
    expect(reviewerView).toEqual([]);
  });

  it('FLOW 04 · VATH entries validate hours, dates, duplicates and evidence', async () => {
    // Days far behind the seed's own hours, which move with the calendar: on 24 December 2026 the seed filled 20 September.
    const base = { challenge_id: challengeId, activity_date: '2026-03-20', activity: 'Diseño del checklist', description: 'Diseño de los campos de inspección con el equipo de calidad.', hours: 6, evidence_ids: [evidenceId] };
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { ...base, hours: -2 }), /invalid_field/);
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { ...base, hours: 0 }), /invalid_field/);
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { ...base, hours: 20 }), /invalid_field/);
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { ...base, activity_date: '2099-01-01' }), /vath_future_date/);
    const saved = await rpc<Json>(db, USERS.valeria, 'sp_save_vath', base);
    vathId = saved.id;
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', base), /vath_duplicate/);
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { ...base, activity: 'Otra actividad del mismo día', hours: 11 }), /vath_daily_limit/);
    const noEvidence = await rpc<Json>(db, USERS.valeria, 'sp_save_vath', { ...base, activity_date: '2026-03-21', activity: 'Pruebas sin evidencia', evidence_ids: [] });
    await expectError(rpc(db, USERS.valeria, 'sp_submit_for_validation', { challenge_id: challengeId }), /vath_requires_evidence/);
    await rpc(db, USERS.valeria, 'sp_delete_vath', { id: noEvidence.id });
  });

  it('FLOW 04 · submitted hours stay pending validation with submitted and verified hours separated', async () => {
    const submitted = await rpc<Json>(db, USERS.valeria, 'sp_submit_for_validation', { challenge_id: challengeId, note: 'Primera entrega.' });
    requestId = submitted.request_id;
    expect(submitted.vath_count).toBe(1);
    expect(submitted.evidence_count).toBe(2);
    const [entry] = await sql<Row>(db, USERS.valeria, 'select status, submitted_hours::float8 as submitted, verified_hours from public.vath_entries where id = $1', [vathId]);
    expect(entry).toEqual({ status: 'submitted', submitted: 6, verified_hours: null });
    await expectError(rpc(db, USERS.valeria, 'sp_save_vath', { id: vathId, challenge_id: challengeId, activity_date: '2026-03-20', activity: 'Cambio tardío', description: 'Intento de editar horas enviadas.', hours: 12 }), /vath_locked/);
  });

  it('FLOW 05 · the supervisor can review hours and evidence; other organizations cannot', async () => {
    const queue = await rpc<Json>(db, USERS.carlos, 'sp_validation_queue');
    expect(queue.pending.map((r: Json) => r.id)).toContain(requestId);
    const detail = await rpc<Json>(db, USERS.carlos, 'sp_validation', { id: requestId });
    expect(detail.can_decide).toBe(true);
    expect(detail.vath).toHaveLength(1);
    expect(detail.evidence.length).toBeGreaterThanOrEqual(2);
    expect(detail.student.full_name).toBe('Valeria Núñez');

    expect(await rpc(db, USERS.hector, 'sp_validation', { id: requestId })).toBeNull();
    expect(await rpc(db, USERS.elena, 'sp_validation', { id: requestId })).toBeNull();
    await expectError(rpc(db, USERS.hector, 'sp_complete_validation', { request_id: requestId }), /forbidden/);
    await expectError(rpc(db, USERS.elena, 'sp_complete_validation', { request_id: requestId }), /forbidden/);
    await expectError(rpc(db, USERS.valeria, 'sp_complete_validation', { request_id: requestId }), /forbidden/);
  });

  it('FLOW 06 · validation requires justified adjustments and stores verified hours, rubric and audit trail', async () => {
    const detail = await rpc<Json>(db, USERS.carlos, 'sp_validation', { id: requestId });
    const evidence = detail.evidence.filter((e: Json) => e.in_request).map((e: Json) => ({ id: e.id, decision: 'approve' }));
    const competencies = [{ competency_id: COMP(5), level: 4, comment: 'Automatización bien resuelta.' }, { competency_id: COMP(20), level: 2 }];

    await expectError(rpc(db, USERS.carlos, 'sp_complete_validation', { request_id: requestId, vath: [], evidence, competencies }), /missing_decision/);
    await expectError(rpc(db, USERS.carlos, 'sp_complete_validation', { request_id: requestId, vath: [{ id: vathId, decision: 'adjust', verified_hours: 5 }], evidence, competencies }), /comment_required/);
    await expectError(rpc(db, USERS.carlos, 'sp_complete_validation', { request_id: requestId, vath: [{ id: vathId, decision: 'adjust', verified_hours: 7, comment: 'Más horas que las declaradas.' }], evidence, competencies }), /adjust_must_reduce/);
    await expectError(rpc(db, USERS.carlos, 'sp_complete_validation', { request_id: requestId, vath: [{ id: vathId, decision: 'verify' }], evidence, competencies: [{ competency_id: COMP(9), level: 4 }] }), /invalid_field/);

    const result = await rpc<Json>(db, USERS.carlos, 'sp_complete_validation', {
      request_id: requestId,
      vath: [{ id: vathId, decision: 'adjust', verified_hours: 5, comment: 'Se reconocen 5 h según la minuta de la sesión.' }],
      evidence, competencies, summary_comment: 'Buen trabajo.', issue_credential: true,
    });
    expect(result.outcome).toBe('approved');
    expect(Number(result.verified_hours)).toBe(5);
    credentialCode = result.credential_code;
    expect(credentialCode).toMatch(/^SKP-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

    const [entry] = await sql<Row>(db, USERS.valeria, 'select status, submitted_hours::float8 as submitted, verified_hours::float8 as verified, validated_by from public.vath_entries where id = $1', [vathId]);
    expect(entry).toEqual({ status: 'adjusted', submitted: 6, verified: 5, validated_by: USERS.carlos });
    const decisions = await sql<Row>(db, USERS.valeria, "select item_type, decision, previous_value, new_value, decided_by from public.validation_decisions where request_id = $1 and item_type = 'vath'", [requestId]);
    expect(decisions).toEqual([{ item_type: 'vath', decision: 'adjusted', previous_value: { status: 'submitted', submitted_hours: 6 }, new_value: { status: 'adjusted', verified_hours: 5 }, decided_by: USERS.carlos }]);
    const assessments = await sql<Row>(db, USERS.valeria, 'select competency_id, level, assessor_id from public.competency_assessments where request_id = $1 order by level desc', [requestId]);
    expect(assessments).toHaveLength(2);
    await expectError(rpc(db, USERS.carlos, 'sp_complete_validation', { request_id: requestId }), /request_closed/);
  });

  it('FLOW 07 · SkillPass shows the verified project, VATH and only competencies assessed at level 3+', async () => {
    const pass = await rpc<Json>(db, USERS.valeria, 'sp_skillpass_me');
    const credential = pass.credentials.find((c: Json) => c.code === credentialCode);
    expect(credential.challenge_title).toBe('Quality Inspection Digital Checklist');
    expect(Number(credential.verified_hours)).toBe(5);
    expect(credential.competencies.map((c: Json) => c.slug)).toEqual(['process-automation']);
    expect(pass.verified_competencies.map((c: Json) => c.slug)).toContain('process-automation');
    expect(pass.verified_competencies.map((c: Json) => c.slug)).not.toContain('problem-solving');
    expect(pass.developing.map((c: Json) => c.slug)).toContain('problem-solving');
    expect(Number(pass.totals.credentialed_vath)).toBe(26 + 5);
  });

  it('FLOW 08 · anyone can verify the credential without signing in; private data stays out', async () => {
    const pub = await rpc<Json>(db, null, 'sp_public_credential', { code: credentialCode.toLowerCase() });
    expect(pub.verification.status).toBe('valid');
    expect(pub.holder.full_name).toBe('Valeria Núñez');
    expect(pub.credential.organization_name).toBe('Nova Manufacturing (DEMO)');
    const serialized = JSON.stringify(pub);
    expect(serialized).not.toMatch(/@|storage_path|review_comment|validation_comment|motivation/);
    expect(await rpc(db, null, 'sp_public_credential', { code: 'SKP-2026-0000-0000' })).toBeNull();
    expect(await rpc(db, null, 'sp_public_credential', { code: "' or 1=1 --" })).toBeNull();
  });

  it('FLOW 08 · the holder controls publication of the SkillPass and of each credential', async () => {
    const pass = await rpc<Json>(db, null, 'sp_public_skillpass', { slug: 'valeria-nunez-demo' });
    expect(pass.credentials.map((c: Json) => c.code)).toContain(credentialCode);
    await rpc(db, USERS.valeria, 'sp_update_privacy', { skillpass_public: false });
    expect(await rpc(db, null, 'sp_public_skillpass', { slug: 'valeria-nunez-demo' })).toBeNull();
    const own = await rpc<Json>(db, USERS.valeria, 'sp_skillpass_me');
    const credId = own.credentials.find((c: Json) => c.code === credentialCode).id;
    await rpc(db, USERS.valeria, 'sp_set_credential_verification', { credential_id: credId, enabled: false });
    expect(await rpc(db, null, 'sp_public_credential', { code: credentialCode })).toBeNull();
    await rpc(db, USERS.valeria, 'sp_set_credential_verification', { credential_id: credId, enabled: true });
    await rpc(db, USERS.valeria, 'sp_update_privacy', { skillpass_public: true });
    await expectError(rpc(db, USERS.maria, 'sp_set_credential_verification', { credential_id: credId, enabled: false }), /forbidden/);
  });

  it('FLOW 08 · public pages list only evidence the student published and the challenge allows', async () => {
    const pub = await rpc<Json>(db, null, 'sp_public_credential', { code: 'SKP-2026-4A7C-91D2' });
    expect(pub.credential.confidential).toBe(false);
    expect(pub.credential.public_evidence.map((e: Json) => e.title)).toEqual(['Tablero de inventario (captura)']);
    const file = await rpc<Json>(db, null, 'sp_public_evidence_file', { evidence_id: '60000000-0000-4000-8000-000000000005' });
    expect(file.storage_path).toContain('dashboard-inventario.png');
    expect(await rpc(db, null, 'sp_public_evidence_file', { evidence_id: '60000000-0000-4000-8000-000000000006' })).toBeNull();
  });

  it('FLOW 10 · university analytics aggregate real records for their own students only', async () => {
    const before = await rpc<Json>(db, USERS.elena, 'sp_university_dashboard');
    expect(before.stats.completed_projects).toBe(5); // 4 seeded + Valeria's new credential
    expect(Number(before.stats.verified_vath)).toBe(112 + 5);
    expect(before.students.map((s: Json) => s.full_name)).not.toContain('Camila Ortiz');
    const other = await rpc<Json>(db, USERS.luis, 'sp_university_dashboard');
    expect(other.students.map((s: Json) => s.full_name).sort()).toEqual(['Camila Ortiz', 'Ricardo Peña']);
    expect(await rpc<Json>(db, USERS.maria, 'sp_university_dashboard')).toEqual({ organization: null });
  });

  it('revocation is admin-only, final, and removes the credential from public totals', async () => {
    const own = await rpc<Json>(db, USERS.valeria, 'sp_skillpass_me');
    const credId = own.credentials.find((c: Json) => c.code === credentialCode).id;
    await expectError(rpc(db, USERS.laura, 'sp_revoke_credential', { credential_id: credId, reason: 'Intento de empresa.' }), /admin_only/);
    await rpc(db, USERS.admin, 'sp_revoke_credential', { credential_id: credId, reason: 'Prueba automatizada de revocación.' });
    const pub = await rpc<Json>(db, null, 'sp_public_credential', { code: credentialCode });
    expect(pub.verification.status).toBe('revoked');
    const pass = await rpc<Json>(db, null, 'sp_public_skillpass', { slug: 'valeria-nunez-demo' });
    expect(pass.credentials.map((c: Json) => c.code)).not.toContain(credentialCode);
    await expectError(rpc(db, USERS.admin, 'sp_revoke_credential', { credential_id: credId, reason: 'Segunda revocación.' }), /credential_not_active/);
  });
});

describe('row level security isolation', () => {
  it('reviewers of another company cannot read Nova records', async () => {
    const vath = await sql<Row>(db, USERS.hector, "select id from public.vath_entries where challenge_id = $1", [CHALLENGE(1)]);
    const evidence = await sql<Row>(db, USERS.hector, "select id from public.evidence where challenge_id = $1", [CHALLENGE(1)]);
    const applications = await sql<Row>(db, USERS.hector, "select id from public.applications where challenge_id = $1", [CHALLENGE(3)]);
    expect([vath, evidence, applications]).toEqual([[], [], []]);
  });

  it('teammates share the workspace but never each other\'s hours', async () => {
    const hours = await sql<Row>(db, USERS.maria, 'select student_id from public.vath_entries where challenge_id = $1', [CHALLENGE(1)]);
    expect(new Set(hours.map((h) => h.student_id))).toEqual(new Set([USERS.maria]));
    const tasks = await sql<Row>(db, USERS.maria, 'select id from public.tasks where challenge_id = $1', [CHALLENGE(1)]);
    expect(tasks.length).toBeGreaterThan(0);
    // A teammate's evidence reaches the workspace masked (R-4), never as a row with its review.
    expect(await sql<Row>(db, USERS.maria, 'select status from public.evidence where student_id = $1', [USERS.diego])).toEqual([]);
  });

  it('university staff never read evidence content or VATH rows directly', async () => {
    expect(await sql<Row>(db, USERS.elena, 'select id from public.evidence')).toEqual([]);
    expect(await sql<Row>(db, USERS.elena, 'select id from public.vath_entries')).toEqual([]);
    const students = await sql<Row>(db, USERS.elena, "select id from public.profiles where role = 'student'");
    expect(students.length).toBe(6);
  });

  it('a student only sees their own notifications, applications and credentials', async () => {
    const notifications = await sql<Row>(db, USERS.maria, 'select distinct user_id from public.notifications');
    expect(notifications.map((n) => n.user_id)).toEqual([USERS.maria]);
    const apps = await sql<Row>(db, USERS.maria, 'select distinct student_id from public.applications');
    expect(apps.map((a) => a.student_id)).toEqual([USERS.maria]);
    const creds = await sql<Row>(db, USERS.maria, 'select distinct student_id from public.credentials');
    expect(creds.map((c) => c.student_id)).toEqual([USERS.maria]);
  });

  it('Verified Talent lists only opted-in students and only for verified companies', async () => {
    const talent = await rpc<Json>(db, USERS.laura, 'sp_talent');
    const names = talent.items.map((t: Json) => t.full_name);
    expect(names).not.toContain('Jorge Lozano'); // opted out
    expect(names).toContain('María Torres');
    const pending = await rpc<Json>(db, USERS.ruben, 'sp_talent');
    expect(pending.allowed).toBe(false);
    const asStudent = await rpc<Json>(db, USERS.maria, 'sp_talent');
    expect(asStudent.items).toEqual([]);
  });

  it('admin can read across organizations; other roles get nothing from admin RPCs', async () => {
    const overview = await rpc<Json>(db, USERS.admin, 'sp_admin_overview');
    expect(overview.pending_organizations.map((o: Json) => o.name)).toContain('Agroindustrias del Centro (DEMO)');
    expect(await rpc(db, USERS.laura, 'sp_admin_overview')).toBeNull();
    expect(await rpc(db, USERS.laura, 'sp_admin_list', { entity: 'users' })).toBeNull();
    const audit = await rpc<Json>(db, USERS.admin, 'sp_admin_list', { entity: 'audit' });
    expect(audit.total).toBeGreaterThan(10);
  });
});

describe('integrity guards', () => {
  it('credential snapshots and lineage are immutable even for the database owner', async () => {
    await expectError(db.query("update public.credentials set snapshot = '{}'::jsonb where code = 'SKP-2026-4A7C-91D2'"), /credential_immutable/);
    await expectError(db.query("delete from public.credentials where code = 'SKP-2026-4A7C-91D2'"), /credential_immutable/);
  });

  it('decided VATH entries and audit records cannot be rewritten', async () => {
    await expectError(db.query("update public.vath_entries set verified_hours = 8 where id = '61000000-0000-4000-8000-000000000002'"), /vath_immutable/);
    await expectError(db.query('update public.audit_logs set action = action'), /append_only/);
    await expectError(db.query('delete from public.validation_decisions'), /append_only/);
  });

  it('organization verification is controlled by AINDEV admin', async () => {
    await expectError(rpc(db, USERS.ruben, 'sp_admin_set_org_status', { organization_id: ORGS.agroPending, status: 'verified' }), /admin_only/);
    const result = await rpc<Json>(db, USERS.admin, 'sp_admin_set_org_status', { organization_id: ORGS.agroPending, status: 'verified' });
    expect(result.status).toBe('verified');
  });
});

describe('security review regressions (docs/SECURITY.md §6)', () => {
  const signUp = (id: string, email: string, accountType: string, fullName: string) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);
  const memberRole = async (org: string, user: string) =>
    (await db.query<Row>('select member_role from public.organization_members where organization_id = $1 and user_id = $2', [org, user])).rows[0]?.member_role ?? null;
  const feed = async (actor: string, challenge: string) =>
    (await sql<{ r: Json[] }>(db, actor, 'select public.sp_activity_feed($1::uuid) as r', [challenge]))[0].r;

  it('H-1 · invitations never change existing members, reveal accounts or override the chosen account type', async () => {
    const manager = '10000000-0000-4000-8000-000000000097';
    await rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'gerente.h1@test.invalid', member_role: 'manager' });
    await signUp(manager, 'gerente.h1@test.invalid', 'company', 'Gerente H1');
    const [invitation] = await rpc<Json[]>(db, manager, 'sp_my_invitations');
    await rpc(db, manager, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true });
    expect(await memberRole(ORGS.nova, manager)).toBe('manager');

    // (a) a manager can neither demote the owner through an invitation nor remove them.
    await expectError(rpc(db, manager, 'sp_invite_member', { organization_id: ORGS.nova, email: 'laura.rios@demo.skillpass.invalid', member_role: 'supervisor' }), /already_member/);
    expect(await memberRole(ORGS.nova, USERS.laura)).toBe('owner');
    await expectError(rpc(db, manager, 'sp_remove_member', { organization_id: ORGS.nova, user_id: USERS.laura }), /forbidden/);

    // (b) the same answer for a student, a member of another company and an unknown address; nobody is added.
    for (const email of ['maria.torres@demo.skillpass.invalid', 'hector.aguilar@demo.skillpass.invalid', 'nadie.h1@test.invalid']) {
      expect(await rpc<Json>(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email, member_role: 'supervisor' })).toEqual({ status: 'invited' });
    }
    expect(await memberRole(ORGS.nova, USERS.maria)).toBeNull();
    expect(await memberRole(ORGS.nova, USERS.hector)).toBeNull();

    // (c) signing in does not move an established member of another company.
    expect(await rpc<Json>(db, USERS.hector, 'sp_accept_invitations')).toEqual({ accepted: 0 });
    expect(await memberRole(ORGS.nova, USERS.hector)).toBeNull();
    expect(await memberRole(ORGS.bajio, USERS.hector)).toBe('supervisor');

    // (d) a student sign-up stays a student even if someone invited that address beforehand.
    const student = '10000000-0000-4000-8000-000000000096';
    await rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'futura.estudiante@test.invalid', member_role: 'supervisor' });
    await signUp(student, 'futura.estudiante@test.invalid', 'student', 'Futura Estudiante');
    const [profile] = (await db.query<Row>('select role from public.profiles where id = $1', [student])).rows;
    expect(profile.role).toBe('student');
    expect(await memberRole(ORGS.nova, student)).toBeNull();
  });

  it('H-1 · removing a manager revokes the invitations they created', async () => {
    const manager = '10000000-0000-4000-8000-000000000097';
    await rpc(db, manager, 'sp_invite_member', { organization_id: ORGS.nova, email: 'alias.h1@test.invalid', member_role: 'manager' });
    await rpc(db, USERS.laura, 'sp_remove_member', { organization_id: ORGS.nova, user_id: manager });
    const [inv] = (await db.query<Row>("select status from public.invitations where email = 'alias.h1@test.invalid'")).rows;
    expect(inv.status).toBe('revoked');
  });

  it('H-1 · only verified organizations invite, and only their invitations attach accounts', async () => {
    const eve = '10000000-0000-4000-8000-000000000094';
    await signUp(eve, 'eve.h1@test.invalid', 'company', 'Eve');
    await rpc(db, eve, 'sp_complete_onboarding', { full_name: 'Eve', organization_name: 'Empresa sin verificar H1', website: 'https://empresa-h1.example' });
    const [{ organization_id: eveOrg }] = (await db.query<Row>('select organization_id from public.organization_members where user_id = $1', [eve])).rows;
    await expectError(rpc(db, eve, 'sp_invite_member', { organization_id: eveOrg, email: 'fundadora.h1@test.invalid', member_role: 'supervisor' }), /organization_not_verified/);

    // Defence in depth: a pending invitation of an organization that is not verified attaches nobody.
    await db.query("insert into public.invitations(organization_id, email, member_role, invited_by) values ($1, 'fundadora.h1@test.invalid', 'supervisor', $2)", [eveOrg, eve]);
    const founder = '10000000-0000-4000-8000-000000000093';
    await signUp(founder, 'fundadora.h1@test.invalid', 'company', 'Fundadora');
    const [profile] = (await db.query<Row>('select role from public.profiles where id = $1', [founder])).rows;
    expect(profile.role).toBe('company');
    expect(await rpc<Json[]>(db, founder, 'sp_my_invitations')).toEqual([]);
    expect(await memberRole(eveOrg as string, founder)).toBeNull();

    await rpc(db, USERS.admin, 'sp_admin_set_org_status', { organization_id: eveOrg, status: 'verified' });
    const [invitation] = await rpc<Json[]>(db, founder, 'sp_my_invitations');
    expect(invitation.organization_id).toBe(eveOrg);
    await rpc(db, founder, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true });
    expect(await memberRole(eveOrg as string, founder)).toBe('supervisor');
  });

  it('H-1 · a company account without an organization joins only by accepting its invitation', async () => {
    const person = '10000000-0000-4000-8000-000000000095';
    await signUp(person, 'sin.org.h1@test.invalid', 'company', 'Sin Organización');
    await rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'sin.org.h1@test.invalid', member_role: 'supervisor' });
    expect(await rpc<Json>(db, person, 'sp_accept_invitations')).toEqual({ accepted: 0 });
    expect(await memberRole(ORGS.nova, person)).toBeNull();
    const [invitation] = await rpc<Json[]>(db, person, 'sp_my_invitations');
    await rpc(db, person, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true });
    expect(await memberRole(ORGS.nova, person)).toBe('supervisor');
  });

  it('H-2 · Skills Match only scores applicants of the reviewer\'s challenge, the student themselves, or for admin', async () => {
    const draft = await rpc<Json>(db, USERS.ruben, 'sp_save_challenge', challengeInput({ organization_id: ORGS.agroPending, supervisor_id: null, title: 'Reto borrador para sondear perfiles' }));
    const score = async (actor: string, student: string, challenge: string) =>
      (await sql<{ r: Json | null }>(db, actor, 'select public.sp_match_score($1::uuid, $2::uuid) as r', [student, challenge]))[0].r;
    expect(await score(USERS.ruben, USERS.maria, draft.id)).toBeNull();
    expect(await score(USERS.ruben, USERS.jorge, draft.id)).toBeNull();
    expect(await score(USERS.laura, USERS.maria, CHALLENGE(1))).toMatchObject({ score: expect.any(Number) });
    expect(await score(USERS.laura, USERS.jorge, CHALLENGE(1))).toBeNull();
    expect(await score(USERS.maria, USERS.maria, CHALLENGE(1))).toMatchObject({ score: expect.any(Number) });
    expect(await score(USERS.maria, USERS.maria, draft.id)).toBeNull();
    expect(await score(USERS.admin, USERS.jorge, draft.id)).toMatchObject({ score: expect.any(Number) });

    // Withdrawing the application ends the reviewer's access to the score.
    const andresApplication = '50000000-0000-4000-8000-000000000005';
    expect(await score(USERS.laura, USERS.andres, CHALLENGE(3))).toMatchObject({ score: expect.any(Number) });
    await rpc(db, USERS.andres, 'sp_withdraw_application', { application_id: andresApplication });
    expect(await score(USERS.laura, USERS.andres, CHALLENGE(3))).toBeNull();
  });

  it('H-3 · confidential credentials hide the validator as well as the company and the challenge', async () => {
    const created = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto confidencial de calidad', publication_policy: 'confidential', confidentiality: 'confidential' }));
    await rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: created.id, status: 'recruiting' });
    const application = await rpc<Json>(db, USERS.andres, 'sp_apply', { challenge_id: created.id, motivation: 'Quiero aportar al reto confidencial de calidad.' });
    await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application.id, decision: 'accept' });
    const [{ id: deliverableId }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [created.id])).rows;
    const task = await rpc<Json>(db, USERS.andres, 'sp_save_task', { challenge_id: created.id, title: 'Levantar requerimientos', deliverable_id: deliverableId });
    const evidence = await rpc<Json>(db, USERS.andres, 'sp_add_evidence', { challenge_id: created.id, title: 'Minuta de levantamiento', kind: 'link', url: 'https://example.com/minuta',
      task_id: task.id, deliverable_id: deliverableId });
    const vath = await rpc<Json>(db, USERS.andres, 'sp_save_vath', { challenge_id: created.id, activity_date: '2026-03-25', activity: 'Levantamiento', description: 'Levantamiento de requerimientos con el equipo de calidad.', hours: 3, evidence_ids: [evidence.id] });
    const request = await rpc<Json>(db, USERS.andres, 'sp_submit_for_validation', { challenge_id: created.id });
    const done = await rpc<Json>(db, USERS.carlos, 'sp_complete_validation', {
      request_id: request.request_id, vath: [{ id: vath.id, decision: 'verify' }], evidence: [{ id: evidence.id, decision: 'approve' }],
      competencies: [{ competency_id: COMP(5), level: 4 }, { competency_id: COMP(20), level: 3 }], issue_credential: true,
    });
    const pub = await rpc<Json>(db, null, 'sp_public_credential', { code: done.credential_code });
    expect(pub.credential.confidential).toBe(true);
    expect(pub.credential).toMatchObject({ challenge_title: null, organization_name: null, supervisor_name: null, supervisor_title: null,
      start_date: null, end_date: null, modality: null });
    expect(JSON.stringify(pub)).not.toMatch(/Nova|Carlos|Mejora Continua|Reto confidencial/);

    // The public summary does not count the validator of a confidential credential.
    const [{ slug }] = (await db.query<Row>('select slug from public.profiles where id = $1', [USERS.andres])).rows;
    await rpc(db, USERS.andres, 'sp_update_privacy', { skillpass_public: true });
    const publicPass = await rpc<Json>(db, null, 'sp_public_skillpass', { slug });
    const confidential = publicPass.credentials.filter((c: Json) => c.confidential).length;
    expect(confidential).toBe(1);
    const [{ n }] = (await db.query<Row>(`select count(distinct issued_by)::int as n from public.credentials
      where student_id = $1 and status = 'active' and verification_enabled and snapshot->>'publication_policy' <> 'confidential'`, [USERS.andres])).rows;
    expect(publicPass.summary.validators).toBe(n);
  });

  it('H-6 · verified companies read talent-pool credentials only through masked output', async () => {
    const [{ code: confidentialCode, challenge_id: confidentialChallenge, request_id: confidentialRequest }] = (await db.query<Row>(
      "select code, challenge_id, request_id from public.credentials where student_id = $1 and snapshot->>'publication_policy' = 'confidential'", [USERS.andres])).rows;

    // Andrés holds the confidential Nova credential issued in H-3. Outside the talent pool, the supervisor
    // who issued it still reads it on the validation pages and the dashboard; another company only sees the
    // credential it issued itself (Bajío's SKP-2026-E05B-3D68).
    await rpc(db, USERS.andres, 'sp_update_privacy', { open_to_opportunities: false });
    expect((await rpc<Json>(db, USERS.carlos, 'sp_validation', { id: confidentialRequest })).request.credential_code).toBe(confidentialCode);
    expect((await rpc<Json>(db, USERS.carlos, 'sp_validation_queue')).completed.find((r: Json) => r.id === confidentialRequest).credential_code).toBe(confidentialCode);
    expect((await rpc<Json>(db, USERS.carlos, 'sp_company_dashboard')).observed_talent.map((t: Json) => t.code)).toContain(confidentialCode);
    const outsidePool = (await sql<{ j: Json }>(db, USERS.mariana, 'select public.sp_visible_credentials_json($1) as j', [USERS.andres]))[0].j;
    expect(outsidePool.map((c: Json) => c.code)).toEqual(['SKP-2026-E05B-3D68']);

    // Andrés opts into the talent pool.
    await rpc(db, USERS.andres, 'sp_update_privacy', { open_to_opportunities: true });
    const [{ n: active }] = (await db.query<Row>("select count(*)::int as n from public.credentials where student_id = $1 and status = 'active'", [USERS.andres])).rows;

    // Mariana (verified Bajío) can no longer read the raw confidential row (snapshot names Nova and its supervisor).
    const raw = await sql<Row>(db, USERS.mariana,
      "select snapshot from public.credentials where student_id = $1 and snapshot->>'publication_policy' = 'confidential'", [USERS.andres]);
    expect(raw).toEqual([]);

    // She still gets the masked credentials and the talent aggregates.
    const profile = await rpc<Json>(db, USERS.mariana, 'sp_talent_profile', { student_id: USERS.andres });
    expect(profile.credentials).toHaveLength(active as number);
    expect(profile.credentials.find((c: Json) => c.confidential)).toMatchObject({ organization_name: null, challenge_title: null, supervisor_name: null });
    expect(JSON.stringify(profile.credentials)).not.toMatch(/Nova|Carlos|Reto confidencial/);

    // A credential the student hid from public verification is left out, not returned as a null entry
    // (the talent profile page cannot render null).
    const [{ id: confidentialId }] = (await db.query<Row>('select id from public.credentials where code = $1', [confidentialCode])).rows;
    await rpc(db, USERS.andres, 'sp_set_credential_verification', { credential_id: confidentialId, enabled: false });
    const hidden = (await rpc<Json>(db, USERS.mariana, 'sp_talent_profile', { student_id: USERS.andres })).credentials;
    expect(hidden).toHaveLength((active as number) - 1);
    expect(hidden).not.toContain(null);
    await rpc(db, USERS.andres, 'sp_set_credential_verification', { credential_id: confidentialId, enabled: true });
    const listed = (await rpc<Json>(db, USERS.mariana, 'sp_talent')).items.find((t: Json) => t.id === USERS.andres);
    expect(listed.credentials).toBe(active);
    const unverified = '10000000-0000-4000-8000-000000000092';
    await signUp(unverified, 'sin.verificar.h6@test.invalid', 'company', 'Sin Verificar');
    await rpc(db, unverified, 'sp_complete_onboarding', { full_name: 'Sin Verificar', organization_name: 'Empresa sin verificar H6', website: 'https://empresa-h6.example' });
    expect(await rpc<Json>(db, unverified, 'sp_talent')).toEqual({ items: [], allowed: false });

    // sp_talent names a university only once it is verified; the admin also sees pending ones.
    await db.query("update public.organizations set verification_status = 'pending' where id = $1", [ORGS.tecDemo]);
    const university = async (actor: string) => {
      const item = (await rpc<Json>(db, actor, 'sp_talent')).items.find((t: Json) => t.id === USERS.camila);
      expect(item).toBeDefined();
      return item.university;
    };
    expect(await university(USERS.mariana)).toBeNull();
    expect(await university(USERS.admin)).toBe('Instituto Tecnológico Demo');
    await db.query("update public.organizations set verification_status = 'verified' where id = $1", [ORGS.tecDemo]);

    // The challenge filter no longer reveals who completed another company's confidential challenge.
    expect((await rpc<Json>(db, USERS.mariana, 'sp_talent', { challenge_id: confidentialChallenge })).items).toEqual([]);
    for (const reviewer of [USERS.laura, USERS.carlos]) {
      expect((await rpc<Json>(db, reviewer, 'sp_talent', { challenge_id: confidentialChallenge })).items.map((t: Json) => t.id)).toContain(USERS.andres);
    }

    // The holder and the challenge's reviewers (owner, managers, supervisor) keep reading the raw rows.
    for (const reviewer of [USERS.laura, USERS.carlos]) {
      expect(await sql<Row>(db, reviewer, 'select id from public.credentials where challenge_id = $1', [confidentialChallenge])).toHaveLength(1);
    }
    expect(await sql<Row>(db, USERS.andres, "select id from public.credentials where snapshot->>'publication_policy' = 'confidential'")).toHaveLength(1);
  });

  it('H-4 · the activity feed shows teammates and reviewers only what RLS lets them read', async () => {
    await rpc(db, USERS.diego, 'sp_add_evidence', { challenge_id: CHALLENGE(1), title: 'Borrador privado de Diego', kind: 'link', url: 'https://example.com/borrador',
      task_id: TASK(1), deliverable_id: DELIVERABLE(1) });
    const titles = async (actor: string) => (await feed(actor, CHALLENGE(1))).map((x) => x.details?.title);
    expect(await titles(USERS.diego)).toContain('Borrador privado de Diego');
    expect(await titles(USERS.maria)).not.toContain('Borrador privado de Diego');
    expect(await titles(USERS.carlos)).not.toContain('Borrador privado de Diego');

    // A validation outcome is shown to the student it concerns and to reviewers, not to teammates.
    await db.query(`insert into public.audit_logs(actor_id, action, entity_type, entity_id, organization_id, challenge_id, subject_id, after)
      values ($1, 'validation_completed', 'validation_request', gen_random_uuid(), $2, $3, $4, '{"outcome":"rejected","title":"Validación de Diego"}')`,
    [USERS.carlos, ORGS.nova, CHALLENGE(1), USERS.diego]);
    expect(await titles(USERS.diego)).toContain('Validación de Diego');
    expect(await titles(USERS.carlos)).toContain('Validación de Diego');
    expect(await titles(USERS.maria)).not.toContain('Validación de Diego');
  });
});

describe('product feedback 15 oct 2026 (required fields)', () => {
  const signUp = (id: string, email: string, accountType: string, fullName: string) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);
  const challengeStatus = async (id: string) => (await db.query<Row>('select status from public.challenges where id = $1', [id])).rows[0].status;
  const missingInDb = async (id: string) =>
    (await db.query<{ m: string[] }>('select public.sp_challenge_publish_missing(c) as m from public.challenges c where c.id = $1', [id])).rows[0].m;
  const setStatus = (id: string, status: string) => rpc<Json>(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: id, status });

  // Each override leaves out exactly one publish item; the database must name that item in DETAIL.
  const INCOMPLETE: [string, Json][] = [
    ['summary', { summary: '' }],
    ['summary', { summary: '   ' }],
    ['summary', { summary: '\n\t\r\n' }], // sp_text keeps tabs and line breaks; they still count as empty
    ['summary', { summary: '\u00a0\u0085\u200b\u3000' }], // so do Unicode blanks, whatever the database locale
    ['description', { description: '' }],
    ['industry', { industry: '' }],
    ['location', { modality: 'hybrid', location: '' }],
    ['location', { modality: 'onsite', location: ' ' }],
    ['conditions', { conditions: '' }],
    ['conditions', { conditions: '\t' }],
    ['competencies', { competencies: [] }],
    ['deliverables', { deliverables: [] }],
    ['supervisor_id', { supervisor_id: null }],
    ['start_date', { start_date: null }],
    ['start_date', { end_date: null }],
  ];
  const BLANK: Json = { summary: '', description: '', industry: '', location: '', conditions: '', competencies: [], deliverables: [],
    supervisor_id: null, start_date: null, end_date: null };

  describe('evidence names its task, and its deliverable when the challenge has deliverables', () => {
    const student = USERS.sofia;
    let withDeliverables = '';
    let withoutDeliverables = '';
    let deliverable = '';
    let task = '';
    let looseTask = '';
    const link = (challenge: string, refs: Json = {}) => ({ challenge_id: challenge, title: 'Enlace al prototipo', kind: 'link', url: 'https://example.com/prototipo', ...refs });
    const file = (challenge: string, refs: Json = {}) => ({ challenge_id: challenge, title: 'Informe de avance', kind: 'pdf',
      storage_path: `${student}/${challenge}/fb15-informe.pdf`, file_name: 'informe.pdf', mime_type: 'application/pdf', size_bytes: 4096, ...refs });
    const stored = async () => sql<Row>(db, student, 'select challenge_id, title, task_id, deliverable_id from public.evidence where challenge_id in ($1, $2) order by title, deliverable_id nulls last',
      [withDeliverables, withoutDeliverables]);
    const assigned = async (title: string) => {
      const { id } = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title }));
      await setStatus(id, 'recruiting');
      const application = await rpc<Json>(db, student, 'sp_apply', { challenge_id: id, motivation: 'Quiero aportar evidencia trazable a este reto.' });
      await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application.id, decision: 'accept' });
      return id as string;
    };

    beforeAll(async () => {
      withDeliverables = await assigned('Reto con entregables (retroalimentación)');
      withoutDeliverables = await assigned('Reto sin entregables (retroalimentación)');
      // Publishing now needs a deliverable, so a challenge without any only exists from before this rule: emulate it.
      await db.query('delete from public.challenge_deliverables where challenge_id = $1', [withoutDeliverables]);
      [{ id: deliverable }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [withDeliverables])).rows;
      task = (await rpc<Json>(db, student, 'sp_save_task', { challenge_id: withDeliverables, title: 'Preparar el prototipo', deliverable_id: deliverable })).id;
      looseTask = (await rpc<Json>(db, student, 'sp_save_task', { challenge_id: withoutDeliverables, title: 'Documentar hallazgos' })).id;
    });

    it('sp_add_evidence requires the task for links and files, with or without deliverables', async () => {
      for (const shape of [link, file]) {
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withDeliverables, { deliverable_id: deliverable })), 'field_required', 'task_id');
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withDeliverables, { task_id: '', deliverable_id: deliverable })), 'field_required', 'task_id');
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withoutDeliverables)), 'field_required', 'task_id');
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withoutDeliverables, { task_id: null })), 'field_required', 'task_id');
        // A task of another challenge is still rejected.
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withoutDeliverables, { task_id: task })), 'invalid_field', 'task_id');
      }
      expect(await stored()).toEqual([]);
    });

    it('sp_add_evidence requires the deliverable only when the challenge has deliverables', async () => {
      for (const shape of [link, file]) {
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withDeliverables, { task_id: task })), 'field_required', 'deliverable_id');
        await expectSpError(rpc(db, student, 'sp_add_evidence', shape(withDeliverables, { task_id: task, deliverable_id: '' })), 'field_required', 'deliverable_id');
      }
      expect(await stored()).toEqual([]);

      for (const shape of [link, file]) {
        await rpc(db, student, 'sp_add_evidence', shape(withDeliverables, { task_id: task, deliverable_id: deliverable }));
        await rpc(db, student, 'sp_add_evidence', shape(withoutDeliverables, { task_id: looseTask }));
      }
      expect(await stored()).toEqual([
        { challenge_id: withDeliverables, title: 'Enlace al prototipo', task_id: task, deliverable_id: deliverable },
        { challenge_id: withoutDeliverables, title: 'Enlace al prototipo', task_id: looseTask, deliverable_id: null },
        { challenge_id: withDeliverables, title: 'Informe de avance', task_id: task, deliverable_id: deliverable },
        { challenge_id: withoutDeliverables, title: 'Informe de avance', task_id: looseTask, deliverable_id: null },
      ]);
    });

    it('sp_update_evidence keeps the same requirements', async () => {
      const draft = { title: 'Bitácora de pruebas', kind: 'link', url: 'https://example.com/bitacora' };
      const { id: evidence } = await rpc<Json>(db, student, 'sp_add_evidence', { challenge_id: withDeliverables, ...draft, task_id: task, deliverable_id: deliverable });
      const { id: looseEvidence } = await rpc<Json>(db, student, 'sp_add_evidence', { challenge_id: withoutDeliverables, ...draft, task_id: looseTask });
      const edit = (id: string, refs: Json = {}) => ({ id, title: 'Bitácora de pruebas (v2)', description: 'Con la retroalimentación del supervisor.', ...refs });
      await expectSpError(rpc(db, student, 'sp_update_evidence', edit(evidence, { deliverable_id: deliverable })), 'field_required', 'task_id');
      await expectSpError(rpc(db, student, 'sp_update_evidence', edit(evidence, { task_id: '', deliverable_id: deliverable })), 'field_required', 'task_id');
      await expectSpError(rpc(db, student, 'sp_update_evidence', edit(evidence, { task_id: task })), 'field_required', 'deliverable_id');
      await expectSpError(rpc(db, student, 'sp_update_evidence', edit(looseEvidence)), 'field_required', 'task_id');
      const ids = [evidence, looseEvidence];
      const read = () => sql<Row>(db, student, 'select title, task_id, deliverable_id from public.evidence where id in ($1, $2) order by deliverable_id nulls last', ids);
      expect(await read()).toEqual([
        { title: 'Bitácora de pruebas', task_id: task, deliverable_id: deliverable },
        { title: 'Bitácora de pruebas', task_id: looseTask, deliverable_id: null },
      ]);

      await rpc(db, student, 'sp_update_evidence', edit(evidence, { task_id: task, deliverable_id: deliverable }));
      await rpc(db, student, 'sp_update_evidence', edit(looseEvidence, { task_id: looseTask }));
      expect(await read()).toEqual([
        { title: 'Bitácora de pruebas (v2)', task_id: task, deliverable_id: deliverable },
        { title: 'Bitácora de pruebas (v2)', task_id: looseTask, deliverable_id: null },
      ]);
    });
  });

  it('company onboarding requires an https website; university onboarding does not', async () => {
    const company = '10000000-0000-4000-8000-000000000091';
    await signUp(company, 'empresa.web@test.invalid', 'company', 'Empresa Web');
    const base = { full_name: 'Empresa Web', organization_name: 'Empresa con sitio web' };
    await expectSpError(rpc(db, company, 'sp_complete_onboarding', base), 'field_required', 'website');
    await expectSpError(rpc(db, company, 'sp_complete_onboarding', { ...base, website: '  ' }), 'field_required', 'website');
    await expectSpError(rpc(db, company, 'sp_complete_onboarding', { ...base, website: 'http://empresa-web.example' }), 'invalid_field', 'website');
    await expectSpError(rpc(db, company, 'sp_complete_onboarding', { ...base, website: 'empresa-web.example' }), 'invalid_field', 'website');
    // Nothing was created by the rejected attempts.
    expect((await db.query<Row>('select organization_id from public.organization_members where user_id = $1', [company])).rows).toEqual([]);
    expect((await db.query<Row>('select onboarding_completed from public.profiles where id = $1', [company])).rows).toEqual([{ onboarding_completed: false }]);

    const done = await rpc<Json>(db, company, 'sp_complete_onboarding', { ...base, website: 'https://empresa-web.example' });
    expect((await db.query<Row>('select kind, website from public.organizations where id = $1', [done.organization_id])).rows)
      .toEqual([{ kind: 'company', website: 'https://empresa-web.example' }]);

    const university = '10000000-0000-4000-8000-000000000090';
    await signUp(university, 'universidad.web@test.invalid', 'university', 'Universidad Web');
    await expectSpError(rpc(db, university, 'sp_complete_onboarding', { full_name: 'Universidad Web', organization_name: 'Universidad sin sitio web', website: 'http://universidad.example' }),
      'invalid_field', 'website');
    const uni = await rpc<Json>(db, university, 'sp_complete_onboarding', { full_name: 'Universidad Web', organization_name: 'Universidad sin sitio web' });
    expect((await db.query<Row>('select kind, website from public.organizations where id = $1', [uni.organization_id])).rows)
      .toEqual([{ kind: 'university', website: '' }]);
  });

  it('sp_update_organization keeps a company website; a university may leave it empty', async () => {
    const current = async (id: string): Promise<Json> => ({ organization_id: id, ...(await db.query<Json>(
      'select name, industry, size, location, website, description, needs, campus, programs from public.organizations where id = $1', [id])).rows[0] });
    const saved = async (id: string) => (await db.query<Row>('select website, verification_status from public.organizations where id = $1', [id])).rows[0];

    const nova = await current(ORGS.nova);
    expect(nova.website).toMatch(/^https:\/\//); // the seeded demo companies have a website
    await expectSpError(rpc(db, USERS.laura, 'sp_update_organization', { ...nova, website: '' }), 'field_required', 'website');
    await expectSpError(rpc(db, USERS.laura, 'sp_update_organization', { ...nova, website: 'http://nova.example' }), 'invalid_field', 'website');
    expect(await saved(ORGS.nova)).toEqual({ website: nova.website, verification_status: 'verified' });
    await rpc(db, USERS.laura, 'sp_update_organization', { ...nova, website: 'https://www.nova-manufacturing.example' });
    expect(await saved(ORGS.nova)).toEqual({ website: 'https://www.nova-manufacturing.example', verification_status: 'verified' });

    const university = await current(ORGS.demoUniversity);
    await rpc(db, USERS.elena, 'sp_update_organization', { ...university, website: '' });
    expect(await saved(ORGS.demoUniversity)).toEqual({ website: '', verification_status: 'verified' });
    await expectSpError(rpc(db, USERS.elena, 'sp_update_organization', { ...university, website: 'http://demo-university.example' }), 'invalid_field', 'website');
  });

  it('a draft goes to published or recruiting only when complete, naming the missing item', async () => {
    for (const [field, overrides] of INCOMPLETE) {
      const draft = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: `Borrador sin ${field}`, ...overrides }));
      for (const status of ['recruiting', 'published']) {
        await expectSpError(setStatus(draft.id, status), 'challenge_incomplete', field);
      }
      expect(await challengeStatus(draft.id)).toBe('draft');
      expect(await missingInDb(draft.id), JSON.stringify(overrides)).toEqual([field]);
    }

    // A remote challenge needs no location.
    for (const location of ['', 'Remoto']) {
      const remote = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto remoto', modality: 'remote', location }));
      expect((await setStatus(remote.id, 'recruiting')).status).toBe('recruiting');
      expect(await missingInDb(remote.id)).toEqual([]);
    }
    const complete = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto completo' }));
    expect((await setStatus(complete.id, 'published')).status).toBe('published');
    // Archiving a draft does not need a complete challenge.
    const archived = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Borrador archivado', ...BLANK }));
    expect((await setStatus(archived.id, 'archived')).status).toBe('archived');
  });

  it('drafts save incomplete, and publishing reports the missing items in a fixed order', async () => {
    const full = challengeInput();
    const steps: [string, Json][] = [
      ['summary', { summary: full.summary }], ['description', { description: full.description }], ['industry', { industry: full.industry }],
      ['location', { location: full.location }], ['conditions', { conditions: full.conditions }], ['competencies', { competencies: full.competencies }],
      ['deliverables', { deliverables: full.deliverables }], ['supervisor_id', { supervisor_id: full.supervisor_id }],
      ['start_date', { start_date: full.start_date, end_date: full.end_date }],
    ];
    let fields: Json = { title: 'Borrador por partes', ...BLANK };
    const { id } = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput(fields));
    for (const [index, [field, fill]] of steps.entries()) {
      await expectSpError(setStatus(id, 'recruiting'), 'challenge_incomplete', field);
      expect(await missingInDb(id)).toEqual(steps.slice(index).map(([f]) => f));
      fields = { ...fields, ...fill };
      await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, ...fields }));
      expect(await challengeStatus(id)).toBe('draft');
    }
    expect(await missingInDb(id)).toEqual([]);
    expect((await setStatus(id, 'recruiting')).status).toBe('recruiting');
  });

  it('a challenge that left draft cannot be edited into an incomplete state', async () => {
    const { id } = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto publicado' }));
    await setStatus(id, 'recruiting');
    for (const [field, overrides] of INCOMPLETE) {
      await expectSpError(rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, title: 'Reto publicado (editado)', ...overrides })), 'challenge_incomplete', field);
    }
    // The rejected edits changed nothing.
    const before = await rpc<Json>(db, USERS.laura, 'sp_challenge', { id });
    expect([before.challenge.title, before.challenge.status, before.competencies.length, before.deliverables.length]).toEqual(['Reto publicado', 'recruiting', 2, 1]);
    expect(await missingInDb(id)).toEqual([]);

    // Complete edits are saved; a remote challenge may drop its location.
    await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, title: 'Reto publicado (editado)', modality: 'remote', location: '' }));
    const after = await rpc<Json>(db, USERS.laura, 'sp_challenge', { id });
    expect([after.challenge.title, after.challenge.modality, after.challenge.location, after.challenge.status]).toEqual(['Reto publicado (editado)', 'remote', '', 'recruiting']);

    // The same holds in the later states.
    for (const status of ['published', 'active']) {
      await setStatus(id, status);
      await expectSpError(rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, title: `Reto ${status}`, modality: 'onsite', location: '' })), 'challenge_incomplete', 'location');
      await expectSpError(rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, title: `Reto ${status}`, conditions: '' })), 'challenge_incomplete', 'conditions');
      await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id, title: `Reto ${status}` }));
      expect(await challengeStatus(id)).toBe(status);
    }
  });

  it('a challenge published before these rules opens its call only once complete', async () => {
    const { id } = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto publicado antes de las reglas' }));
    await setStatus(id, 'published');
    // Simulate a row stored before migration 20261015000001 (the RPCs no longer allow it).
    await db.query("update public.challenges set conditions = '', industry = '' where id = $1", [id]);
    await expectSpError(setStatus(id, 'recruiting'), 'challenge_incomplete', 'industry');
    expect(await challengeStatus(id)).toBe('published');
    await db.query("update public.challenges set conditions = 'Condiciones', industry = 'manufacturing' where id = $1", [id]);
    expect((await setStatus(id, 'recruiting')).status).toBe('recruiting');
    // Closing an open call is never blocked, even for an incomplete legacy row.
    await db.query("update public.challenges set conditions = '' where id = $1", [id]);
    expect((await setStatus(id, 'published')).status).toBe('published');
    // Nor is starting it; but going back from active to an open call needs it complete again.
    expect((await setStatus(id, 'active')).status).toBe('active');
    await expectSpError(setStatus(id, 'recruiting'), 'challenge_incomplete', 'conditions');
    expect(await challengeStatus(id)).toBe('active');
    await db.query("update public.challenges set conditions = 'Condiciones' where id = $1", [id]);
    expect((await setStatus(id, 'recruiting')).status).toBe('recruiting');
  });

  it('sp_challenge_publish_missing is internal: API roles cannot execute it', async () => {
    const [grants] = (await db.query<Row>(`select has_function_privilege('public', $1, 'execute') as public,
      has_function_privilege('anon', $1, 'execute') as anon, has_function_privilege('authenticated', $1, 'execute') as authenticated`,
    ['public.sp_challenge_publish_missing(public.challenges)'])).rows;
    expect(grants).toEqual({ public: false, anon: false, authenticated: false });
    await expectError(sql(db, USERS.laura, 'select public.sp_challenge_publish_missing(c) from public.challenges c where c.id = $1', [CHALLENGE(1)]), /permission denied/);
    await expectError(sql(db, null, 'select public.sp_challenge_publish_missing(null::public.challenges)'), /permission denied/);
  });

  it('src/lib/challenge-readiness.ts reports the same items as the database', async () => {
    const crafted: Json[] = [
      {}, BLANK, { modality: 'remote', location: '' }, { modality: 'onsite', location: '  ' }, { summary: '', conditions: '', end_date: null },
      { supervisor_id: null, deliverables: [] }, { competencies: [], start_date: null, industry: '' }, { ...BLANK, modality: 'remote' },
      { description: '\t\n', location: '\r\n' }, { summary: '\u00a0', conditions: '\u0085' }, { industry: '\u200bx' },
    ];
    for (const overrides of crafted) {
      const { id } = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto espejo', ...overrides }));
      // The challenge page feeds the sp_challenge payload to missingForPublish.
      const detail = await rpc<Json>(db, USERS.laura, 'sp_challenge', { id });
      const fromTs = missingForPublish(detail.challenge, { competencies: detail.competencies.length, deliverables: detail.deliverables.length });
      expect(fromTs, JSON.stringify(overrides)).toEqual(await missingInDb(id));
    }

    // Every challenge stored so far (seed and earlier tests), incomplete seed draft included.
    const rows = (await db.query<{ c: Json; missing: string[]; competencies: number; deliverables: number }>(`select to_jsonb(c) as c,
      public.sp_challenge_publish_missing(c) as missing,
      (select count(*)::int from public.challenge_competencies cc where cc.challenge_id = c.id) as competencies,
      (select count(*)::int from public.challenge_deliverables cd where cd.challenge_id = c.id) as deliverables
      from public.challenges c`)).rows;
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.find((r) => r.c.id === CHALLENGE(7))?.missing).toEqual(['conditions', 'supervisor_id', 'start_date']);
    for (const r of rows) expect(missingForPublish(r.c, r), r.c.title).toEqual(r.missing);
  });
});

describe('verified university membership (pilot readiness)', () => {
  const STUDENT = (n: number) => `10000000-0000-4000-8000-0000000007${String(n).padStart(2, '0')}`;
  const signUp = (id: string, email: string, confirmed = true) =>
    db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4::jsonb)',
      [id, email, confirmed ? new Date().toISOString() : null, JSON.stringify({ full_name: `Estudiante ${id.slice(-2)}`, account_type: 'student' })]);
  const chooseUniversity = (id: string, university: string | null) =>
    rpc(db, id, 'sp_update_profile', { full_name: `Estudiante ${id.slice(-2)}`, university_id: university ?? '' });
  /** university_id + how it was verified, and the student's request (university, status). */
  const membership = async (id: string) => (await db.query<Row>(
    `select p.university_id, p.university_verified_via, r.university_id as request_id, r.status as request_status
     from public.profiles p left join public.university_requests r on r.student_id = p.id where p.id = $1`, [id])).rows[0];
  const linked = (university: string, via: string) => ({ university_id: university, university_verified_via: via, request_id: null, request_status: null });
  const requested = (university: string, status: string) => ({ university_id: null, university_verified_via: null, request_id: university, request_status: status });
  const NONE = { university_id: null, university_verified_via: null, request_id: null, request_status: null };
  const pendingIds = async (actor: string, payload: Json = {}) =>
    ((await rpc<Json>(db, actor, 'sp_university_requests', payload)).requests as Json[]).map((r) => r.student_id);
  const refusedIds = async (actor: string) => ((await rpc<Json>(db, actor, 'sp_university_requests')).refused as Json[]).map((r) => r.student_id);
  const decide = (actor: string, student: string, decision: string, organization: string = ORGS.demoUniversity) =>
    rpc<Json>(db, actor, 'sp_decide_university_request', { organization_id: organization, student_id: student, decision });
  const setDomains = (actor: string, domains: string[], organization: string = ORGS.demoUniversity) =>
    rpc<Json>(db, actor, 'sp_set_university_domains', { organization_id: organization, student_email_domains: domains });
  const dashboardStudents = async () => ((await rpc<Json>(db, USERS.elena, 'sp_university_dashboard')).stats.students as number);
  const staffSees = async (student: string) =>
    (await sql<{ v: boolean }>(db, USERS.elena, 'select public.sp_can_view_profile($1) as v', [student]))[0].v;
  const notifications = async (user: string, kind?: string) =>
    (await db.query<Row>('select kind, params from public.notifications where user_id = $1 order by created_at', [user])).rows.filter((n) => !kind || n.kind === kind);

  beforeAll(async () => {
    await signUp(STUDENT(1), 'ana@alumnos.demo-university.example');
    await signUp(STUDENT(2), 'beto@gmail.com');
    await signUp(STUDENT(3), 'caro@demo-university.example', false);
    await signUp(STUDENT(4), 'dani@alumnos.nuevo-dominio.example');
    await signUp(STUDENT(5), 'eva@Demo-University.example');
    await signUp(STUDENT(6), 'fer@hotmail.com.mx');
    await signUp(STUDENT(7), 'gabi@gmail.com');
  });

  it('keeps the seeded students linked and marks how', async () => {
    expect(await membership(USERS.maria)).toEqual(linked(ORGS.demoUniversity, 'seed'));
  });

  it('lets only the university managers or AINDEV set student e-mail domains', async () => {
    for (const actor of [USERS.maria, USERS.laura, USERS.luis, USERS.carlos]) await expectError(setDomains(actor, ['demo-university.example']), /forbidden/);
    for (const bad of [['not a domain'], ['localhost'], ['-x.example'], ['a@b.example'], Array.from({ length: 11 }, (_, i) => `d${i}.example`)]) {
      await expectSpError(setDomains(USERS.elena, bad), 'invalid_field', 'student_email_domains');
    }
    const saved = await setDomains(USERS.elena, [' @Demo-University.EXAMPLE ', 'demo-university.example']);
    expect(saved).toEqual({ id: ORGS.demoUniversity, student_email_domains: ['demo-university.example'], verified: 0 });
    await expectError(setDomains(USERS.elena, ['tec-demo.example'], ORGS.tecDemo), /forbidden/);
    expect((await setDomains(USERS.admin, ['tec-demo.example'], ORGS.tecDemo)).student_email_domains).toEqual(['tec-demo.example']);
  });

  it('refuses public mail providers, their parent domains and shared suffixes', async () => {
    for (const bad of ['gmail.com', 'hotmail.com', 'prodigy.net.mx', 'com.mx', 'net.mx', 'edu.mx', 'gob.mx', 'co.uk', 'ac.uk']) {
      await expectSpError(setDomains(USERS.luis, [bad], ORGS.tecDemo), 'domain_not_allowed', 'student_email_domains');
    }
    for (const bare of ['com', 'edu', 'mx']) await expectSpError(setDomains(USERS.luis, [bare], ORGS.tecDemo), 'invalid_field', 'student_email_domains');
    // A student on hotmail.com.mx is never linked through a suffix.
    await chooseUniversity(STUDENT(6), ORGS.tecDemo);
    expect(await membership(STUDENT(6))).toEqual(requested(ORGS.tecDemo, 'pending'));
  });

  it('keeps one university from claiming another one’s domains, unless AINDEV sets them', async () => {
    for (const taken of ['demo-university.example', 'alumnos.demo-university.example', 'example']) {
      const result = setDomains(USERS.luis, [taken], ORGS.tecDemo);
      if (taken === 'example') await expectSpError(result, 'invalid_field', 'student_email_domains');
      else await expectSpError(result, 'domain_in_use', 'student_email_domains');
    }
    expect((await setDomains(USERS.luis, ['tec-demo.example', 'alumnos.tec-demo.example'], ORGS.tecDemo)).student_email_domains)
      .toEqual(['tec-demo.example', 'alumnos.tec-demo.example']);
  });

  it('verifies at once a confirmed institutional e-mail, including subdomains and any letter case', async () => {
    const before = await dashboardStudents();
    await chooseUniversity(STUDENT(1), ORGS.demoUniversity);
    await chooseUniversity(STUDENT(5), ORGS.demoUniversity);
    for (const id of [STUDENT(1), STUDENT(5)]) expect(await membership(id)).toEqual(linked(ORGS.demoUniversity, 'email_domain'));
    expect(await dashboardStudents()).toBe(before + 2);
    expect(await staffSees(STUDENT(1))).toBe(true);
  });

  it('keeps any other choice as a pending request that does not count, show or open the student data', async () => {
    const before = await dashboardStudents();
    await chooseUniversity(STUDENT(2), ORGS.demoUniversity);
    await chooseUniversity(STUDENT(3), ORGS.demoUniversity); // matching domain, but the address is not confirmed
    for (const id of [STUDENT(2), STUDENT(3)]) {
      expect(await membership(id)).toEqual(requested(ORGS.demoUniversity, 'pending'));
      expect(await staffSees(id)).toBe(false);
    }
    expect(await dashboardStudents()).toBe(before);
    expect(await pendingIds(USERS.elena)).toEqual(expect.arrayContaining([STUDENT(2), STUDENT(3)]));
    expect(await pendingIds(USERS.luis)).not.toContain(STUDENT(2));
    expect(await pendingIds(USERS.maria)).toEqual([]);
    const mine = await rpc<Json>(db, STUDENT(2), 'sp_my_university');
    expect(mine).toMatchObject({ university: null, request: { university_id: ORGS.demoUniversity, name: 'Demo University', status: 'pending' } });
    expect(await notifications(USERS.elena, 'university_request')).toHaveLength(2);
    // Saving the profile again with the same choice keeps the request and does not notify again.
    await chooseUniversity(STUDENT(2), ORGS.demoUniversity);
    expect((await membership(STUDENT(2))).request_status).toBe('pending');
    expect(await notifications(USERS.elena, 'university_request')).toHaveLength(2);
  });

  it('keeps the request private: only the student reads it, never a company that sees the profile', async () => {
    expect(await sql(db, STUDENT(2), 'select university_id, status from public.university_requests'))
      .toEqual([{ university_id: ORGS.demoUniversity, status: 'pending' }]);
    for (const actor of [USERS.laura, USERS.elena, USERS.maria]) {
      expect(await sql(db, actor, 'select * from public.university_requests where student_id = $1', [STUDENT(2)])).toEqual([]);
    }
    await expectError(sql(db, USERS.admin, 'select * from public.university_refusals'), /permission denied/);
    await expectError(sql(db, null, 'select * from public.university_requests'), /permission denied/);
  });

  it('notifies staff at most once a day per student, however often the choice changes', async () => {
    const before = (await notifications(USERS.elena, 'university_request')).length;
    for (let i = 0; i < 5; i++) {
      await chooseUniversity(STUDENT(7), ORGS.demoUniversity);
      await chooseUniversity(STUDENT(7), ORGS.tecDemo);
    }
    expect((await notifications(USERS.elena, 'university_request')).length).toBe(before + 1);
    await chooseUniversity(STUDENT(7), null);
  });

  it('lets only that university staff or AINDEV decide, and only on open requests', async () => {
    for (const actor of [USERS.luis, USERS.laura, USERS.carlos, STUDENT(2), STUDENT(1)]) await expectError(decide(actor, STUDENT(2), 'approve'), /forbidden/);
    await expectError(decide(USERS.elena, STUDENT(1), 'approve'), /membership_request_closed/); // already verified
    await expectError(decide(USERS.elena, STUDENT(1), 'reject'), /membership_request_closed/);
    await expectError(decide(USERS.elena, STUDENT(2), 'remove'), /membership_request_closed/); // not a member yet
    await expectSpError(decide(USERS.elena, STUDENT(2), 'maybe'), 'invalid_field', 'decision');
    await expectError(decide(USERS.elena, USERS.laura, 'approve'), /not_found/);
  });

  it('links the student once the university approves, and tells them', async () => {
    const before = await dashboardStudents();
    expect(await decide(USERS.elena, STUDENT(2), 'approve')).toEqual({ student_id: STUDENT(2), decision: 'approve' });
    expect(await membership(STUDENT(2))).toEqual(linked(ORGS.demoUniversity, 'university'));
    expect(await dashboardStudents()).toBe(before + 1);
    expect(await staffSees(STUDENT(2))).toBe(true);
    expect(await pendingIds(USERS.elena)).not.toContain(STUDENT(2));
    expect((await notifications(STUDENT(2))).map((n) => n.kind)).toContain('university_membership_approved');
    const audit = (await db.query<Row>("select action from public.audit_logs where subject_id = $1 and action like 'university_membership_%' order by created_at", [STUDENT(2)])).rows;
    expect(audit.map((a) => a.action)).toEqual(['university_membership_requested', 'university_membership_approve']);
  });

  it('remembers a rejection: saving again, or leaving and choosing again, does not reopen it', async () => {
    await decide(USERS.elena, STUDENT(3), 'reject');
    expect(await membership(STUDENT(3))).toEqual(requested(ORGS.demoUniversity, 'rejected'));
    expect((await notifications(STUDENT(3))).map((n) => n.kind)).toContain('university_membership_rejected');
    expect(await pendingIds(USERS.elena)).not.toContain(STUDENT(3));
    expect(await refusedIds(USERS.elena)).toContain(STUDENT(3));
    const notified = (await notifications(USERS.elena, 'university_request')).length;
    await chooseUniversity(STUDENT(3), ORGS.demoUniversity);
    expect((await membership(STUDENT(3))).request_status).toBe('rejected');
    await chooseUniversity(STUDENT(3), null);
    expect(await membership(STUDENT(3))).toEqual(NONE);
    await chooseUniversity(STUDENT(3), ORGS.demoUniversity);
    expect(await membership(STUDENT(3))).toEqual(requested(ORGS.demoUniversity, 'rejected'));
    // Confirming the institutional address later does not link a rejected student either.
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [STUDENT(3)]);
    await chooseUniversity(STUDENT(3), ORGS.demoUniversity);
    expect(await membership(STUDENT(3))).toEqual(requested(ORGS.demoUniversity, 'rejected'));
    expect((await notifications(USERS.elena, 'university_request')).length).toBe(notified);
  });

  it('remembers a removal, even for an institutional e-mail, until the university approves again', async () => {
    const before = await dashboardStudents();
    await decide(USERS.elena, STUDENT(1), 'remove');
    expect(await membership(STUDENT(1))).toEqual(requested(ORGS.demoUniversity, 'removed'));
    expect(await dashboardStudents()).toBe(before - 1);
    expect(await staffSees(STUDENT(1))).toBe(false);
    expect((await notifications(STUDENT(1))).map((n) => n.kind)).toContain('university_membership_removed');
    expect((await rpc<Json>(db, STUDENT(1), 'sp_my_university')).request.status).toBe('removed');
    await chooseUniversity(STUDENT(1), ORGS.demoUniversity); // institutional e-mail: still removed
    expect(await membership(STUDENT(1))).toEqual(requested(ORGS.demoUniversity, 'removed'));
    await chooseUniversity(STUDENT(1), null);
    await chooseUniversity(STUDENT(1), ORGS.demoUniversity);
    expect(await membership(STUDENT(1))).toEqual(requested(ORGS.demoUniversity, 'removed'));
    // The university can take the student back from the refused list.
    expect(await refusedIds(USERS.elena)).toContain(STUDENT(1));
    await decide(USERS.elena, STUDENT(1), 'approve');
    expect(await membership(STUDENT(1))).toEqual(linked(ORGS.demoUniversity, 'university'));
    await chooseUniversity(STUDENT(1), null);
    await chooseUniversity(STUDENT(1), ORGS.demoUniversity); // the refusal is gone: the domain links again
    expect(await membership(STUDENT(1))).toEqual(linked(ORGS.demoUniversity, 'email_domain'));
  });

  it('lets AINDEV approve for any university', async () => {
    await chooseUniversity(STUDENT(6), ORGS.demoUniversity);
    await decide(USERS.admin, STUDENT(6), 'approve');
    expect(await membership(STUDENT(6))).toEqual(linked(ORGS.demoUniversity, 'admin'));
  });

  it('verifies pending requests when the university adds their domain, but never refused ones', async () => {
    await chooseUniversity(STUDENT(4), ORGS.demoUniversity);
    expect((await membership(STUDENT(4))).request_status).toBe('pending');
    const saved = await setDomains(USERS.elena, ['demo-university.example', 'nuevo-dominio.example']);
    expect(saved.verified).toBe(1);
    expect(await membership(STUDENT(4))).toEqual(linked(ORGS.demoUniversity, 'email_domain'));
    expect((await notifications(STUDENT(4))).map((n) => n.kind)).toContain('university_membership_approved');
    expect((await membership(STUDENT(3))).request_status).toBe('rejected');
  });

  it('keeps the link of a student whose university is being verified again', async () => {
    await db.query("update public.organizations set verification_status = 'pending' where id = $1", [ORGS.demoUniversity]);
    try {
      expect((await rpc<Json>(db, STUDENT(4), 'sp_lookups')).universities.map((u: Json) => u.id)).not.toContain(ORGS.demoUniversity);
      await chooseUniversity(STUDENT(4), ORGS.demoUniversity); // the form keeps sending the current university
      expect(await membership(STUDENT(4))).toEqual(linked(ORGS.demoUniversity, 'email_domain'));
      await expectSpError(chooseUniversity(STUDENT(7), ORGS.demoUniversity), 'invalid_field', 'university_id'); // a new choice needs a verified one
    } finally {
      await db.query("update public.organizations set verification_status = 'verified' where id = $1", [ORGS.demoUniversity]);
    }
  });

  it('shows the university on public pages only once the link is verified', async () => {
    const slug = (await db.query<{ slug: string }>('select slug from public.profiles where id = $1', [STUDENT(7)])).rows[0].slug;
    await rpc(db, STUDENT(7), 'sp_update_privacy', { skillpass_public: true, public_show_university: true, public_show_career: true, open_to_opportunities: false });
    await chooseUniversity(STUDENT(7), ORGS.tecDemo);
    expect((await rpc<Json>(db, null, 'sp_public_skillpass', { slug })).profile.university).toBeNull();
    await decide(USERS.luis, STUDENT(7), 'approve', ORGS.tecDemo);
    expect((await rpc<Json>(db, null, 'sp_public_skillpass', { slug })).profile.university).toBe('Instituto Tecnológico Demo');
  });

  it('keeps the helpers internal and exposes the four RPCs to signed-in users only', async () => {
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>('select has_function_privilege($1, $2, \'execute\') as v', [role, fn])).rows[0].v;
    for (const fn of ['public.sp_university_email_match(uuid, uuid)', 'public.sp_choose_university(uuid, uuid)', 'public.sp_link_university(uuid, uuid, text)',
      'public.sp_membership_university(jsonb)', 'public.sp_student_email_domain_allowed(text)', 'public.sp_apply_student_profile(uuid, jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    for (const fn of ['public.sp_my_university(jsonb)', 'public.sp_university_requests(jsonb)', 'public.sp_decide_university_request(jsonb)', 'public.sp_set_university_domains(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
  });
});

describe('second factor for privileged actions (pilot readiness)', () => {
  const as = async <T = Json>(actor: string, fn: string, payload: Json = {}, settings: Record<string, string> = {}) =>
    (await sql<{ r: T }>(db, actor, `select public.${fn}($1::jsonb) as r`, [JSON.stringify(payload)], settings))[0]?.r as T;
  const AAL2 = { 'request.jwt.claim.aal': 'aal2' };
  const AAL2_CLAIMS = { 'request.jwt.claims': JSON.stringify({ sub: USERS.admin, aal: 'aal2' }) };
  const setRequired = (on: boolean) => db.query("update public.platform_settings set value = $1::jsonb where key = 'mfa_required'", [JSON.stringify(on)]);

  beforeAll(async () => { await setRequired(true); });
  afterAll(async () => { await setRequired(false); });

  it('keeps the DEMO seed without a second factor and new databases with it', async () => {
    await setRequired(false);
    expect(await as(USERS.admin, 'sp_mfa_status')).toEqual({ required: false, aal: 'aal1', satisfied: true });
    await setRequired(true);
    expect(await as(USERS.admin, 'sp_mfa_status')).toEqual({ required: true, aal: 'aal1', satisfied: false });
    expect(await as(USERS.admin, 'sp_mfa_status', {}, AAL2)).toEqual({ required: true, aal: 'aal2', satisfied: true });
    expect(await as(USERS.admin, 'sp_mfa_status', {}, AAL2_CLAIMS)).toEqual({ required: true, aal: 'aal2', satisfied: true });
  });

  it('closes every admin power until the session completes the second factor', async () => {
    expect(await as(USERS.admin, 'sp_admin_overview')).toBeNull();
    await expectError(as(USERS.admin, 'sp_admin_set_org_status', { organization_id: ORGS.agroPending, status: 'pending' }), /admin_only/);
    await expectError(as(USERS.admin, 'sp_revoke_credential', { credential_id: '50000000-0000-4000-8000-000000000001', reason: 'Prueba de MFA' }), /admin_only/);
    // RLS admin branches too: at aal1 the admin sees only their own audit rows, like any signed-in user.
    const others = "select count(*)::int as n from public.audit_logs where actor_id is distinct from $1 and subject_id is distinct from $1";
    expect((await sql<{ n: number }>(db, USERS.admin, others, [USERS.admin]))[0].n).toBe(0);
    expect((await sql<{ n: number }>(db, USERS.admin, others, [USERS.admin], AAL2))[0].n).toBeGreaterThan(10);
    expect((await as<Json>(USERS.admin, 'sp_admin_overview', {}, AAL2))).not.toBeNull();
  });

  it('asks for the second factor before a reviewer can complete a validation and issue a credential', async () => {
    await expectError(as(USERS.carlos, 'sp_complete_validation', { request_id: '00000000-0000-4000-8000-000000000000' }), /mfa_required/);
    // With the second factor the RPC goes on to its own checks.
    await expectError(as(USERS.carlos, 'sp_complete_validation', { request_id: '00000000-0000-4000-8000-000000000000' }, AAL2), /not_found/);
  });

  it('exposes only the status RPC and hides the setting itself', async () => {
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>('select has_function_privilege($1, $2, \'execute\') as v', [role, fn])).rows[0].v;
    for (const fn of ['public.sp_current_aal()', 'public.sp_mfa_required()', 'public.sp_mfa_satisfied()', 'public.sp_require_mfa()']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    expect({ anon: await can('anon', 'public.sp_mfa_status(jsonb)'), authenticated: await can('authenticated', 'public.sp_mfa_status(jsonb)') })
      .toEqual({ anon: false, authenticated: true });
    await expectError(sql(db, USERS.admin, 'select * from public.platform_settings', [], AAL2), /permission denied/);
    await expectError(sql(db, null, 'select * from public.platform_settings'), /permission denied/);
  });
});

describe('shared attempt limits (pilot readiness)', () => {
  const GATE = 'test-gate-token';
  const KEY = (n: number) => n.toString(16).padStart(64, 'a');
  const limit = <T = Json[]>(checks: unknown, gate: unknown = GATE, actor: string | null = null) =>
    rpc<T>(db, actor, 'sp_rate_limit', { gate, checks });
  const setGate = (token: string | null) => token === null
    ? db.query("delete from public.platform_settings where key = 'rate_limit_gate'")
    : db.query(`insert into public.platform_settings(key, value) values ('rate_limit_gate', to_jsonb(encode(sha256(convert_to($1, 'UTF8')), 'hex')))
                on conflict (key) do update set value = excluded.value`, [token]);

  beforeAll(async () => { await setGate(GATE); });
  afterAll(async () => { await setGate(null); await db.query('delete from public.rate_limit_hits'); });

  it('refuses every caller until the server gate is configured, and any token but the right one', async () => {
    await setGate(null);
    await expectError(limit([{ key: KEY(1), window: 60 }]), /sp:rate_limit_unavailable/);
    await setGate(GATE);
    for (const gate of ['wrong-token', '', 42, null]) {
      await expect(limit([{ key: KEY(1), window: 60 }], gate)).rejects.toThrow(/sp:rate_limit_unavailable/);
    }
    expect(await db.query('select 1 from public.rate_limit_hits')).toMatchObject({ rows: [] });
  });

  // A key belongs to one window length: the app puts the window into each key's HMAC. Two windows that start at the
  // same second (60 s and 3600 s at the top of the hour) would otherwise share a row, so these checks never mix them.
  it('counts hits per key for anonymous and signed-in callers; a read does not count', async () => {
    expect((await limit([{ key: KEY(2), window: 3600 }]))[0].hits).toBe(1);
    expect((await limit([{ key: KEY(2), window: 3600, hit: true }], GATE, USERS.maria))[0].hits).toBe(2);
    expect((await limit([{ key: KEY(2), window: 3600, hit: false }]))[0].hits).toBe(2);
    expect((await limit([{ key: KEY(3), window: 3600, hit: false }]))[0].hits).toBe(0);
    const [a, b, c] = await limit([{ key: KEY(2), window: 3600 }, { key: KEY(3), window: 3600 }, { key: KEY(6), window: 60, hit: false }]);
    expect([a.hits, b.hits, c.hits]).toEqual([3, 1, 0]);
    expect(a.reset_in).toBeGreaterThanOrEqual(0);
    expect(a.reset_in).toBeLessThanOrEqual(3600);
    expect((await db.query<{ n: number }>('select count(*)::int as n from public.rate_limit_hits where key = $1', [KEY(3)])).rows[0].n).toBe(1);
  });

  it('accepts only digests, windows of 1 to 3600 seconds and up to five checks', async () => {
    const bad: [unknown, string][] = [
      [[{ key: 'maria@example.com', window: 60 }], 'key'],
      [[{ key: KEY(4).toUpperCase(), window: 60 }], 'key'],
      [[{ window: 60 }], 'key'],
      [['not-an-object'], 'key'],
      [[{ key: KEY(4), window: 0 }], 'window'],
      [[{ key: KEY(4), window: 3601 }], 'window'],
      [[{ key: KEY(4), window: '60' }], 'window'],
      [[{ key: KEY(4), window: 1.5 }], 'window'],
      [[{ key: KEY(4), window: 60, hit: 'no' }], 'hit'],
      [[], 'checks'],
      [Array.from({ length: 6 }, (_, i) => ({ key: KEY(10 + i), window: 60 })), 'checks'],
      [{ key: KEY(4), window: 60 }, 'checks'],
    ];
    for (const [checks, field] of bad) await expectSpError(limit(checks), 'invalid_data', field);
    expect((await db.query<{ n: number }>('select count(*)::int as n from public.rate_limit_hits where key = $1', [KEY(4)])).rows[0].n).toBe(0);
  });

  it('removes expired windows a few at a time', async () => {
    await db.query(`insert into public.rate_limit_hits(key, window_start, expires_at, hits)
      select lpad(to_hex(1000 + g), 64, 'b'), now() - interval '2 hours', now() - interval '1 hour', 3 from generate_series(1, 25) g`);
    const expired = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.rate_limit_hits where expires_at < now()')).rows[0].n;
    expect(await expired()).toBe(25);
    await limit([{ key: KEY(5), window: 60, hit: false }]);
    expect(await expired()).toBe(5);
    await limit([{ key: KEY(5), window: 60, hit: false }]);
    expect(await expired()).toBe(0);
  });

  it('keeps the counters out of reach of API roles', async () => {
    await expectError(sql(db, null, 'select * from public.rate_limit_hits'), /permission denied/);
    await expectError(sql(db, USERS.admin, 'select * from public.rate_limit_hits', [], { 'request.jwt.claim.aal': 'aal2' }), /permission denied/);
    await expectError(sql(db, USERS.maria, "delete from public.rate_limit_hits"), /permission denied/);
    const can = async (role: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, 'public.sp_rate_limit(jsonb)', 'execute') as v", [role])).rows[0].v;
    expect({ anon: await can('anon'), authenticated: await can('authenticated') }).toEqual({ anon: true, authenticated: true });
  });
});

describe('antivirus for evidence files (pilot readiness)', () => {
  const GATE = 'scan-gate-token-for-tests';
  const ENGINE = 'ClamAV 1.4.2/27453/Tue Nov  3 09:00:00 2026';
  const refs = { task_id: TASK(1), deliverable_id: DELIVERABLE(1) };
  let n = 0;
  const file = (extra: Json = {}) => ({ challenge_id: CHALLENGE(1), title: `Archivo revisado ${++n}`, kind: 'pdf',
    storage_path: `${USERS.diego}/${CHALLENGE(1)}/av${n}x-informe.pdf`, file_name: 'informe.pdf', mime_type: 'application/pdf', size_bytes: 2048, ...refs, ...extra });
  const scan = (gate: unknown = GATE, verdict = 'clean', engine = ENGINE) => ({ scan: { gate, verdict, engine } });
  const row = async (id: string) => (await db.query<{ scanned_at: string | null; scan_engine: string | null }>(
    'select scanned_at, scan_engine from public.evidence where id = $1', [id])).rows[0];
  const setRequired = (on: boolean) => db.query("update public.platform_settings set value = $1::jsonb where key = 'scan_required'", [JSON.stringify(on)]);
  const setGate = (token: string | null) => token === null
    ? db.query("delete from public.platform_settings where key = 'scan_gate'")
    : db.query(`insert into public.platform_settings(key, value) values ('scan_gate', to_jsonb(encode(sha256(convert_to($1, 'UTF8')), 'hex')))
                on conflict (key) do update set value = excluded.value`, [token]);
  const fileOf = (actor: string, id: string) => rpc<Json | null>(db, actor, 'sp_evidence_file', { evidence_id: id });

  afterAll(async () => { await setRequired(false); await setGate(null); });

  it('starts off: files are accepted without a scan, as before, and a forged attestation does not count', async () => {
    expect((await db.query<{ value: unknown }>("select value from public.platform_settings where key = 'scan_required'")).rows[0].value).toBe(false);
    const plain = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file());
    expect(await row(plain.id)).toEqual({ scanned_at: null, scan_engine: null });
    const forged = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(scan()));
    expect((await row(forged.id)).scanned_at).toBeNull();
  });

  it('records the scan only with the server gate and a clean verdict', async () => {
    await setGate(GATE);
    const ok = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(scan()));
    expect(await row(ok.id)).toMatchObject({ scanned_at: expect.anything(), scan_engine: ENGINE });
    for (const bad of [scan('wrong'), scan(42), scan(GATE, 'infected'), { scan: 'clean' }, { scan: { gate: GATE } }]) {
      const e = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(bad));
      expect((await row(e.id)).scanned_at).toBeNull();
    }
    const messy = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(scan(GATE, 'clean', `ClamAV\u0007\n${'x'.repeat(300)}`)));
    expect((await row(messy.id)).scan_engine).toBe(`ClamAV${'x'.repeat(114)}`);
    const unnamed = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(scan(GATE, 'clean', '')));
    expect((await row(unnamed.id)).scan_engine).toBe('ClamAV');
  });

  it('once required, refuses files without a valid attestation; links need none', async () => {
    await setRequired(true);
    for (const bad of [{}, scan('wrong'), scan(GATE, 'infected')]) {
      await expectSpError(rpc(db, USERS.diego, 'sp_add_evidence', file(bad)), 'file_not_scanned', 'file');
    }
    const ok = await rpc<Json>(db, USERS.diego, 'sp_add_evidence', file(scan()));
    expect((await row(ok.id)).scanned_at).not.toBeNull();
    await expect(rpc(db, USERS.diego, 'sp_add_evidence', { challenge_id: CHALLENGE(1), title: 'Enlace sin archivo', kind: 'link', url: 'https://example.com/av', ...refs }))
      .resolves.toMatchObject({ id: expect.any(String) });
    await expect(db.query("update public.evidence set scanned_at = now(), scan_engine = 'x' where url = 'https://example.com/av'")).rejects.toThrow(/evidence_scan_file_only/);
  });

  it('keeps files nobody scanned in quarantine for everyone but their owner while scanning is required', async () => {
    const legacy = (await db.query<{ id: string }>("select id from public.evidence where storage_path = $1", [`${USERS.diego}/${CHALLENGE(1)}/c52e71-bitacora-entrevistas.pdf`])).rows[0].id;
    expect(await fileOf(USERS.carlos, legacy)).toMatchObject({ quarantined: true });
    expect(await fileOf(USERS.diego, legacy)).toMatchObject({ quarantined: false });
    await setRequired(false);
    expect(await fileOf(USERS.carlos, legacy)).toMatchObject({ quarantined: false });
    await setRequired(true);

    const published = (await db.query<{ id: string }>(`select e.id from public.evidence e
      join public.credentials cr on cr.assignment_id = e.assignment_id and cr.status = 'active' and cr.verification_enabled
      where e.is_public and e.status = 'approved' and e.storage_path is not null and cr.snapshot->>'publication_policy' = 'public_allowed' limit 1`)).rows[0].id;
    expect(await rpc(db, null, 'sp_public_evidence_file', { evidence_id: published })).toBeNull();
    await db.query("update public.evidence set scanned_at = now(), scan_engine = 'ClamAV' where id = $1", [published]);
    expect(await rpc(db, null, 'sp_public_evidence_file', { evidence_id: published })).toMatchObject({ storage_path: expect.any(String) });
    await db.query('update public.evidence set scanned_at = null, scan_engine = null where id = $1', [published]);
    await setRequired(false);
  });

  it('logs blocked uploads for AINDEV only with the server gate', async () => {
    await expectError(rpc(db, USERS.diego, 'sp_log_blocked_upload', { gate: 'wrong', challenge_id: CHALLENGE(1), file_name: 'x.pdf', signature: 'Eicar' }), /forbidden/);
    await expectError(rpc(db, null, 'sp_log_blocked_upload', { gate: GATE }), /permission denied/);
    await rpc(db, USERS.diego, 'sp_log_blocked_upload', { gate: GATE, challenge_id: CHALLENGE(1), file_name: 'tarea.pdf', signature: 'Win.Test.EICAR_HDB-1' });
    const logged = (await db.query<Row>("select actor_id, challenge_id, after from public.audit_logs where action = 'evidence_upload_blocked'")).rows;
    expect(logged).toEqual([{ actor_id: USERS.diego, challenge_id: CHALLENGE(1), after: { file_name: 'tarea.pdf', signature: 'Win.Test.EICAR_HDB-1' } }]);
  });

  it('exposes only what the app needs and hides the gate', async () => {
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;
    for (const fn of ['public.sp_scan_gate_ok(text)', 'public.sp_scan_attested(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    for (const fn of ['public.sp_scan_required()', 'public.sp_log_blocked_upload(jsonb)', 'public.sp_add_evidence(jsonb)', 'public.sp_evidence_file(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    for (const fn of ['public.sp_public_evidence_file(jsonb)', 'public.sp_is_public_evidence_object(text)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: true, authenticated: true });
    }
    await expectError(sql(db, USERS.diego, "update public.evidence set scanned_at = now(), scan_engine = 'x' where student_id = $1", [USERS.diego]), /permission denied/);
  });
});

describe('terms and privacy notice acceptance (pilot readiness)', () => {
  const VERSION = '2026-11-13';
  // Its own id range: 07xx belongs to the university membership tests above.
  const NEW = (n: number) => `10000000-0000-4000-8000-0000000008${String(n).padStart(2, '0')}`;
  const signUp = (n: number, meta: Json) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [NEW(n), `legal${n}@test.invalid`, JSON.stringify({ full_name: `Persona Legal ${n}`, account_type: 'student', ...meta })]);
  const rows = async (user: string) => (await db.query<Row>(
    'select version, source, locale from public.legal_acceptances where user_id = $1 order by version', [user])).rows;
  const status = (actor: string, version: string) => rpc<Json>(db, actor, 'sp_legal_status', { version });

  it('records the acceptance given in the sign-up form, with the language it was read in', async () => {
    await signUp(1, { legal_version: VERSION, legal_locale: 'en' });
    await signUp(2, { legal_version: VERSION });
    expect(await rows(NEW(1))).toEqual([{ version: VERSION, source: 'signup', locale: 'en' }]);
    expect(await rows(NEW(2))).toEqual([{ version: VERSION, source: 'signup', locale: 'es' }]);
    expect(await status(NEW(1), VERSION)).toMatchObject({ accepted: true, accepted_at: expect.any(String) });
  });

  it('never blocks a sign-up: without a valid version the account exists and nothing is recorded', async () => {
    const bad = [{}, { legal_version: '2099-01-01' }, { legal_version: '2026-02-31' }, { legal_version: 'v1' }, { legal_version: 20261113 },
      { legal_version: '2025-12-31' }, { legal_version: null }];
    for (const [i, meta] of bad.entries()) {
      await signUp(10 + i, meta);
      expect(await rows(NEW(10 + i))).toEqual([]);
      expect((await db.query('select 1 from public.profiles where id = $1', [NEW(10 + i)])).rows).toHaveLength(1);
      expect(await status(NEW(10 + i), VERSION)).toEqual({ accepted: false, accepted_at: null });
    }
  });

  it('lets a signed-in user accept a version once; the first acceptance stands', async () => {
    const first = await rpc<Json>(db, NEW(10), 'sp_accept_legal', { version: VERSION, locale: 'en' });
    expect(first).toMatchObject({ version: VERSION, accepted_at: expect.any(String) });
    const again = await rpc<Json>(db, NEW(10), 'sp_accept_legal', { version: VERSION, locale: 'es' });
    expect(again.accepted_at).toBe(first.accepted_at);
    expect(await rows(NEW(10))).toEqual([{ version: VERSION, source: 'prompt', locale: 'en' }]);
    // The answer is about the exact version asked: a new text asks again.
    expect(await status(NEW(10), VERSION)).toMatchObject({ accepted: true });
    expect(await status(NEW(10), '2026-11-14')).toEqual({ accepted: false, accepted_at: null });
    for (const version of ['2099-01-01', '2026-02-31', '13/11/2026', '', null]) {
      await expectSpError(rpc(db, NEW(10), 'sp_accept_legal', { version }), 'invalid_field', 'version');
    }
    await expectError(rpc(db, null, 'sp_accept_legal', { version: VERSION }), /permission denied/);
    await expectError(rpc(db, null, 'sp_legal_status', { version: VERSION }), /permission denied/);
  });

  it('shows each user only their own acceptances (AINDEV sees all) and nobody can edit them', async () => {
    const seen = async (actor: string) => (await sql<{ user_id: string }>(db, actor, 'select user_id from public.legal_acceptances')).map((r) => r.user_id);
    expect(await seen(NEW(1))).toEqual([NEW(1)]);
    expect(await seen(USERS.maria)).toEqual([]);
    expect((await seen(USERS.admin)).sort()).toEqual([NEW(1), NEW(2), NEW(10)].sort());
    await expectError(sql(db, null, 'select * from public.legal_acceptances'), /permission denied/);
    await expectError(sql(db, NEW(1), 'delete from public.legal_acceptances'), /permission denied/);
    await expectError(sql(db, NEW(1), "update public.legal_acceptances set accepted_at = now() - interval '1 year'"), /permission denied/);
    await expectError(sql(db, NEW(11), 'insert into public.legal_acceptances(user_id, version, source) values ($1, $2, $3)', [NEW(11), VERSION, 'signup']), /permission denied/);
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;
    for (const fn of ['public.sp_legal_version_ok(text)', 'public.sp_record_signup_consent()']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    for (const fn of ['public.sp_accept_legal(jsonb)', 'public.sp_legal_status(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
  });

  it('forgets the acceptances with the account', async () => {
    await db.query('delete from auth.users where id = $1', [NEW(2)]);
    expect(await rows(NEW(2))).toEqual([]);
  });
});

describe('e-mail notices (pilot readiness)', () => {
  const GATE = 'email-gate-token-for-tests';
  const U = (n: number) => `10000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`;
  const setGate = (token: string | null) => token === null
    ? db.query("delete from public.platform_settings where key = 'email_gate'")
    : db.query(`insert into public.platform_settings(key, value) values ('email_gate', to_jsonb(encode(sha256(convert_to($1, 'UTF8')), 'hex')))
                on conflict (key) do update set value = excluded.value`, [token]);
  const notify = async (user: string, kind: string, params: Json = {}, link = '/notifications') => {
    // The embedded database's clock counts milliseconds: on a fast machine two notices could share one, and then the
    // queue may list them in either order.
    await new Promise((resolve) => { setTimeout(resolve, 2); });
    return (await db.query<{ id: string }>('insert into public.notifications(user_id, kind, params, link) values ($1, $2, $3::jsonb, $4) returning id', [user, kind, JSON.stringify(params), link])).rows[0].id;
  };
  const claim = (extra: Json = {}, gate: unknown = GATE) => rpc<Json[]>(db, null, 'sp_email_claim', { gate, cooldown: 900, ...extra });
  const done = (results: Json[], gate: unknown = GATE) => rpc<Json>(db, null, 'sp_email_done', { gate, results });
  const outbox = async (where = 'true', params: unknown[] = []) => (await db.query<Row>(
    `select user_id, to_email, kind, status, error, attempts from public.email_outbox where ${where} order by created_at, kind`, params)).rows;
  const reset = () => db.query('delete from public.email_outbox');

  beforeAll(async () => {
    for (const [n, meta, confirmed] of [[1, {}, true], [2, { locale: 'en' }, true], [3, { legal_locale: 'en' }, true], [4, {}, false]] as const) {
      await db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4::jsonb)',
        [U(n), `Persona${n}@Correo.test`, confirmed ? new Date().toISOString() : null, JSON.stringify({ full_name: `Persona Correo ${n}`, account_type: 'student', ...meta })]);
    }
  });
  afterAll(async () => { await setGate(null); await reset(); });

  it('queues nothing and answers nobody until the server gate is stored', async () => {
    await notify(U(1), 'validation_completed', { challenge: 'Reto', outcome: 'approved' });
    await db.query("insert into public.invitations(organization_id, email, member_role, invited_by) values ($1, 'antes@correo.test', 'supervisor', $2)", [ORGS.nova, USERS.laura]);
    expect(await outbox()).toEqual([]);
    await expectError(claim(), /sp:email_unavailable/);
    await expectError(done([]), /sp:email_unavailable/);
    await setGate(GATE);
    for (const gate of ['wrong', '', 42, null]) {
      await expect(claim({}, gate)).rejects.toThrow(/sp:email_unavailable/);
      await expect(done([], gate)).rejects.toThrow(/sp:email_unavailable/);
    }
  });

  it('queues the notices that need attention, and invitations to addresses without an account', async () => {
    await notify(U(1), 'validation_requested', { student: 'Ana', hours: 4, challenge: 'Reto' }, '/validations');
    await notify(U(1), 'challenge_status', { challenge: 'Reto', status: 'in_progress' });
    await notify(U(1), 'una_clase_nueva', {});
    await db.query("insert into public.invitations(organization_id, email, member_role, invited_by) values ($1, 'nueva.supervisora@correo.test', 'supervisor', $2)", [ORGS.nova, USERS.laura]);
    expect(await outbox()).toEqual([
      { user_id: U(1), to_email: null, kind: 'validation_requested', status: 'pending', error: null, attempts: 0 },
      { user_id: null, to_email: 'nueva.supervisora@correo.test', kind: 'invitation', status: 'pending', error: null, attempts: 0 },
    ]);
    const invitation = (await db.query<{ params: Json; link: string }>("select params, link from public.email_outbox where kind = 'invitation'")).rows[0];
    expect(invitation).toMatchObject({ link: '/signup?type=company', params: { organization: expect.any(String), organization_id: ORGS.nova, member_role: 'supervisor', invited_by: expect.any(String) } });
  });

  it('hands the server one batch per recipient, once, with address, name and language', async () => {
    await notify(U(1), 'credential_issued', { challenge: 'Reto', code: 'SKP-1' }, '/my-skillpass');
    await notify(U(2), 'challenge_assigned', { challenge: 'Reto' });
    await notify(U(3), 'application_rejected', { challenge: 'Reto' });
    const batches = await claim();
    expect(batches.map((b) => ({ to: b.to, name: b.name, locale: b.locale, kinds: b.items.map((i: Json) => i.kind) }))).toEqual([
      { to: 'persona1@correo.test', name: 'Persona Correo 1', locale: 'es', kinds: ['validation_requested', 'credential_issued'] },
      { to: 'nueva.supervisora@correo.test', name: null, locale: 'es', kinds: ['invitation'] },
      { to: 'persona2@correo.test', name: 'Persona Correo 2', locale: 'en', kinds: ['challenge_assigned'] },
      { to: 'persona3@correo.test', name: 'Persona Correo 3', locale: 'en', kinds: ['application_rejected'] },
    ]);
    expect(batches[0].items[0]).toMatchObject({ id: expect.any(String), params: { student: 'Ana', hours: 4, challenge: 'Reto' }, link: '/validations', created_at: expect.any(String) });
    expect(new Set(batches.map((b) => b.batch_id)).size).toBe(4);
    expect(await claim()).toEqual([]);

    expect(await done([{ batch_id: batches[0].batch_id, ok: true }, { batch_id: batches[1].batch_id, ok: true }, { batch_id: batches[2].batch_id, ok: false, error: 'HTTP 500\u0007 del proveedor' }]))
      .toEqual({ sent: 3, failed: 1 });
    expect(await outbox('user_id = $1 or to_email is not null', [U(1)])).toEqual([
      { user_id: U(1), to_email: null, kind: 'validation_requested', status: 'sent', error: null, attempts: 1 },
      { user_id: null, to_email: 'nueva.supervisora@correo.test', kind: 'invitation', status: 'sent', error: null, attempts: 1 },
      { user_id: U(1), to_email: null, kind: 'credential_issued', status: 'sent', error: null, attempts: 1 },
    ]);
    expect(await outbox('user_id = $1', [U(2)])).toEqual([{ user_id: U(2), to_email: null, kind: 'challenge_assigned', status: 'pending', error: 'HTTP 500 del proveedor', attempts: 1 }]);
  });

  it('waits out the cooldown after an e-mail, retries failures and gives up after five attempts', async () => {
    await notify(U(1), 'validation_completed', { challenge: 'Reto', outcome: 'approved' });
    // Persona 1 just got an e-mail, the failed batch of Persona 2 waits before its next attempt and Persona 3 is still claimed.
    expect(await claim()).toEqual([]);
    const wait = async () => Number((await db.query<{ m: string }>('select round(extract(epoch from retry_at - now()) / 60) as m from public.email_outbox where user_id = $1', [U(2)])).rows[0].m);
    const retry = async () => { await db.query("update public.email_outbox set retry_at = now() - interval '1 second' where user_id = $1", [U(2)]); return claim(); };
    const waits = [await wait()];
    let batches = await retry();
    expect(batches.map((b) => b.to)).toEqual(['persona2@correo.test']);
    for (let attempt = 2; attempt <= 5; attempt++) {
      expect(await done([{ batch_id: batches[0].batch_id, ok: false, error: `intento ${attempt}` }])).toEqual({ sent: 0, failed: 1 });
      if (attempt < 5) { waits.push(await wait()); expect(await claim()).toEqual([]); batches = await retry(); }
    }
    expect(waits).toEqual([2, 4, 8, 16]);
    expect(await outbox('user_id = $1', [U(2)])).toEqual([{ user_id: U(2), to_email: null, kind: 'challenge_assigned', status: 'failed', error: 'intento 5', attempts: 5 }]);
    // Without a cooldown the pending notice of Persona 1 goes out; an abandoned claim returns to the queue after 10 minutes.
    await db.query("update public.email_outbox set claimed_at = now() - interval '11 minutes' where user_id = $1", [U(3)]);
    expect((await claim({ cooldown: 0 })).map((b) => b.to)).toEqual(['persona3@correo.test', 'persona1@correo.test']);
    await reset();
  });

  it('skips what is no longer worth an e-mail', async () => {
    const read = await notify(U(1), 'credential_issued', { code: 'SKP-2' });
    await db.query('update public.notifications set read_at = now() where id = $1', [read]);
    await notify(U(4), 'challenge_assigned', {});
    await notify(USERS.maria, 'challenge_assigned', {});
    await rpc(db, U(3), 'sp_set_email_settings', { enabled: false });
    await notify(U(3), 'challenge_assigned', {});
    await notify(U(2), 'challenge_assigned', {});
    await db.query("update public.email_outbox set created_at = now() - interval '4 days' where user_id = $1", [U(2)]);
    expect(await claim({ cooldown: 0 })).toEqual([]);
    expect((await outbox()).map((o) => [o.user_id, o.status, o.error])).toEqual([
      [U(2), 'skipped', 'expired'], [U(1), 'skipped', 'read'], [U(4), 'skipped', 'no_address'], [USERS.maria, 'skipped', 'no_address'], [U(3), 'skipped', 'disabled'],
    ]);
    await reset();
  });

  it('lets each person turn e-mails off and choose their language', async () => {
    expect(await rpc(db, U(1), 'sp_email_settings')).toEqual({ enabled: true, locale: null });
    expect(await rpc(db, U(3), 'sp_email_settings')).toEqual({ enabled: false, locale: null });
    expect(await rpc(db, U(3), 'sp_set_email_settings', { locale: 'es' })).toEqual({ enabled: false, locale: 'es' });
    expect(await rpc(db, U(3), 'sp_set_email_settings', { enabled: true })).toEqual({ enabled: true, locale: 'es' });
    await notify(U(3), 'challenge_assigned', {});
    expect((await claim({ cooldown: 0 })).map((b) => [b.to, b.locale])).toEqual([['persona3@correo.test', 'es']]);
    await expectSpError(rpc(db, U(1), 'sp_set_email_settings', { locale: 'fr' }), 'invalid_field', 'locale');
    await expectSpError(rpc(db, U(1), 'sp_set_email_settings', { enabled: 'no' }), 'invalid_field', 'enabled');
    await expectError(rpc(db, null, 'sp_email_settings'), /permission denied/);
    expect(await sql(db, U(1), 'select user_id from public.email_settings')).toEqual([]);
    expect(await sql(db, U(3), 'select user_id from public.email_settings')).toEqual([{ user_id: U(3) }]);
    await reset();
  });

  it('caps the invitations an organization can cause in a day, and checks what the server sends', async () => {
    await db.query(`insert into public.invitations(organization_id, email, member_role, invited_by)
      select $1, 'masivo' || g || '@correo.test', 'supervisor', $2 from generate_series(1, 55) g`, [ORGS.nova, USERS.laura]);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.email_outbox where kind = 'invitation'")).rows[0].n).toBe(50);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.invitations where email like 'masivo%'")).rows[0].n).toBe(55);
    expect(await claim({ limit: 3 })).toHaveLength(3);
    for (const bad of [{ limit: 'muchos' }, { limit: 1.5 }, { cooldown: -1 }, { cooldown: '900' }]) {
      await expect(claim(bad)).rejects.toThrow(/sp:invalid_data/);
    }
    await expectSpError(done([{ batch_id: 'no-es-un-uuid', ok: true }]), 'invalid_data', 'batch_id');
    await expectSpError(rpc(db, null, 'sp_email_done', { gate: GATE, results: 'x' }), 'invalid_data', 'results');
  });

  it('keeps the queue and the addresses out of reach of API roles', async () => {
    await expectError(sql(db, null, 'select * from public.email_outbox'), /permission denied/);
    await expectError(sql(db, USERS.admin, 'select * from public.email_outbox'), /permission denied/);
    await expectError(sql(db, U(1), "insert into public.email_settings(user_id, enabled) values ($1, false)", [U(1)]), /permission denied/);
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;
    for (const fn of ['public.sp_email_gate_ok(text)', 'public.sp_email_active()', 'public.sp_queue_notification_email()', 'public.sp_queue_invitation_email()']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    for (const fn of ['public.sp_email_settings(jsonb)', 'public.sp_set_email_settings(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    for (const fn of ['public.sp_email_claim(jsonb)', 'public.sp_email_done(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: true, authenticated: true });
    }
  });
});

describe('public competency framework (Open Badges 3.0)', () => {
  type Row = { slug: string; is_active: boolean };
  it('lets anyone read the whole catalog, inactive competencies included and marked', async () => {
    const anon = await rpc<Row[]>(db, null, 'sp_public_competencies', {});
    expect(anon.length).toBeGreaterThanOrEqual(SEED_COMPETENCIES.length);
    expect(await rpc<Row[]>(db, USERS.maria, 'sp_public_competencies', {})).toEqual(anon);
    await db.query("update public.competencies set is_active = false where slug = 'python'");
    try {
      const after = await rpc<Row[]>(db, null, 'sp_public_competencies', {});
      expect(after.find((k) => k.slug === 'python')?.is_active).toBe(false);
      expect(after).toHaveLength(anon.length);
    } finally {
      await db.query("update public.competencies set is_active = true where slug = 'python'");
    }
    // Only catalog fields: nothing about who assessed whom.
    expect(Object.keys(anon[0]).sort()).toEqual(['category', 'description_en', 'description_es', 'is_active', 'name_en', 'name_es', 'slug']);
  });

  it('matches the catalog the public page falls back to (the seed)', async () => {
    const seeded = await rpc<typeof SEED_COMPETENCIES>(db, null, 'sp_public_competencies', {});
    const bySlug = (list: typeof SEED_COMPETENCIES) => [...list].sort((a, b) => a.slug.localeCompare(b.slug));
    expect(bySlug(seeded.filter((k) => SEED_COMPETENCIES.some((s) => s.slug === k.slug)))).toEqual(bySlug(SEED_COMPETENCIES));
  });
});

describe('university sign-up link (pilot readiness)', () => {
  const U = (n: number) => `10000000-0000-4000-8000-0000000010${String(n).padStart(2, '0')}`;
  const signUp = (id: string, email: string, accountType = 'student') =>
    db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3::jsonb)',
      [id, email, JSON.stringify({ full_name: `Persona ${id.slice(-2)}`, account_type: accountType })]);
  const link = (actor: string, payload: Json = {}) => rpc<Json | null>(db, actor, 'sp_university_join_link', payload);
  const setLink = (actor: string, payload: Json, organization: string = ORGS.demoUniversity) =>
    rpc<Json>(db, actor, 'sp_set_university_join_link', { organization_id: organization, ...payload });
  const join = (actor: string | null, token: unknown) => rpc<Json>(db, actor, 'sp_join_university', { token });
  const publicLink = (token: unknown) => rpc<Json | null>(db, null, 'sp_public_join_link', { token });
  const membership = async (id: string) => (await db.query<Row>(
    `select p.university_id, p.university_verified_via, r.university_id as request_id, r.status as request_status
     from public.profiles p left join public.university_requests r on r.student_id = p.id where p.id = $1`, [id])).rows[0];
  const linked = (university: string, via: string) => ({ university_id: university, university_verified_via: via, request_id: null, request_status: null });
  const requested = (university: string, status: string) => ({ university_id: null, university_verified_via: null, request_id: university, request_status: status });
  const tokenOf = async () => ((await link(USERS.elena))!.link as Json).token as string;

  beforeAll(async () => {
    await db.query(`update public.organizations set student_email_domains = '{demo-university.example}' where id = $1`, [ORGS.demoUniversity]);
    await db.query('delete from public.university_join_links');
    await signUp(U(1), 'uno@gmail.com');
    await signUp(U(2), 'dos@alumnos.demo-university.example');
    await signUp(U(3), 'tres@gmail.com');
    await signUp(U(4), 'cuatro@gmail.com');
    await signUp(U(5), 'personal@demo-university.example', 'university');
    await signUp(U(6), 'empresa@example.com', 'company');
    await db.query(`insert into public.organization_members(organization_id, user_id, member_role) values ($1, $2, 'staff')`, [ORGS.demoUniversity, U(5)]);
    await db.query(`update public.profiles set university_id = $2, university_verified_via = 'university', university_verified_at = now() where id = $1`, [U(4), ORGS.tecDemo]);
  });

  it('only managers (or AINDEV) create and change the link; any member of the university sees it', async () => {
    for (const actor of [USERS.maria, USERS.laura]) expect(await link(actor, { organization_id: ORGS.demoUniversity })).toBeNull();
    expect((await link(USERS.luis))?.organization_id).toBe(ORGS.tecDemo); // his own university, not Demo University
    for (const actor of [USERS.maria, USERS.laura, USERS.luis, U(5)]) await expectError(setLink(actor, { action: 'save' }), /forbidden/);
    expect(await link(USERS.elena)).toEqual({ organization_id: ORGS.demoUniversity, verified: true, can_manage: true, joined: 0, link: null });

    const created = await setLink(USERS.elena, { action: 'save' });
    const token = created.link.token as string;
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(created.link).toMatchObject({ auto_approve: false, expired: false });
    const days = (Date.parse(created.link.expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    expect(await link(U(5))).toMatchObject({ can_manage: false, link: { token } });
    expect((await link(USERS.admin, { organization_id: ORGS.demoUniversity }))?.link?.token).toBe(token);

    await expectSpError(setLink(USERS.elena, { action: 'share' }), 'invalid_field', 'action');
    for (const bad of [0, 91, 2.5, 'x']) await expectSpError(setLink(USERS.elena, { action: 'save', days: bad }), 'invalid_field', 'days');
    await expectSpError(setLink(USERS.elena, { action: 'save', auto_approve: 'yes' }), 'invalid_field', 'auto_approve');
    // Changing a setting keeps the same link (and its expiry unless days are given).
    const updated = await setLink(USERS.elena, { action: 'save', auto_approve: true });
    expect(updated.link).toMatchObject({ token, auto_approve: true, expires_at: created.link.expires_at });
    await setLink(USERS.elena, { action: 'save', auto_approve: false });
  });

  it('is public only while it is valid, and only says which university it belongs to', async () => {
    const token = await tokenOf();
    expect(await publicLink(token)).toMatchObject({
      university: { id: ORGS.demoUniversity, name: 'Demo University', campus: 'Campus Centro', is_demo: true }, domains: ['demo-university.example'], auto_approve: false });
    expect(Object.keys((await publicLink(token))!).sort()).toEqual(['auto_approve', 'domains', 'expires_at', 'university']);
    for (const other of ['A'.repeat(22), '', null, 42]) expect(await publicLink(other)).toBeNull();

    await db.query(`update public.university_join_links set expires_at = now() - interval '1 second'`);
    expect(await publicLink(token)).toBeNull();
    await expectError(join(U(1), token), /join_link_invalid/);
    expect((await link(USERS.elena))?.link).toMatchObject({ token, expired: true });
    const renewed = await setLink(USERS.elena, { action: 'save', days: 7 });
    expect(renewed.link).toMatchObject({ token, expired: false });
    expect(await publicLink(token)).not.toBeNull();

    await db.query(`update public.organizations set verification_status = 'pending' where id = $1`, [ORGS.demoUniversity]);
    try {
      expect(await publicLink(token)).toBeNull();
      await expectError(join(U(1), token), /join_link_invalid/);
      await expectError(setLink(USERS.elena, { action: 'save' }), /university_not_verified/);
    } finally {
      await db.query(`update public.organizations set verification_status = 'verified' where id = $1`, [ORGS.demoUniversity]);
    }
  });

  it('joins as a pending request, or at once with automatic approval or an institutional e-mail', async () => {
    const token = await tokenOf();
    expect(await join(U(1), token)).toEqual({ status: 'pending', university: 'Demo University', via: null });
    expect(await membership(U(1))).toEqual(requested(ORGS.demoUniversity, 'pending'));
    expect((await db.query<Row>(`select count(*)::int as n from public.notifications where user_id = $1 and kind = 'university_request'`, [USERS.elena])).rows[0].n).toBeGreaterThan(0);
    expect(await join(U(2), token)).toEqual({ status: 'linked', university: 'Demo University', via: 'email_domain' });
    expect(await membership(U(2))).toEqual(linked(ORGS.demoUniversity, 'email_domain'));

    await setLink(USERS.elena, { action: 'save', auto_approve: true });
    expect(await join(U(1), token)).toEqual({ status: 'linked', university: 'Demo University', via: 'join_link' });
    expect(await membership(U(1))).toEqual(linked(ORGS.demoUniversity, 'join_link'));
    expect(await join(U(1), token)).toEqual({ status: 'already', university: 'Demo University', via: 'join_link' });
    // A student of another university moves, and leaving the first one is recorded.
    expect(await join(U(4), token)).toMatchObject({ status: 'linked', via: 'join_link' });
    expect(await membership(U(4))).toEqual(linked(ORGS.demoUniversity, 'join_link'));
    expect((await db.query<Row>(`select organization_id from public.audit_logs where action = 'university_membership_left' and subject_id = $1`, [U(4)])).rows)
      .toEqual([{ organization_id: ORGS.tecDemo }]);
    expect((await link(USERS.elena))?.joined).toBe(3);
  });

  it('keeps a refusal, and lets only students join', async () => {
    const token = await tokenOf();
    await rpc(db, U(3), 'sp_update_profile', { full_name: 'Persona 03', university_id: ORGS.demoUniversity });
    await rpc(db, USERS.elena, 'sp_decide_university_request', { organization_id: ORGS.demoUniversity, student_id: U(3), decision: 'reject' });
    expect(await join(U(3), token)).toEqual({ status: 'refused', university: 'Demo University', via: null });
    expect(await membership(U(3))).toEqual(requested(ORGS.demoUniversity, 'rejected'));
    await rpc(db, USERS.elena, 'sp_decide_university_request', { organization_id: ORGS.demoUniversity, student_id: U(3), decision: 'approve' });
    expect(await membership(U(3))).toEqual(linked(ORGS.demoUniversity, 'university'));

    for (const actor of [U(5), U(6), USERS.elena]) await expectError(join(actor, token), /join_students_only/);
    await expectError(join(null, token), /permission denied/); // anonymous callers cannot even call it
    for (const bad of ['', 'x', null, 7, `${token}x`]) await expectError(join(U(1), bad), /join_link_invalid/);
  });

  it('used before the profile is finished, it is kept when the profile is saved with that university', async () => {
    const token = await tokenOf();
    const finish = (id: string) => rpc(db, id, 'sp_complete_onboarding', { full_name: `Persona ${id.slice(-2)}`, career: 'Ingeniería', semester: 4, interests: [], skills: [], university_id: ORGS.demoUniversity });
    const before = (await link(USERS.elena))?.joined as number;
    await signUp(U(7), 'siete@gmail.com');
    await setLink(USERS.elena, { action: 'save', auto_approve: false });
    expect(await join(U(7), token)).toMatchObject({ status: 'pending' });
    await finish(U(7));
    expect(await membership(U(7))).toEqual(requested(ORGS.demoUniversity, 'pending'));
    expect((await db.query<Row>(`select count(*)::int as n from public.notifications where user_id = $1 and kind = 'university_request' and params->>'student' = 'Persona 07'`, [USERS.elena])).rows[0].n).toBe(1);

    await signUp(U(8), 'ocho@gmail.com');
    await setLink(USERS.elena, { action: 'save', auto_approve: true });
    expect(await join(U(8), token)).toMatchObject({ status: 'linked', via: 'join_link' });
    await finish(U(8));
    expect(await membership(U(8))).toEqual(linked(ORGS.demoUniversity, 'join_link'));
    expect((await link(USERS.elena))?.joined).toBe(before + 2); // both used the link
  });

  it('a new link replaces the old one at once; turning it off removes it; nothing logs the token', async () => {
    const old = await tokenOf();
    const rotated = await setLink(USERS.elena, { action: 'rotate' });
    const token = rotated.link.token as string;
    expect(token).not.toBe(old);
    expect(rotated.link.auto_approve).toBe(true);
    expect(await publicLink(old)).toBeNull();
    await expectError(join(U(1), old), /join_link_invalid/);
    expect(await publicLink(token)).not.toBeNull();

    expect((await setLink(USERS.elena, { action: 'disable' })).link).toBeNull();
    expect(await publicLink(token)).toBeNull();
    await expectError(setLink(USERS.elena, { action: 'rotate' }), /not_found/);
    expect((await setLink(USERS.elena, { action: 'disable' })).link).toBeNull(); // nothing to turn off: no error

    const audit = (await db.query<Row>(`select action, after from public.audit_logs where organization_id = $1 and action like 'university_join_link_%' and action <> 'university_join_link_used' order by created_at`, [ORGS.demoUniversity])).rows;
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['university_join_link_created', 'university_join_link_updated', 'university_join_link_rotated', 'university_join_link_disabled']));
    expect(JSON.stringify(audit)).not.toMatch(new RegExp(`${old}|${token}`));
  });

  it('keeps the table closed to the API and the token generator internal', async () => {
    for (const role of ['anon', 'authenticated']) {
      expect((await db.query<{ ok: boolean }>(`select has_table_privilege($1, 'public.university_join_links', 'select, insert, update, delete') as ok`, [role])).rows[0].ok).toBe(false);
      expect((await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.sp_new_join_token()', 'execute') as ok`, [role])).rows[0].ok).toBe(false);
    }
    expect((await db.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.sp_join_university(jsonb)', 'execute') as ok`)).rows[0].ok).toBe(false);
  });
});

describe('residual risks R-1, R-3 and R-5 (docs/SECURITY.md §6)', () => {
  const ID = (n: number) => `10000000-0000-4000-8000-0000000006${String(n).padStart(2, '0')}`;
  const signUp = (id: string, email: string, accountType: string, fullName: string) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);
  const memberRole = async (org: string, user: string) =>
    (await db.query<Row>('select member_role from public.organization_members where organization_id = $1 and user_id = $2', [org, user])).rows[0]?.member_role ?? null;
  const profileRole = async (user: string) => (await db.query<Row>('select role from public.profiles where id = $1', [user])).rows[0]?.role;
  const notices = async (user: string, kind: string) =>
    (await db.query<Row>('select params from public.notifications where user_id = $1 and kind = $2 order by created_at', [user, kind])).rows.map((r) => r.params as Json);

  it('R-1 · signing up never joins an organization; the invitation waits for an answer', async () => {
    await rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'r1.supervisora@test.invalid', member_role: 'supervisor' });
    await signUp(ID(1), 'r1.supervisora@test.invalid', 'company', 'Supervisora R1');
    expect(await profileRole(ID(1))).toBe('company');
    expect(await memberRole(ORGS.nova, ID(1))).toBeNull();
    // Old app versions still call this after sign-in: it accepts nothing.
    expect(await rpc<Json>(db, ID(1), 'sp_accept_invitations')).toEqual({ accepted: 0 });
    expect(await memberRole(ORGS.nova, ID(1))).toBeNull();

    const [invitation] = await rpc<Json[]>(db, ID(1), 'sp_my_invitations');
    expect(invitation).toMatchObject({ organization_id: ORGS.nova, organization_name: expect.any(String), organization_kind: 'company',
      member_role: 'supervisor', invited_by: expect.any(String), can_accept: true });
    // Nobody else can see or answer it.
    expect((await rpc<Json[]>(db, USERS.hector, 'sp_my_invitations')).map((i) => i.id)).not.toContain(invitation.id);
    await expectSpError(rpc(db, USERS.hector, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true }), 'not_found', '');

    expect(await rpc<Json>(db, ID(1), 'sp_respond_invitation', { invitation_id: invitation.id, accept: true })).toEqual({ status: 'accepted', organization_id: ORGS.nova });
    expect(await memberRole(ORGS.nova, ID(1))).toBe('supervisor');
    expect(await profileRole(ID(1))).toBe('supervisor');
    expect(await rpc<Json[]>(db, ID(1), 'sp_my_invitations')).toEqual([]);
    await expectSpError(rpc(db, ID(1), 'sp_respond_invitation', { invitation_id: invitation.id, accept: true }), 'not_found', '');
    expect(await notices(USERS.laura, 'invitation_accepted')).toContainEqual(expect.objectContaining({ person: 'Supervisora R1' }));
  });

  it('R-1 · a declined invitation attaches nobody, tells the inviter and can be sent again', async () => {
    await signUp(ID(2), 'r1.declina@test.invalid', 'company', 'Declina R1');
    await rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'r1.declina@test.invalid', member_role: 'manager' });
    // An account that could accept is told inside the platform.
    expect(await notices(ID(2), 'organization_invitation')).toEqual([expect.objectContaining({ role: 'manager', invited_by: expect.any(String) })]);
    const [invitation] = await rpc<Json[]>(db, ID(2), 'sp_my_invitations');
    expect(await rpc<Json>(db, ID(2), 'sp_respond_invitation', { invitation_id: invitation.id, accept: false })).toEqual({ status: 'declined' });
    expect(await memberRole(ORGS.nova, ID(2))).toBeNull();
    expect(await notices(USERS.laura, 'invitation_declined')).toContainEqual(expect.objectContaining({ person: 'Declina R1' }));
    const [{ status }] = (await db.query<Row>('select status from public.invitations where id = $1', [invitation.id])).rows;
    expect(status).toBe('declined');
    expect(await rpc<Json>(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email: 'r1.declina@test.invalid', member_role: 'manager' })).toEqual({ status: 'invited' });
  });

  it('R-1 · students never see staff invitations; members of another organization must leave first', async () => {
    // Earlier tests may have invited these addresses already.
    const invite = (email: string) => rpc(db, USERS.laura, 'sp_invite_member', { organization_id: ORGS.nova, email, member_role: 'supervisor' })
      .catch((e: Error) => { if (!/already_invited/.test(e.message)) throw e; });
    await invite('maria.torres@demo.skillpass.invalid');
    expect(await rpc<Json[]>(db, USERS.maria, 'sp_my_invitations')).toEqual([]);
    expect(await notices(USERS.maria, 'organization_invitation')).toEqual([]);

    await invite('hector.aguilar@demo.skillpass.invalid');
    const invitation = (await rpc<Json[]>(db, USERS.hector, 'sp_my_invitations')).find((i) => i.organization_id === ORGS.nova)!;
    expect(invitation.can_accept).toBe(false);
    await expectSpError(rpc(db, USERS.hector, 'sp_respond_invitation', { invitation_id: invitation.id, accept: true }), 'already_in_organization', '');
    expect(await memberRole(ORGS.nova, USERS.hector)).toBeNull();
    expect(await memberRole(ORGS.bajio, USERS.hector)).toBe('supervisor');
  });

  it('R-1 · a member may leave, except the last owner and a supervisor of an open challenge', async () => {
    await expectSpError(rpc(db, USERS.laura, 'sp_leave_organization', { organization_id: ORGS.nova }), 'leave_last_owner', '');
    await expectSpError(rpc(db, USERS.carlos, 'sp_leave_organization', { organization_id: ORGS.nova }), 'leave_supervises_challenges', '');
    await expectSpError(rpc(db, USERS.maria, 'sp_leave_organization', { organization_id: ORGS.nova }), 'not_found', '');

    expect(await rpc<Json>(db, ID(1), 'sp_leave_organization', { organization_id: ORGS.nova })).toEqual({ id: ORGS.nova });
    expect(await memberRole(ORGS.nova, ID(1))).toBeNull();
    const [audit] = (await db.query<Row>("select action, subject_id from public.audit_logs where action = 'member_left' order by created_at desc limit 1")).rows;
    expect(audit).toEqual({ action: 'member_left', subject_id: ID(1) });
  });

  it('R-1 · the new functions are callable only by signed-in users, the helpers by nobody', async () => {
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;
    for (const fn of ['public.sp_my_invitations(jsonb)', 'public.sp_respond_invitation(jsonb)', 'public.sp_leave_organization(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    for (const fn of ['public.sp_invitation_fits(text,text)', 'public.sp_publication_rank(text)', 'public.sp_tighten_credential_publication()', 'public.sp_guard_challenge_competencies()']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
  });

  it('R-3 · competencies freeze while the challenge has applications that were not withdrawn', async () => {
    const created = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto R-3 con competencias fijas' }));
    await rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: created.id, status: 'recruiting' });
    // Before anyone applies, competencies change freely.
    await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id: created.id, title: 'Reto R-3 con competencias fijas',
      competencies: [{ competency_id: COMP(5), required_level: 3 }, { competency_id: COMP(20), required_level: 4 }] }));
    const application = await rpc<Json>(db, USERS.jorge, 'sp_apply', { challenge_id: created.id, motivation: 'Quiero participar en el reto de competencias fijas.' });

    const save = (competencies: Json[], extra: Json = {}) =>
      rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ id: created.id, title: 'Reto R-3 con competencias fijas', competencies, ...extra }));
    const same = [{ competency_id: COMP(5), required_level: 3 }, { competency_id: COMP(20), required_level: 4 }];
    // Everything else still saves, with the same competencies.
    await save(same, { summary: 'Resumen actualizado después de la primera postulación.' });
    await expectSpError(save([...same, { competency_id: COMP(1), required_level: 3 }]), 'competencies_locked', 'competencies');
    await expectSpError(save([same[0]]), 'competencies_locked', 'competencies');
    await expectSpError(save([same[0], { competency_id: COMP(20), required_level: 5 }]), 'competencies_locked', 'competencies');
    const levels = (await db.query<Row>('select required_level from public.challenge_competencies where challenge_id = $1 order by required_level', [created.id])).rows;
    expect(levels).toEqual([{ required_level: 3 }, { required_level: 4 }]);

    // AINDEV may still correct them; once every application is withdrawn, the company can too.
    await rpc(db, USERS.admin, 'sp_save_challenge', challengeInput({ id: created.id, title: 'Reto R-3 con competencias fijas', competencies: same.slice(0, 1) }));
    await rpc(db, USERS.jorge, 'sp_withdraw_application', { application_id: application.id });
    await save(same);
  });

  it('R-5 · a stricter publication policy reaches credentials already issued, and never loosens them', async () => {
    const title = 'Reto R-5 que se vuelve confidencial';
    const created = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title }));
    await rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: created.id, status: 'recruiting' });
    const application = await rpc<Json>(db, USERS.camila, 'sp_apply', { challenge_id: created.id, motivation: 'Quiero aportar al reto que luego será confidencial.' });
    await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application.id, decision: 'accept' });
    const [{ id: deliverableId }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [created.id])).rows;
    const task = await rpc<Json>(db, USERS.camila, 'sp_save_task', { challenge_id: created.id, title: 'Diagnóstico inicial', deliverable_id: deliverableId });
    const evidence = await rpc<Json>(db, USERS.camila, 'sp_add_evidence', { challenge_id: created.id, title: 'Diagnóstico publicado', kind: 'link',
      url: 'https://example.com/diagnostico', task_id: task.id, deliverable_id: deliverableId });
    const vath = await rpc<Json>(db, USERS.camila, 'sp_save_vath', { challenge_id: created.id, activity_date: '2026-03-26', activity: 'Diagnóstico', description: 'Diagnóstico del proceso con el equipo de planta.', hours: 3, evidence_ids: [evidence.id] });
    const request = await rpc<Json>(db, USERS.camila, 'sp_submit_for_validation', { challenge_id: created.id });
    const done = await rpc<Json>(db, USERS.carlos, 'sp_complete_validation', {
      request_id: request.request_id, vath: [{ id: vath.id, decision: 'verify' }], evidence: [{ id: evidence.id, decision: 'approve' }],
      competencies: [{ competency_id: COMP(5), level: 4 }, { competency_id: COMP(20), level: 3 }], issue_credential: true,
    });
    await rpc(db, USERS.camila, 'sp_set_evidence_visibility', { id: evidence.id, is_public: true });
    const publicView = async () => (await rpc<Json>(db, null, 'sp_public_credential', { code: done.credential_code })).credential;
    expect(await publicView()).toMatchObject({ confidential: false, challenge_title: title, public_evidence: [expect.objectContaining({ id: evidence.id })] });

    // The company tightens publication while the challenge is still running.
    await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id: created.id, title, publication_policy: 'summary_only' }));
    expect(await publicView()).toMatchObject({ confidential: false, challenge_title: title, public_evidence: [] });
    await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id: created.id, title, publication_policy: 'confidential', confidentiality: 'confidential' }));
    const masked = await publicView();
    expect(masked).toMatchObject({ confidential: true, challenge_title: null, organization_name: null, supervisor_name: null, public_evidence: [] });
    expect(JSON.stringify(masked)).not.toContain(title);
    expect((await notices(USERS.camila, 'credential_publication_tightened')).map((p) => p.code)).toEqual([done.credential_code, done.credential_code]);
    const audit = (await db.query<Row>("select before, after from public.audit_logs where action = 'credential_publication_tightened' and subject_id = $1 order by created_at", [USERS.camila])).rows;
    expect(audit.map((a) => [(a.before as Json).publication_policy, (a.after as Json).publication_policy])).toEqual([['public_allowed', 'summary_only'], ['summary_only', 'confidential']]);

    // Loosening the challenge again does not unmask what was issued under the stricter rule.
    await rpc(db, USERS.laura, 'sp_save_challenge', challengeInput({ id: created.id, title, publication_policy: 'public_allowed', confidentiality: 'public' }));
    expect((await publicView()).confidential).toBe(true);

    // The snapshot stays immutable otherwise: no loosening and no other change, even for the database owner.
    await expectError(db.query("update public.credentials set snapshot = jsonb_set(snapshot, '{publication_policy}', '\"public_allowed\"') where code = $1", [done.credential_code]), /credential_immutable/);
    await expectError(db.query("update public.credentials set snapshot = jsonb_set(jsonb_set(snapshot, '{publication_policy}', '\"confidential\"'), '{challenge_title}', '\"Otro\"') where code = 'SKP-2026-4A7C-91D2'"), /credential_immutable/);
  });
});

describe('download my data and delete my account (C11)', () => {
  const ID = (n: number) => `10000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}`;
  const signUp = (id: string, email: string, accountType: string, fullName: string) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);
  const profile = async (id: string) => (await db.query<Row>('select * from public.profiles where id = $1', [id])).rows[0] ?? null;
  const authUser = async (id: string) => (await db.query<Row>('select id from auth.users where id = $1', [id])).rows[0] ?? null;
  const can = async (role: string, fn: string) =>
    (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;

  it('exports everything about the caller, and only the caller', async () => {
    const data = await rpc<Json>(db, USERS.maria, 'sp_export_my_data');
    expect(data).toMatchObject({ format: 'skillpass-personal-data', version: 1, account: { id: USERS.maria, email: 'maria.torres@demo.skillpass.invalid' } });
    expect(data.profile).toMatchObject({ id: USERS.maria, full_name: expect.stringContaining('María') });
    for (const key of ['declared_skills', 'applications', 'participations', 'evidence', 'hours', 'validations', 'competency_assessments', 'credentials', 'audit_log']) {
      expect(data[key], key).toEqual(expect.any(Array));
    }
    expect(data.applications.length).toBeGreaterThan(0);
    expect(data.evidence.length).toBeGreaterThan(0);
    expect(data.credentials.map((c: Json) => c.code)).toContain('SKP-2026-4A7C-91D2');
    // Nothing that belongs to someone else: every evidence row and credential is hers.
    const own = (await db.query<Row>('select count(*)::int as n from public.evidence where student_id = $1', [USERS.maria])).rows[0].n;
    expect(data.evidence).toHaveLength(own as number);
    expect(JSON.stringify(data)).not.toContain('diego.ramirez');
    // Another person gets their own export.
    expect((await rpc<Json>(db, USERS.laura, 'sp_export_my_data')).account.id).toBe(USERS.laura);
  });

  it('only signed-in users may call the three RPCs; the internals stay closed', async () => {
    for (const fn of ['public.sp_export_my_data(jsonb)', 'public.sp_account_deletion_preview(jsonb)', 'public.sp_delete_my_account(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    for (const fn of ['public.sp_account_deletion_blockers(uuid)', 'public.sp_forget_account(uuid)', 'public.sp_on_auth_user_deleted()']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
    await expectError(rpc(db, null, 'sp_export_my_data'), /permission denied/);
  });

  it('lists what blocks a deletion, and the database enforces it', async () => {
    const blockers = async (id: string) => (await db.query<{ b: string[] }>('select public.sp_account_deletion_blockers($1) as b', [id])).rows[0].b;
    expect(await blockers(USERS.laura)).toEqual(expect.arrayContaining(['delete_demo_account', 'delete_last_owner']));
    expect(await blockers(USERS.carlos)).toEqual(expect.arrayContaining(['delete_supervises_challenges']));
    expect(await blockers(USERS.admin)).toEqual(expect.arrayContaining(['delete_admin_account']));
    const preview = await rpc<Json>(db, USERS.maria, 'sp_account_deletion_preview');
    expect(preview).toMatchObject({ blockers: ['delete_demo_account'], active_credentials: expect.any(Number), organizations: [] });
    await expectSpError(rpc(db, USERS.maria, 'sp_delete_my_account', { confirm: 'delete' }), 'delete_demo_account', '');
    await expectSpError(rpc(db, USERS.maria, 'sp_delete_my_account', {}), 'invalid_field', 'confirm');
    expect(await authUser(USERS.maria)).not.toBeNull();
  });

  it('deletes an account with no history completely and frees the e-mail address', async () => {
    await signUp(ID(1), 'c11.sin.historia@test.invalid', 'student', 'Sin Historia C11');
    expect(await rpc<Json>(db, ID(1), 'sp_delete_my_account', { confirm: 'delete' })).toEqual({ status: 'deleted' });
    expect(await authUser(ID(1))).toBeNull();
    expect(await profile(ID(1))).toBeNull();
    const [audit] = (await db.query<Row>("select actor_id, entity_id from public.audit_logs where action = 'account_deleted' and entity_id = $1", [ID(1)])).rows;
    expect(audit).toEqual({ actor_id: null, entity_id: ID(1) });
    await signUp(ID(2), 'c11.sin.historia@test.invalid', 'student', 'Otra persona C11');
    expect((await profile(ID(2)))?.full_name).toBe('Otra persona C11');
  });

  it('anonymizes an account with history: work stays with the challenge, the person and their credentials go', async () => {
    const student = ID(3);
    await signUp(student, 'c11.con.historia@test.invalid', 'student', 'Con Historia C11');
    // Onboarding done, with personal fields that must not survive the deletion.
    await db.query("update public.profiles set onboarding_completed = true, career = 'Ingeniería Industrial', semester = 6, headline = 'Titular personal', bio = 'Biografía personal' where id = $1", [student]);
    await db.query('insert into public.declared_skills(student_id, competency_id) values ($1, $2)', [student, COMP(5)]);
    await rpc(db, student, 'sp_update_privacy', { skillpass_public: true });
    // A finished challenge with a credential, and a second one still in progress.
    const issue = async (title: string) => {
      const created = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title }));
      await rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: created.id, status: 'recruiting' });
      const application = await rpc<Json>(db, student, 'sp_apply', { challenge_id: created.id, motivation: 'Quiero participar y aprender con el equipo de planta.' });
      await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application.id, decision: 'accept' });
      return created.id as string;
    };
    const done = await issue('Reto C11 terminado');
    const [{ id: deliverableId }] = (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [done])).rows;
    const task = await rpc<Json>(db, student, 'sp_save_task', { challenge_id: done, title: 'Diagnóstico', deliverable_id: deliverableId });
    const evidence = await rpc<Json>(db, student, 'sp_add_evidence', { challenge_id: done, title: 'Diagnóstico entregado', kind: 'link', url: 'https://example.com/c11', task_id: task.id, deliverable_id: deliverableId });
    const vath = await rpc<Json>(db, student, 'sp_save_vath', { challenge_id: done, activity_date: '2026-03-27', activity: 'Diagnóstico', description: 'Diagnóstico del proceso con el equipo.', hours: 2, evidence_ids: [evidence.id] });
    const request = await rpc<Json>(db, student, 'sp_submit_for_validation', { challenge_id: done });
    const validated = await rpc<Json>(db, USERS.carlos, 'sp_complete_validation', {
      request_id: request.request_id, vath: [{ id: vath.id, decision: 'verify' }], evidence: [{ id: evidence.id, decision: 'approve' }],
      competencies: [{ competency_id: COMP(5), level: 4 }, { competency_id: COMP(20), level: 3 }], issue_credential: true,
    });
    expect((await rpc<Json>(db, null, 'sp_public_credential', { code: validated.credential_code })).credential).toBeTruthy();
    const ongoing = await issue('Reto C11 en curso');
    const draft = await rpc<Json>(db, student, 'sp_add_evidence', { challenge_id: ongoing, title: 'Borrador personal', kind: 'link', url: 'https://example.com/borrador',
      task_id: (await rpc<Json>(db, student, 'sp_save_task', { challenge_id: ongoing, title: 'Primer avance', deliverable_id:
        (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [ongoing])).rows[0].id })).id,
      deliverable_id: (await db.query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1', [ongoing])).rows[0].id });

    const preview = await rpc<Json>(db, student, 'sp_account_deletion_preview');
    expect(preview).toMatchObject({ blockers: [], active_credentials: 1, active_participations: expect.any(Number) });
    expect(await rpc<Json>(db, student, 'sp_delete_my_account', { confirm: 'delete' })).toEqual({ status: 'deleted' });

    expect(await authUser(student)).toBeNull();
    const p = await profile(student);
    expect(p).toMatchObject({ full_name: 'Cuenta eliminada', headline: '', bio: '', career: '', semester: null, skillpass_public: false, open_to_opportunities: false });
    expect((await db.query<Row>('select count(*)::int as n from public.declared_skills where student_id = $1', [student])).rows[0].n).toBe(0);
    expect(p?.deleted_at).toBeTruthy();
    expect(p?.slug).toMatch(/^cuenta-eliminada-/);
    // A leftover access token can no longer act, nor read itself.
    expect(await rpc(db, student, 'sp_me')).toBeNull();
    await expectError(rpc(db, student, 'sp_update_privacy', { skillpass_public: true }), /profile_required/);
    // Credentials are revoked and no longer verifiable.
    const [credential] = (await db.query<Row>('select status, verification_enabled, revocation_reason from public.credentials where code = $1', [validated.credential_code])).rows;
    expect(credential).toMatchObject({ status: 'revoked', verification_enabled: false });
    expect(await rpc(db, null, 'sp_public_credential', { code: validated.credential_code })).toBeNull();
    // Validated work stays with its challenge; the draft and the open participation go.
    expect((await db.query<Row>('select status from public.evidence where id = $1', [evidence.id])).rows[0]).toEqual({ status: 'approved' });
    expect((await db.query<Row>('select id from public.evidence where id = $1', [draft.id])).rows).toEqual([]);
    expect((await db.query<Row>("select status from public.assignments where student_id = $1 and challenge_id = $2", [student, ongoing])).rows[0]).toEqual({ status: 'withdrawn' });
    const motivations = (await db.query<Row>('select distinct motivation from public.applications where student_id = $1', [student])).rows;
    expect(motivations).toEqual([{ motivation: 'Eliminado a petición de su titular.' }]);
    // The company of the ongoing challenge is told.
    const told = (await db.query<Row>("select params from public.notifications where user_id = $1 and kind = 'participant_left'", [USERS.laura])).rows;
    expect(told).toContainEqual({ params: { challenge: 'Reto C11 en curso' } });
    expect((await db.query<Row>('select count(*)::int as n from public.notifications where user_id = $1', [student])).rows[0].n).toBe(0);
    const [audit] = (await db.query<Row>("select subject_id from public.audit_logs where action = 'account_anonymized' and entity_id = $1", [student])).rows;
    expect(audit).toEqual({ subject_id: student });
  });

  it('deleting an Auth user from the dashboard forgets the account the same way', async () => {
    const owner = ID(4);
    await signUp(owner, 'c11.empresa@test.invalid', 'company', 'Empresa C11');
    await rpc(db, owner, 'sp_complete_onboarding', { full_name: 'Empresa C11', organization_name: 'Empresa temporal C11', website: 'https://c11.example' });
    const [{ organization_id: org }] = (await db.query<Row>('select organization_id from public.organization_members where user_id = $1', [owner])).rows;
    await db.query('delete from auth.users where id = $1', [owner]);
    expect(await authUser(owner)).toBeNull();
    expect((await db.query<Row>('select count(*)::int as n from public.organization_members where user_id = $1', [owner])).rows[0].n).toBe(0);
    const p = await profile(owner);
    // With history (the audit log names the account) it stays as an anonymous record; otherwise it is gone.
    if (p) expect(p).toMatchObject({ full_name: 'Cuenta eliminada' });
    // The organization it left empty goes too when nothing else refers to it.
    const orgRow = (await db.query<Row>('select id from public.organizations where id = $1', [org])).rows[0];
    if (orgRow) expect((await db.query<Row>('select count(*)::int as n from public.audit_logs where organization_id = $1', [org])).rows[0].n).toBeGreaterThan(0);
  });
});

describe('hours certificate and university pilot board (C10)', () => {
  const CERT = /^CST-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/;
  let mariaCode = '';
  let andresCode = '';
  const publicCert = (code: string) => rpc<Json>(db, null, 'sp_public_hour_certificate', { code });

  it('a student issues a certificate from their active, publicly verifiable credentials, and anyone verifies it by code', async () => {
    const issued = await rpc<Json>(db, USERS.maria, 'sp_issue_hour_certificate');
    expect(issued).toMatchObject({ code: expect.stringMatching(CERT), existing: false });
    mariaCode = issued.code;
    // Nothing changed: the same certificate comes back instead of a duplicate.
    expect(await rpc<Json>(db, USERS.maria, 'sp_issue_hour_certificate')).toEqual({ code: mariaCode, existing: true });

    const pub = await publicCert(mariaCode.toLowerCase());
    const [{ hours }] = (await db.query<Row>(`select coalesce(sum((snapshot->>'verified_hours')::numeric), 0)::float as hours from public.credentials
      where student_id = $1 and status = 'active' and verification_enabled`, [USERS.maria])).rows;
    expect(pub).toMatchObject({ code: mariaCode, status: 'active', verification: { status: 'valid' } });
    expect(pub.certificate).toMatchObject({ student_name: expect.stringContaining('María'), university: expect.any(String), issuer: 'SkillPass · AINDEV' });
    expect(Number(pub.certificate.total_hours)).toBe(hours);
    expect(pub.certificate.credentials.map((c: Json) => c.code)).toContain('SKP-2026-4A7C-91D2');
    expect(pub.certificate.credentials[0]).not.toHaveProperty('public_evidence');
    expect(Object.values(pub.credentials_now)).toEqual(expect.arrayContaining(['valid']));
    expect(await publicCert('CST-2026-0000-0000')).toBeNull();
    expect(await publicCert('SKP-2026-4A7C-91D2')).toBeNull();

    const list = await rpc<Json>(db, USERS.maria, 'sp_my_hour_certificates');
    expect(list.certificates).toEqual([expect.objectContaining({ code: mariaCode, status: 'active' })]);
    expect(list.preview.credentials.length).toBeGreaterThan(0);
  });

  it('only students with something to certify may issue one; confidential challenges stay masked', async () => {
    await expectError(rpc(db, USERS.laura, 'sp_issue_hour_certificate'), /forbidden/);
    expect(await rpc(db, USERS.laura, 'sp_my_hour_certificates')).toBeNull();
    const fresh = '10000000-0000-4000-8000-000000000401';
    await db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [fresh, 'c10.sin.credenciales@test.invalid', JSON.stringify({ full_name: 'Sin Credenciales C10', account_type: 'student' })]);
    await expectSpError(rpc(db, fresh, 'sp_issue_hour_certificate'), 'certificate_no_credentials', '');
    // Andrés holds the confidential credential of the H-3 test.
    const andres = await rpc<Json>(db, USERS.andres, 'sp_issue_hour_certificate');
    andresCode = andres.code;
    const cert = (await publicCert(andres.code)).certificate;
    expect(cert.credentials.some((c: Json) => c.confidential && c.challenge_title === null && c.organization_name === null)).toBe(true);
    expect(JSON.stringify(cert)).not.toMatch(/Reto confidencial|Carlos/);
  });

  it('a credential later hidden or revoked makes the certificate read as outdated', async () => {
    // Andrés holds two credentials: the seeded one and the confidential one.
    const [{ id }] = (await db.query<Row>("select id from public.credentials where code = 'SKP-2026-E05B-3D68'")).rows;
    await rpc(db, USERS.andres, 'sp_set_credential_verification', { credential_id: id, enabled: false });
    let pub = await publicCert(andresCode);
    expect(pub.verification.status).toBe('outdated');
    expect(pub.credentials_now['SKP-2026-E05B-3D68']).toBe('hidden');
    // A new certificate leaves the hidden credential out.
    const again = await rpc<Json>(db, USERS.andres, 'sp_issue_hour_certificate');
    expect(again.code).not.toBe(andresCode);
    expect((await publicCert(again.code)).certificate.credentials.map((c: Json) => c.code)).not.toContain('SKP-2026-E05B-3D68');
    await rpc(db, USERS.andres, 'sp_set_credential_verification', { credential_id: id, enabled: true });
    pub = await publicCert(andresCode);
    expect(pub.verification.status).toBe('valid');
    // Revocation by AINDEV also shows.
    await rpc(db, USERS.admin, 'sp_revoke_credential', { credential_id: id, reason: 'Prueba de constancia desactualizada.' });
    pub = await publicCert(andresCode);
    expect(pub).toMatchObject({ status: 'active', verification: { status: 'outdated' } });
    expect(pub.credentials_now['SKP-2026-E05B-3D68']).toBe('revoked');
  });

  it('certificates are read-only records for the holder, their university staff and AINDEV', async () => {
    const seen = async (actor: string) => (await sql<{ code: string }>(db, actor, 'select code from public.hour_certificates where code = $1', [mariaCode])).map((r) => r.code);
    expect(await seen(USERS.maria)).toEqual([mariaCode]);
    expect(await seen(USERS.elena)).toEqual([mariaCode]);
    expect(await seen(USERS.admin)).toEqual([mariaCode]);
    expect(await seen(USERS.laura)).toEqual([]);
    expect(await seen(USERS.diego)).toEqual([]);
    await expectError(sql(db, null, 'select * from public.hour_certificates'), /permission denied/);
    await expectError(sql(db, USERS.maria, "update public.hour_certificates set status = 'revoked' where code = $1", [mariaCode]), /permission denied/);
    await expectError(db.query("update public.hour_certificates set snapshot = '{}'::jsonb where code = $1", [mariaCode]), /certificate_immutable/);
    await expectError(db.query('delete from public.hour_certificates where code = $1', [mariaCode]), /certificate_immutable/);
    const can = async (role: string, fn: string) =>
      (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;
    expect(await can('anon', 'public.sp_public_hour_certificate(jsonb)')).toBe(true);
    for (const fn of ['public.sp_issue_hour_certificate(jsonb)', 'public.sp_my_hour_certificates(jsonb)', 'public.sp_university_pilot(jsonb)', 'public.sp_set_university_hours_goal(jsonb)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    for (const fn of ['public.sp_certificate_snapshot(uuid)', 'public.sp_new_certificate_code()', 'public.sp_guard_hour_certificate()', 'public.sp_certificate_is_current(uuid)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: false });
    }
  });

  it('the pilot board shows the university staff its funnel, weeks, attention items and students', async () => {
    const board = await rpc<Json>(db, USERS.elena, 'sp_university_pilot');
    const [{ n: linked }] = (await db.query<Row>("select count(*)::int as n from public.profiles where university_id = $1 and role = 'student' and deleted_at is null", [ORGS.demoUniversity])).rows;
    expect(board.organization).toMatchObject({ id: ORGS.demoUniversity, can_manage: true, hours_goal: null });
    const f = board.funnel;
    expect(f.linked).toBe(linked);
    expect(f.onboarded).toBeLessThanOrEqual(f.linked);
    expect(f.participating).toBeLessThanOrEqual(f.linked);
    expect(f.credentialed).toBeLessThanOrEqual(f.participating);
    expect(f.certified).toBeGreaterThanOrEqual(1);
    expect(board.weekly).toHaveLength(12);
    expect(board.attention).toMatchObject({ pending_requests: expect.any(Number), hours_waiting: expect.any(Number), validations_waiting: expect.any(Number),
      not_applied: expect.any(Number), stalled: expect.any(Number) });
    expect(board.goal).toBeNull();
    expect(board.students).toHaveLength(linked as number);
    const maria = board.students.find((s: Json) => s.id === USERS.maria);
    expect(maria).toMatchObject({ certificate: { code: expect.stringMatching(CERT) }, progress: null, status: expect.any(String) });
    // Totals only: no hours entry, evidence or activity of any student travels in the board.
    expect(JSON.stringify(board)).not.toMatch(/activity_date|storage_path|evidence/);
    expect(await rpc<Json>(db, USERS.laura, 'sp_university_pilot')).toEqual({ organization: null });
  });

  it('university managers set the hours goal; it drives the progress of each student', async () => {
    await expectError(rpc(db, USERS.laura, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: 480 }), /forbidden/);
    await expectError(rpc(db, USERS.maria, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: 480 }), /forbidden/);
    await expectSpError(rpc(db, USERS.elena, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: 0 }), 'invalid_field', 'hours_goal');
    await expectSpError(rpc(db, USERS.elena, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: 'mucho' }), 'invalid_field', 'hours_goal');
    expect(await rpc<Json>(db, USERS.elena, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: 40 })).toMatchObject({ hours_goal: 40 });
    const board = await rpc<Json>(db, USERS.elena, 'sp_university_pilot');
    expect(board.goal.hours).toBe(40);
    expect(board.goal.reached + board.goal.in_progress + board.goal.not_started).toBe(board.funnel.linked);
    for (const s of board.students) expect(s.progress).toBe(Math.min(100, Math.round(Number(s.verified_hours) * 100 / 40)));
    // A new certificate records the goal of the student's university.
    const issued = await rpc<Json>(db, USERS.maria, 'sp_issue_hour_certificate');
    expect(issued.existing).toBe(false);
    expect((await publicCert(issued.code)).certificate.hours_goal).toBe(40);
    await rpc(db, USERS.elena, 'sp_set_university_hours_goal', { organization_id: ORGS.demoUniversity, hours_goal: '' });
    expect((await rpc<Json>(db, USERS.elena, 'sp_university_pilot')).goal).toBeNull();
  });

  it('the board counts the certificates that still hold, and says when a student’s is outdated', async () => {
    const board = () => rpc<Json>(db, USERS.elena, 'sp_university_pilot');
    const ofMaria = (b: Json) => b.students.find((s: Json) => s.id === USERS.maria).certificate;
    // A second credential for her, on another of her assignments.
    await db.query(`insert into public.credentials(code, student_id, challenge_id, assignment_id, organization_id, request_id, issued_by, snapshot, is_demo)
      select 'SKP-2026-C0DE-0002', c.student_id, a.challenge_id, a.id, c.organization_id, c.request_id, c.issued_by, c.snapshot, true
      from public.credentials c join public.assignments a on a.student_id = c.student_id and not exists(select 1 from public.credentials x where x.assignment_id = a.id)
      where c.student_id = $1 and c.status = 'active' order by a.created_at limit 1`, [USERS.maria]);
    const credentials = (await db.query<{ id: string }>("select id from public.credentials where student_id = $1 and status = 'active' and verification_enabled order by issued_at", [USERS.maria])).rows;
    expect(credentials.length).toBe(2);
    const show = (id: string, enabled: boolean) => rpc(db, USERS.maria, 'sp_set_credential_verification', { credential_id: id, enabled });
    const last = credentials[credentials.length - 1].id;
    const { certified } = (await board()).funnel;
    expect(ofMaria(await board())).toMatchObject({ current: true });

    // Without any certificate that holds she is no longer counted; verification says "outdated" as well.
    for (const c of credentials) await show(c.id, false);
    let now = await board();
    expect(now.funnel.certified).toBe(certified - 1);
    expect(ofMaria(now)).toMatchObject({ current: false });
    expect((await publicCert(ofMaria(now).code)).verification.status).toBe('outdated');

    // An older certificate that holds (hers list the first credential only) comes before a newer one that does not.
    for (const c of credentials) await show(c.id, true);
    const newer = await rpc<Json>(db, USERS.maria, 'sp_issue_hour_certificate');
    expect(newer.existing).toBe(false);
    expect(ofMaria(await board())).toMatchObject({ code: newer.code, current: true });
    await show(last, false);
    now = await board();
    expect(ofMaria(now)).toMatchObject({ current: true });
    expect(ofMaria(now).code).not.toBe(newer.code);
    expect(now.funnel.certified).toBe(certified);
    await show(last, true);
  });

  it('deleting the account revokes its certificates, and their page keeps nothing about the person', async () => {
    const issued = await rpc<Json>(db, USERS.valeria, 'sp_issue_hour_certificate');
    const before = await publicCert(issued.code);
    expect(before.verification.status).toBe('valid');
    await db.query('delete from auth.users where id = $1', [USERS.valeria]);
    const pub = await publicCert(issued.code);
    expect(pub).toEqual({
      code: issued.code, status: 'revoked', issued_at: before.issued_at, revoked_at: expect.any(String), is_demo: true,
      certificate: null, credentials_now: {}, verification: { status: 'revoked', checked_at: expect.any(String) },
    });
  });
});

describe('error log and health check (B6)', () => {
  const GATE = 'error-log-gate-for-tests';
  const FP = (n: number) => n.toString(16).padStart(64, 'c');
  const setGate = (token: string | null) => token === null
    ? db.query("delete from public.platform_settings where key = 'rate_limit_gate'")
    : db.query(`insert into public.platform_settings(key, value) values ('rate_limit_gate', to_jsonb(encode(sha256(convert_to($1, 'UTF8')), 'hex')))
                on conflict (key) do update set value = excluded.value`, [token]);
  const report = (extra: Json = {}, gate: unknown = GATE, actor: string | null = null) => rpc<Json>(db, actor, 'sp_report_app_error',
    { gate, fingerprint: FP(1), source: 'render', route: '/verify/[code]', name: 'TypeError', message: 'x is undefined', ...extra });
  const view = (p: Json = {}) => rpc<Json>(db, USERS.admin, 'sp_admin_app_errors', p);
  const resolve = (p: Json, actor: string = USERS.admin) => rpc<Json>(db, actor, 'sp_admin_resolve_app_error', p);
  const notices = async () => (await db.query<{ n: number }>("select count(*)::int as n from public.notifications where kind = 'app_error'")).rows[0].n;
  const can = async (role: string, fn: string) =>
    (await db.query<{ ok: boolean }>('select has_function_privilege($1, $2, \'execute\') as ok', [role, fn])).rows[0].ok;
  const reset = async () => {
    await db.query('delete from public.app_errors');
    await db.query("delete from public.platform_settings where key = 'app_error_notice_at'");
    await db.query("delete from public.notifications where kind = 'app_error'");
  };

  beforeAll(async () => { await setGate(GATE); await reset(); });
  afterAll(async () => { await setGate(null); await reset(); });

  it('answers the health check for anyone, with nothing else', async () => {
    expect(await rpc(db, null, 'sp_health')).toEqual({ ok: true });
    expect(await rpc(db, USERS.maria, 'sp_health')).toEqual({ ok: true });
  });

  it('records only what the server sends with its gate', async () => {
    await setGate(null);
    await expectError(report(), /sp:error_log_unavailable/);
    await setGate(GATE);
    for (const gate of ['wrong-token', '', 7, null]) await expectError(report({}, gate), /sp:error_log_unavailable/);
    await expectError(rpc(db, null, 'sp_record_app_error', { fingerprint: FP(1), source: 'render' }), /permission denied/);
    await expectError(rpc(db, USERS.admin, 'sp_record_app_error', { fingerprint: FP(1), source: 'render' }), /permission denied/);
    expect((await db.query('select 1 from public.app_errors')).rows).toEqual([]);
  });

  it('groups reports by fingerprint, keeps the latest example and counts them per hour', async () => {
    const first = await report({ digest: 'd1', path: '/verify/SKP-2026-AAAA-BBBB', release: 'abc1234' });
    expect(first).toMatchObject({ new: true, reopened: false });
    const again = await report({ digest: 'd2', count: 3, browser: 'Chrome 131 · Android' }, GATE, USERS.maria);
    expect(again).toMatchObject({ id: first.id, new: false, reopened: false });
    const [row] = (await db.query<Row>('select occurrences, digest, path, browser, release from public.app_errors where id = $1', [first.id])).rows;
    expect(row).toEqual({ occurrences: 4, digest: 'd2', path: '/verify/SKP-2026-AAAA-BBBB', browser: 'Chrome 131 · Android', release: 'abc1234' });
    expect((await db.query<Row>('select hits from public.app_error_hours where error_id = $1', [first.id])).rows).toEqual([{ hits: 4 }]);
  });

  it('validates what it stores and cuts long fields instead of refusing them', async () => {
    const bad: [Json, string][] = [
      [{ fingerprint: 'abc' }, 'fingerprint'], [{ fingerprint: FP(2).toUpperCase() }, 'fingerprint'], [{ fingerprint: null }, 'fingerprint'],
      [{ source: 'sql' }, 'source'], [{ source: null }, 'source'],
      [{ count: 0 }, 'count'], [{ count: 10001 }, 'count'], [{ count: '2' }, 'count'], [{ count: 1.5 }, 'count'],
    ];
    for (const [extra, field] of bad) await expectSpError(report(extra), 'invalid_data', field);
    const long = await report({ fingerprint: FP(3), name: 'RangeError', message: 'm'.repeat(5000), stack: 's'.repeat(9000), route: 'r'.repeat(500) });
    const [row] = (await db.query<Row>(
      'select char_length(message) as m, char_length(stack) as s, char_length(route) as r from public.app_errors where id = $1', [long.id])).rows;
    expect(row).toEqual({ m: 600, s: 4000, r: 200 });
  });

  it('shows AINDEV the log and lets an admin search, resolve and reopen it', async () => {
    for (const actor of [USERS.maria, USERS.elena, USERS.laura, USERS.carlos]) {
      await expectError(rpc(db, actor, 'sp_admin_app_errors'), /sp:admin_only/);
      await expectError(resolve({ all: true }, actor), /sp:admin_only/);
    }
    await expectError(rpc(db, null, 'sp_admin_app_errors'), /permission denied/);
    const open = await view();
    expect(open.summary).toMatchObject({ open: 2, resolved: 0, new_7d: 2, occurrences_24h: 5 });
    expect(open.hourly).toHaveLength(24);
    expect(open.hourly.at(-1).hits).toBe(5);
    const target = open.errors.find((e: Json) => e.name === 'TypeError');
    expect(target).toMatchObject({ source: 'render', route: '/verify/[code]', occurrences: 4, hits_24h: 4, digest: 'd2', resolved_at: null });
    expect((await view({ q: 'd2' })).errors.map((e: Json) => e.id)).toEqual([target.id]);
    expect((await view({ q: 'X IS undefined' })).errors.map((e: Json) => e.id)).toEqual([target.id]);
    expect((await view({ q: 'nothing like this' })).errors).toEqual([]);
    await expectSpError(view({ status: 'nope' }), 'invalid_field', 'status');
    for (const limit of [-1, 101, '5', 2.5]) await expectSpError(view({ limit }), 'invalid_field', 'limit');
    expect(await view({ limit: 0 })).toMatchObject({ summary: { open: 2 }, errors: [] });
    expect((await view({ limit: 1 })).errors).toHaveLength(1);

    expect(await resolve({ id: target.id })).toEqual({ id: target.id, resolved: true });
    expect((await view()).errors.map((e: Json) => e.id)).not.toContain(target.id);
    expect((await view({ status: 'resolved' })).errors).toMatchObject([{ id: target.id, resolved_by: 'Equipo AINDEV (DEMO)' }]);
    expect((await view({ status: 'all' })).errors).toHaveLength(2);
    expect((await db.query<Row>("select action, actor_id from public.audit_logs where entity_type = 'app_error' and entity_id = $1", [target.id])).rows)
      .toEqual([{ action: 'app_error_resolved', actor_id: USERS.admin }]);
    await expectSpError(resolve({ id: 'nope' }), 'invalid_field', 'id');
    await expectSpError(resolve({ id: target.id, resolved: 'no' }), 'invalid_field', 'resolved');
    await expectSpError(resolve({ id: '00000000-0000-4000-8000-000000000000' }), 'not_found', '');

    // It happens again: open once more, flagged as back.
    expect(await report()).toMatchObject({ id: target.id, new: false, reopened: true });
    expect((await view()).errors.find((e: Json) => e.id === target.id)).toMatchObject({ resolved_at: null, resolved_by: null });
    expect((await view()).errors.find((e: Json) => e.id === target.id).reopened_at).not.toBeNull();

    expect(await resolve({ all: true })).toEqual({ resolved: 2 });
    expect((await view()).summary).toMatchObject({ open: 0, resolved: 2 });
    expect(await resolve({ id: target.id, resolved: false })).toEqual({ id: target.id, resolved: false });
    expect((await view()).errors.map((e: Json) => e.id)).toEqual([target.id]);
    await expectSpError(resolve({ all: true, resolved: false }), 'invalid_field', 'all');
  });

  it('tells the admins about new and returning errors at most every 30 minutes, by e-mail too once it is on', async () => {
    await reset();
    const admins = (await db.query<{ id: string }>("select id from public.profiles where role = 'admin' and deleted_at is null")).rows.map((r) => r.id);
    expect(admins).toContain(USERS.admin);
    await report({ fingerprint: FP(10) });
    expect(await notices()).toBe(admins.length);
    const [notice] = (await db.query<Row>("select params, link from public.notifications where kind = 'app_error' and user_id = $1", [USERS.admin])).rows;
    expect(notice).toEqual({ params: { name: 'TypeError', route: '/verify/[code]' }, link: '/admin/errors' });
    await report({ fingerprint: FP(11), name: '', route: '' });
    expect(await notices()).toBe(admins.length);

    await db.query("update public.platform_settings set value = to_jsonb(now() - interval '31 minutes') where key = 'app_error_notice_at'");
    await db.query(`insert into public.platform_settings(key, value) values ('email_gate', to_jsonb(encode(sha256(convert_to('mail-gate', 'UTF8')), 'hex')))
                    on conflict (key) do update set value = excluded.value`);
    try {
      await report({ fingerprint: FP(12), name: '', route: '' });
      expect(await notices()).toBe(admins.length * 2);
      const mails = (await db.query<Row>("select user_id, params, link from public.email_outbox where kind = 'app_error' order by user_id")).rows;
      expect(mails).toHaveLength(admins.length);
      expect(mails.find((m) => m.user_id === USERS.admin)).toMatchObject({ params: { name: 'Error', route: '/' }, link: '/admin/errors' });
    } finally {
      await db.query("delete from public.platform_settings where key = 'email_gate'");
      await db.query("delete from public.email_outbox where kind = 'app_error'");
    }
  });

  it('counts a flood of different errors in one group and forgets old ones', async () => {
    await reset();
    await db.query(`insert into public.app_errors(fingerprint, source, occurrences) select lpad(to_hex(g), 64, 'd'), 'client', 1 from generate_series(1, 60) g`);
    const flood = await report({ fingerprint: FP(20), message: 'detalle 1', stack: 'at x' });
    const overflow = async () => (await db.query<Row>('select fingerprint, name, message, stack, occurrences from public.app_errors where id = $1', [flood.id])).rows[0];
    expect(await overflow()).toMatchObject({ fingerprint: 'f'.repeat(64), name: 'TooManyErrors', stack: '', occurrences: 1 });
    expect((await overflow()).message).not.toContain('detalle');
    expect(await report({ fingerprint: FP(21), count: 2, message: 'detalle 2' })).toMatchObject({ id: flood.id, new: false });
    expect(await overflow()).toMatchObject({ occurrences: 3, name: 'TooManyErrors' });
    expect(await report({ fingerprint: FP(20) })).toMatchObject({ id: flood.id });

    await db.query("update public.app_errors set first_seen_at = now() - interval '200 days', last_seen_at = now() - interval '100 days' where fingerprint like 'ddd%'");
    await db.query(`insert into public.app_error_hours(error_id, hour, hits) values ($1, date_trunc('hour', now(), 'UTC') - interval '40 days', 5)`, [flood.id]);
    expect(await report({ fingerprint: FP(22) })).toMatchObject({ new: true });
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.app_errors where fingerprint like 'ddd%'")).rows[0].n).toBe(0);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.app_error_hours where hour < now() - interval '30 days'")).rows[0].n).toBe(0);
  });

  it('keeps the tables closed to the API and the recorder internal', async () => {
    for (const table of ['app_errors', 'app_error_hours']) {
      await expectError(sql(db, USERS.admin, `select * from public.${table}`), /permission denied/);
      await expectError(sql(db, null, `select * from public.${table}`), /permission denied/);
      await expectError(sql(db, USERS.admin, `delete from public.${table}`), /permission denied/);
    }
    expect({
      health: [await can('anon', 'public.sp_health(jsonb)'), await can('authenticated', 'public.sp_health(jsonb)')],
      report: [await can('anon', 'public.sp_report_app_error(jsonb)'), await can('authenticated', 'public.sp_report_app_error(jsonb)')],
      record: [await can('anon', 'public.sp_record_app_error(jsonb)'), await can('authenticated', 'public.sp_record_app_error(jsonb)')],
      view: [await can('anon', 'public.sp_admin_app_errors(jsonb)'), await can('authenticated', 'public.sp_admin_app_errors(jsonb)')],
      resolve: [await can('anon', 'public.sp_admin_resolve_app_error(jsonb)'), await can('authenticated', 'public.sp_admin_resolve_app_error(jsonb)')],
    }).toEqual({ health: [true, true], report: [true, true], record: [false, false], view: [false, true], resolve: [false, true] });
  });
});

describe('residual risks R-2, R-4 and R-6 (docs/SECURITY.md §6)', () => {
  const ID = (n: number) => `10000000-0000-4000-8000-0000000011${String(n).padStart(2, '0')}`;
  const E = (n: number) => `60000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const signUp = (id: string, email: string, accountType: string, fullName: string) =>
    db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
      [id, email, JSON.stringify({ full_name: fullName, account_type: accountType })]);
  const memberRole = async (org: string, user: string) =>
    (await db.query<Row>('select member_role from public.organization_members where organization_id = $1 and user_id = $2', [org, user])).rows[0]?.member_role ?? null;
  const profileRole = async (user: string) => (await db.query<Row>('select role from public.profiles where id = $1', [user])).rows[0]?.role;
  const fullName = async (user: string) => (await db.query<Row>('select full_name from public.profiles where id = $1', [user])).rows[0]?.full_name;
  const notices = async (user: string, kind: string) =>
    (await db.query<Row>('select params from public.notifications where user_id = $1 and kind = $2 order by created_at', [user, kind])).rows.map((r) => r.params as Json);
  const setRole = (actor: string, user: string, role: string, org: string = ORGS.nova) =>
    rpc<Json>(db, actor, 'sp_set_member_role', { organization_id: org, user_id: user, member_role: role });
  const can = async (role: string, fn: string) =>
    (await db.query<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [role, fn])).rows[0].v;

  beforeAll(async () => {
    // A manager and a supervisor of Nova, as if they had accepted their invitations.
    await signUp(ID(1), 'r2.gestora@test.invalid', 'company', 'Gestora R2');
    await signUp(ID(2), 'r2.supervisor@test.invalid', 'company', 'Supervisor R2');
    await db.query("insert into public.organization_members(organization_id, user_id, member_role) values ($1, $2, 'manager'), ($1, $3, 'supervisor')",
      [ORGS.nova, ID(1), ID(2)]);
    await db.query("update public.profiles set role = 'supervisor' where id = $1", [ID(2)]);
  });

  it('R-2 · an owner changes a member’s role; the account follows it and the person is told', async () => {
    expect(await setRole(USERS.laura, ID(1), 'supervisor')).toEqual({ id: ID(1), member_role: 'supervisor', changed: true });
    expect(await memberRole(ORGS.nova, ID(1))).toBe('supervisor');
    expect(await profileRole(ID(1))).toBe('supervisor');
    const [organization] = (await db.query<Row>('select name from public.organizations where id = $1', [ORGS.nova])).rows;
    expect(await notices(ID(1), 'member_role_changed')).toEqual([{ organization: organization.name, role: 'supervisor', by: await fullName(USERS.laura) }]);
    const [audit] = (await db.query<Row>("select before, after, subject_id, organization_id from public.audit_logs where action = 'member_role_changed' order by created_at desc limit 1")).rows;
    expect(audit).toEqual({ before: { member_role: 'manager' }, after: { member_role: 'supervisor' }, subject_id: ID(1), organization_id: ORGS.nova });

    expect(await setRole(USERS.laura, ID(1), 'manager')).toEqual({ id: ID(1), member_role: 'manager', changed: true });
    expect(await profileRole(ID(1))).toBe('company');
    // Giving the role someone already has changes nothing and tells nobody.
    expect(await setRole(USERS.laura, ID(1), 'manager')).toEqual({ id: ID(1), member_role: 'manager', changed: false });
    expect(await notices(ID(1), 'member_role_changed')).toHaveLength(2);
  });

  it('R-2 · managers change everyone but owners; only an owner names or changes an owner', async () => {
    expect(await setRole(ID(1), ID(2), 'manager')).toMatchObject({ changed: true });
    expect(await profileRole(ID(2))).toBe('company');
    await expectError(setRole(ID(1), ID(2), 'owner'), /sp:forbidden/);
    await expectError(setRole(ID(1), USERS.laura, 'manager'), /sp:forbidden/);
    expect(await memberRole(ORGS.nova, ID(2))).toBe('manager');
    expect(await memberRole(ORGS.nova, USERS.laura)).toBe('owner');

    // With two owners, one may step the other down, and the manager can no longer touch the owner.
    await setRole(USERS.laura, ID(1), 'owner');
    await setRole(ID(1), USERS.laura, 'manager');
    expect(await memberRole(ORGS.nova, USERS.laura)).toBe('manager');
    await expectError(setRole(USERS.laura, ID(1), 'manager'), /sp:forbidden/);
    await setRole(ID(1), USERS.laura, 'owner');
    await setRole(USERS.laura, ID(1), 'manager');
    expect([await memberRole(ORGS.nova, USERS.laura), await memberRole(ORGS.nova, ID(1))]).toEqual(['owner', 'manager']);

    // Supervisors, other organizations, students and visitors change nothing.
    for (const actor of [USERS.carlos, USERS.mariana, USERS.maria, USERS.elena]) await expectError(setRole(actor, ID(2), 'supervisor'), /sp:forbidden/);
    await expectError(setRole(null as unknown as string, ID(2), 'supervisor'), /permission denied/);
    expect(await memberRole(ORGS.nova, ID(2))).toBe('manager');
  });

  it('R-2 · nobody changes their own role, an organization keeps an owner, and roles fit its kind', async () => {
    await expectSpError(setRole(USERS.laura, USERS.laura, 'manager'), 'own_member_role', '');
    await expectSpError(setRole(ID(1), ID(1), 'supervisor'), 'own_member_role', '');
    // AINDEV may change any organization's roles, never leaving it without an owner.
    await expectSpError(setRole(USERS.admin, USERS.mariana, 'manager', ORGS.bajio), 'last_owner', '');
    expect(await setRole(USERS.admin, USERS.hector, 'manager', ORGS.bajio)).toMatchObject({ changed: true });
    expect(await profileRole(USERS.hector)).toBe('company');
    await setRole(USERS.admin, USERS.hector, 'supervisor', ORGS.bajio);
    expect(await profileRole(USERS.hector)).toBe('supervisor');

    await expectSpError(setRole(USERS.laura, ID(2), 'staff'), 'invalid_field', 'member_role');
    await expectSpError(setRole(USERS.elena, USERS.laura, 'supervisor', ORGS.demoUniversity), 'invalid_field', 'member_role');
    await expectSpError(setRole(USERS.laura, USERS.maria, 'manager'), 'not_found', '');
  });

  it('R-2 · the role change is for signed-in users only', async () => {
    expect([await can('anon', 'public.sp_set_member_role(jsonb)'), await can('authenticated', 'public.sp_set_member_role(jsonb)')]).toEqual([false, true]);
  });

  it('R-4 · teammates see each other’s submitted work, never how it was reviewed', async () => {
    // As seeded: María's E1 and E2 were approved with a reviewer comment, E3 is her draft, Diego's E4 waits for review.
    const truth = new Map((await db.query<Row>('select id, status, review_comment, deliverable_id from public.evidence where id = any($1::uuid[])',
      [[E(1), E(2), E(3), E(4)]])).rows.map((r) => [r.id as string, r]));
    expect(truth.get(E(1))).toMatchObject({ status: 'approved' });
    expect(truth.get(E(3))).toMatchObject({ status: 'draft' });
    const comment = String(truth.get(E(1))!.review_comment);
    expect(comment).not.toBe('');

    // The row itself, with its review, is out of a teammate's reach.
    expect(await sql(db, USERS.diego, 'select id, status, review_comment from public.evidence where student_id = $1', [USERS.maria])).toEqual([]);
    expect(await sql(db, USERS.diego, 'select evidence_id from public.evidence_competencies where evidence_id = any($1::uuid[])', [[E(1), E(2)]])).toEqual([]);

    // The workspace still lists it, as submitted and without the review.
    const diego = await rpc<Json>(db, USERS.diego, 'sp_workspace', { challenge_id: CHALLENGE(1) });
    const teammates = diego.evidence.filter((e: Json) => e.student_id === USERS.maria);
    expect(teammates.map((e: Json) => e.id)).toEqual(expect.arrayContaining([E(1), E(2)]));
    expect(teammates.map((e: Json) => e.id)).not.toContain(E(3));
    for (const e of teammates) {
      expect(e).toMatchObject({ status: 'submitted', review_comment: '', reviewed_at: null, reviewed_by: null, is_public: false, review_hidden: true, is_mine: false });
      expect(e).not.toHaveProperty('storage_path');
    }
    expect(teammates.find((e: Json) => e.id === E(1))).toMatchObject({ has_file: true, title: expect.any(String), student_name: await fullName(USERS.maria) });
    expect(JSON.stringify(diego.evidence)).not.toContain(comment);
    expect(diego.evidence.find((e: Json) => e.id === E(4))).toMatchObject({ is_mine: true, status: truth.get(E(4))!.status });

    // The author and the reviewers still read the review.
    const maria = await rpc<Json>(db, USERS.maria, 'sp_workspace', { challenge_id: CHALLENGE(1) });
    expect(maria.evidence.find((e: Json) => e.id === E(1))).toMatchObject({ status: 'approved', review_comment: comment, is_mine: true });
    const carlos = await rpc<Json>(db, USERS.carlos, 'sp_workspace', { challenge_id: CHALLENGE(1) });
    expect(carlos.evidence.find((e: Json) => e.id === E(1))).toMatchObject({ status: 'approved', review_comment: comment });
    expect(carlos.evidence.find((e: Json) => e.id === E(1))).not.toHaveProperty('review_hidden');
    expect(carlos.evidence.map((e: Json) => e.id)).not.toContain(E(3));

    // A deliverable tells the team whether it has approved work, not whose or how much.
    const deliverable = truth.get(E(1))!.deliverable_id as string;
    expect(diego.deliverables.find((d: Json) => d.id === deliverable).evidence_approved).toBe(1);
    for (const d of diego.deliverables) expect([0, 1]).toContain(d.evidence_approved);
    const [{ n: approved }] = (await db.query<Row>("select count(*)::int as n from public.evidence where deliverable_id = $1 and status = 'approved'", [deliverable])).rows;
    expect(carlos.deliverables.find((d: Json) => d.id === deliverable).evidence_approved).toBe(approved);

    // Files still open for the team and the reviewers, and for nobody else.
    expect((await rpc<Json>(db, USERS.diego, 'sp_evidence_file', { evidence_id: E(1) }))?.storage_path).toMatch(/mapa-proceso-comercial\.pdf$/);
    expect((await rpc<Json>(db, USERS.carlos, 'sp_evidence_file', { evidence_id: E(4) }))?.storage_path).toBeTruthy();
    expect(await rpc(db, USERS.diego, 'sp_evidence_file', { evidence_id: E(3) })).toBeNull();
    for (const outsider of [USERS.hector, USERS.elena, USERS.jorge]) expect(await rpc(db, outsider, 'sp_evidence_file', { evidence_id: E(1) })).toBeNull();

    // The helpers give nothing to anyone outside the team, reviewers included (they read the rows).
    for (const actor of [USERS.hector, USERS.carlos, USERS.jorge]) {
      expect((await sql<{ j: Json }>(db, actor, 'select public.sp_team_evidence($1) as j', [CHALLENGE(1)]))[0].j).toEqual([]);
    }
    expect((await sql<{ j: Json }>(db, USERS.hector, 'select public.sp_team_deliverable_progress($1) as j', [CHALLENGE(1)]))[0].j).toEqual({});
    for (const fn of ['public.sp_team_evidence(uuid)', 'public.sp_team_deliverable_progress(uuid)', 'public.sp_can_read_evidence_object(text)']) {
      expect({ fn, anon: await can('anon', fn), authenticated: await can('authenticated', fn) }).toEqual({ fn, anon: false, authenticated: true });
    }
    expect([await can('anon', 'public.sp_can_open_evidence(uuid)'), await can('authenticated', 'public.sp_can_open_evidence(uuid)')]).toEqual([false, false]);
  });

  it('R-6 · a confidential challenge leaves the catalog once its call closes; the others stay', async () => {
    const confidential = await rpc<Json>(db, USERS.laura, 'sp_save_challenge',
      challengeInput({ title: 'Reto R-6 confidencial', confidentiality: 'confidential', publication_policy: 'confidential' }));
    const open = await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto R-6 abierto' }));
    for (const c of [confidential, open]) await rpc(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: c.id, status: 'recruiting' });
    const sees = async (actor: string, id: string) => (await sql<Row>(db, actor, 'select id from public.challenges where id = $1', [id])).length === 1;

    // While the call is open, every signed-in user finds both.
    expect(await sees(USERS.jorge, confidential.id)).toBe(true);
    expect((await rpc<Json>(db, USERS.jorge, 'sp_challenges', { q: 'Reto R-6' })).items.map((c: Json) => c.title).sort())
      .toEqual(['Reto R-6 abierto', 'Reto R-6 confidencial']);
    await db.query("insert into public.applications(challenge_id, student_id, motivation) values ($1, $2, 'Quiero aplicar lo que aprendí en clase.')",
      [confidential.id, USERS.sofia]);

    for (const status of ['active', 'under_review', 'completed']) {
      await db.query('update public.challenges set status = $2 where id = any($1::uuid[])', [[confidential.id, open.id], status]);
      for (const outsider of [USERS.jorge, USERS.hector, USERS.elena]) {
        expect({ status, outsider, confidential: await sees(outsider, confidential.id), open: await sees(outsider, open.id) })
          .toEqual({ status, outsider, confidential: false, open: true });
      }
      for (const insider of [USERS.laura, USERS.carlos, USERS.sofia, USERS.admin]) {
        expect({ status, insider, sees: await sees(insider, confidential.id) }).toEqual({ status, insider, sees: true });
      }
    }
    // Nothing of it reaches an outsider: not the detail, its competencies or its deliverables.
    expect(await rpc(db, USERS.jorge, 'sp_challenge', { id: confidential.id })).toBeNull();
    expect(await sql(db, USERS.jorge, 'select 1 from public.challenge_competencies where challenge_id = $1', [confidential.id])).toEqual([]);
    expect(await sql(db, USERS.jorge, 'select 1 from public.challenge_deliverables where challenge_id = $1', [confidential.id])).toEqual([]);
    expect(await rpc(db, USERS.sofia, 'sp_challenge', { id: confidential.id })).toMatchObject({ challenge: expect.objectContaining({ title: 'Reto R-6 confidencial' }) });
  });

  it('R-6 · the talent pool counts only credentials their holder keeps publicly verifiable', async () => {
    // An active, publicly verifiable credential of a student in the talent pool, and an owner of the company that issued it.
    const [credential] = (await db.query<Row>(`select cr.id, cr.student_id, cr.challenge_id, (cr.snapshot->>'verified_hours')::numeric as hours, m.user_id as issuer
      from public.credentials cr join public.profiles pr on pr.id = cr.student_id join public.challenges c on c.id = cr.challenge_id
      join public.organization_members m on m.organization_id = c.organization_id and m.member_role = 'owner'
      where cr.status = 'active' and cr.verification_enabled and pr.role = 'student' and pr.open_to_opportunities and pr.onboarding_completed
      order by cr.issued_at limit 1`)).rows;
    expect(credential).toBeDefined();
    const student = credential.student_id as string;
    const listed = async (actor: string, filters: Json = {}) => (await rpc<Json>(db, actor, 'sp_talent', filters)).items.find((t: Json) => t.id === student);
    const competencies = async () => (await db.query<{ id: string }>(`select distinct k->>'competency_id' as id from public.credentials cr,
      jsonb_array_elements(cr.snapshot->'competencies') k where cr.student_id = $1 and cr.status = 'active' and cr.verification_enabled order by 1`, [student])).rows.map((r) => r.id);
    const before = await listed(USERS.mariana);
    expect(before.credentials).toBeGreaterThan(0);
    // The company that issued it finds the student through its challenge.
    expect(await listed(credential.issuer as string, { challenge_id: credential.challenge_id })).toBeDefined();

    await rpc(db, student, 'sp_set_credential_verification', { credential_id: credential.id, enabled: false });
    try {
      const after = await listed(USERS.mariana);
      expect(after.credentials).toBe(before.credentials - 1);
      expect(Number(after.verified_vath)).toBeCloseTo(Number(before.verified_vath) - Number(credential.hours));
      expect(after.verified_competencies.map((c: Json) => c.id).sort()).toEqual(await competencies());
      // Nobody finds the student through it any more, not even the company that issued it.
      for (const actor of [credential.issuer as string, USERS.mariana, USERS.laura]) {
        expect(await listed(actor, { challenge_id: credential.challenge_id })).toBeUndefined();
      }
    } finally {
      await rpc(db, student, 'sp_set_credential_verification', { credential_id: credential.id, enabled: true });
    }
    expect((await listed(USERS.mariana)).credentials).toBe(before.credentials);
  });
});

/* docs/ENSAYO-GENERAL.md: what the rehearsal in production found in the database (migration 20261223000001). */
describe('general rehearsal findings (December 2026)', () => {
  const day = async (zone: string, offset = 0) =>
    (await db.query<{ d: string }>("select to_char((now() at time zone $1)::date + $2::int, 'YYYY-MM-DD') as d", [zone, offset])).rows[0].d;
  const activeAssignment = async () => (await db.query<{ id: string; student_id: string; challenge_id: string }>(`select a.id, a.student_id, a.challenge_id
    from public.assignments a join public.challenges c on c.id = a.challenge_id join public.profiles p on p.id = a.student_id
    where a.status = 'active' and c.status in ('active', 'under_review') and p.deleted_at is null order by a.created_at limit 1`)).rows[0];

  it('hours are dated by the day in Mexico, not by the day in UTC', async () => {
    const { student_id, challenge_id } = await activeAssignment();
    const save = (activity_date: string) => rpc<Json>(db, student_id, 'sp_save_vath', {
      challenge_id, activity_date, activity: `Fecha límite ${activity_date}`, hours: 0.25, description: 'Comprobación de la fecha más reciente que se acepta.',
    });
    // The country's first time zone to reach a new day decides, so nobody is refused the date on their own clock.
    for (const zone of ['America/Tijuana', 'America/Mexico_City', 'America/Cancun']) expect(await day(zone) <= await day('America/Cancun'), zone).toBe(true);
    await expect(save(await day('America/Cancun'))).resolves.toHaveProperty('id');
    await expectSpError(save(await day('America/Cancun', 1)), 'vath_future_date', 'activity_date');
    // From 6 p.m. in central Mexico, current_date is already tomorrow: no rule may go by it (the legal version allows a day more on purpose).
    const byServerDay = (await db.query<{ proname: string }>("select proname from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~* '\\mcurrent_date\\M' order by 1")).rows;
    expect(byServerDay.map((r) => r.proname)).toEqual(['sp_legal_version_ok']);
  });

  /**
   * The period a credential would carry, in days from today: for a project planned from `start` to `end`, someone accepted
   * on `joined`, late in the evening (already the next day in UTC), and verified `hours` on those days. Leaves no trace.
   */
  const period = async ({ start, end, joined, hours, voided = [] }: { start: number | null; end: number | null; joined: number; hours: number[]; voided?: number[] }) => {
    const undo = new Error('undo');
    let days: (number | null)[] = [];
    await db.transaction(async (tx) => {
      const today = "(now() at time zone 'America/Mexico_City')::date";
      const [{ id: challenge }] = (await tx.query<{ id: string }>(`select id from public.challenges c where status = 'active'
        and not exists(select 1 from public.assignments a where a.challenge_id = c.id and a.student_id = $1) limit 1`, [USERS.camila])).rows;
      await tx.query(`update public.challenges set start_date = ${today} + $2::int, end_date = ${today} + $3::int where id = $1`, [challenge, start, end]);
      const [{ id }] = (await tx.query<{ id: string }>(`insert into public.assignments(challenge_id, student_id, started_at)
        values ($1, $2, (${today} + $3::int + time '23:30') at time zone 'America/Mexico_City') returning id`, [challenge, USERS.camila, joined])).rows;
      for (const [day, verified] of [...hours.map((d) => [d, 2]), ...voided.map((d) => [d, 0])]) {
        await tx.query(`insert into public.vath_entries(challenge_id, assignment_id, student_id, activity_date, activity, description, submitted_hours, verified_hours, status)
          values ($1, $2, $3, ${today} + $4::int, 'Trabajo del periodo', 'Horas para comprobar el periodo.', 2, $5, $6)`, [challenge, id, USERS.camila, day, verified, verified ? 'verified' : 'adjusted']);
      }
      const [r] = (await tx.query<{ a: number | null; b: number | null }>(`select (s->>'start_date')::date - ${today} as a, (s->>'end_date')::date - ${today} as b
        from (select public.sp_build_credential_snapshot($1, $2) as s) x`, [id, USERS.carlos])).rows;
      days = [r.a, r.b];
      throw undo;
    }).catch((error: unknown) => { if (error !== undo) throw error; });
    return days;
  };

  it('a credential never says that the work ended on a day still to come', async () => {
    expect(await period({ start: -30, end: 45, joined: -30, hours: [-20, -1] })).toEqual([-30, 0]);
    expect(await period({ start: 3, end: 45, joined: -2, hours: [-1] })).toEqual([-1, 0]); // hours may come up to 14 days before the planned start
    expect(await period({ start: -30, end: -5, joined: -30, hours: [-20, -8] })).toEqual([-30, -5]);
  });

  it('a credential starts when the person did, not when the project was planned to', async () => {
    expect(await period({ start: -180, end: 45, joined: -7, hours: [-5, -1] })).toEqual([-7, 0]);
    expect(await period({ start: -30, end: 45, joined: -40, hours: [-20] })).toEqual([-30, 0]); // accepted before the project started
    expect(await period({ start: -30, end: 45, joined: -7, hours: [-10, -1], voided: [-25] })).toEqual([-10, 0]); // worked before being accepted; hours adjusted to none do not count
    // Joined after the planned end, or a project without dates: up to their last verified hours, never before the start.
    expect(await period({ start: -60, end: -30, joined: -7, hours: [-6, -2] })).toEqual([-7, -2]);
    expect(await period({ start: null, end: null, joined: -7, hours: [-6, -2] })).toEqual([-7, -2]);
  });
});

describe('the public page of a challenge (deep review, December 2026)', () => {
  const page = (id: string, actor: string | null = null) => rpc<Json | null>(db, actor, 'sp_public_challenge', { id });
  const setStatus = (id: string, status: string) => rpc<Json>(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: id, status });
  let id: string;

  beforeAll(async () => { id = (await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto que se comparte' }))).id; });

  it('shows an open call to anybody with the link, without anyone inside it', async () => {
    expect(await page(id)).toBeNull(); // a draft
    await setStatus(id, 'recruiting');
    const data = (await page(id))!;
    expect(data).toMatchObject({
      id, title: 'Reto que se comparte', open: true, closed: false, places_left: 2, modality: 'hybrid', duration_weeks: 4, compensation_type: 'stipend',
      organization: { name: 'Nova Manufacturing (DEMO)' }, deliverables: [{ title: 'Prototipo de checklist', due_date: '2026-11-30' }],
    });
    expect(data.competencies.map((c: Json) => c.id)).toEqual(expect.arrayContaining([COMP(5), COMP(20)]));
    // Who supervises it, who created it and the ids of the company stay inside.
    const text = JSON.stringify(data);
    for (const hidden of [USERS.carlos, USERS.laura, ORGS.nova, 'supervisor', 'created_by', 'Carlos']) expect(text).not.toContain(hidden);
    expect(await page(id, USERS.maria)).toEqual(data);
  });

  it('counts the places that are left', async () => {
    const { application_id: application } = await db.query<Row>('select 1').then(async () => {
      await rpc(db, USERS.maria, 'sp_apply', { challenge_id: id, motivation: 'Quiero participar en este reto de prueba.' });
      return { application_id: (await db.query<Row>('select id from public.applications where challenge_id = $1 and student_id = $2', [id, USERS.maria])).rows[0].id };
    });
    expect((await page(id))!.places_left).toBe(2);
    await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application, decision: 'accept' });
    expect((await page(id))!.places_left).toBe(1);
  });

  it('answers nothing for confidential, archived or unverified ones, and only the title once the call closed', async () => {
    await db.query("update public.challenges set confidentiality = 'confidential' where id = $1", [id]);
    expect(await page(id)).toBeNull();
    await db.query("update public.challenges set confidentiality = 'public' where id = $1", [id]);
    await db.query("update public.organizations set verification_status = 'pending' where id = $1", [ORGS.nova]);
    expect(await page(id)).toBeNull();
    await db.query("update public.organizations set verification_status = 'verified' where id = $1", [ORGS.nova]);
    await setStatus(id, 'active');
    expect(await page(id)).toEqual({ id, title: 'Reto que se comparte', is_demo: true, open: false, closed: true, organization: { name: 'Nova Manufacturing (DEMO)' } });
    await db.query("update public.challenges set status = 'archived' where id = $1", [id]);
    expect(await page(id)).toBeNull();
    expect(await page('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});

describe('how a challenge turned out (December 2026)', () => {
  const ask = (actor: string, id: string) => rpc<Json | null>(db, actor, 'sp_challenge_outcome', { challenge_id: id });
  const answer = (actor: string, id: string, input: Json = {}) => rpc<Json>(db, actor, 'sp_save_challenge_outcome', { challenge_id: id, useful: 'yes', ...input });
  const notices = async (kind: string, user: string) => (await db.query<Row>('select params, link from public.notifications where kind = $1 and user_id = $2 order by created_at', [kind, user])).rows;
  const setStatus = (id: string, status: string) => rpc<Json>(db, USERS.laura, 'sp_set_challenge_status', { challenge_id: id, status });
  let id: string;

  /** An open challenge of Nova with Jorge in the team. */
  async function challengeWithTeam(title: string) {
    const created = (await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title }))).id as string;
    await setStatus(created, 'recruiting');
    await rpc(db, USERS.jorge, 'sp_apply', { challenge_id: created, motivation: 'Quiero participar en este reto de prueba.' });
    const application = (await db.query<Row>('select id from public.applications where challenge_id = $1', [created])).rows[0].id;
    await rpc(db, USERS.laura, 'sp_decide_application', { application_id: application, decision: 'accept' });
    await setStatus(created, 'active');
    return created;
  }

  beforeAll(async () => { id = await challengeWithTeam('Reto que se cierra'); });

  it('before closing, the company sees who would be left without a credential', async () => {
    expect(await ask(USERS.laura, id)).toEqual({ company: true, closed: false, team: 1, can_answer: false, pending_validations: 0, without_credential: ['Jorge Lozano'], quote_allowed: true, answer: null });
    // Its supervisor too; a student, another company and a university, nothing.
    expect((await ask(USERS.carlos, id))!.team).toBe(1);
    for (const other of [USERS.jorge, USERS.maria, USERS.elena]) expect(await ask(other, id)).toBeNull();
    await expectError(answer(USERS.laura, id), /challenge_still_open/);
  });

  it('once it finishes it is over for who got no credential: not on the way to one, nor somebody who stopped', async () => {
    const other = await challengeWithTeam('Reto sin credencial');
    const board = async () => (await rpc<Json>(db, USERS.elena, 'sp_university_pilot')).students.find((x: Json) => x.id === USERS.jorge);
    const onTheWay = async () => (await rpc<Json>(db, USERS.jorge, 'sp_skillpass_me')).in_progress.map((x: Json) => x.challenge_id);
    expect(await onTheWay()).toEqual(expect.arrayContaining([id, other]));
    expect(await board()).toMatchObject({ status: 'active', stalled: true });
    await setStatus(other, 'completed');
    expect(await onTheWay()).toEqual([id]);
    await setStatus(id, 'under_review');
    expect((await board()).stalled).toBe(true); // the one that goes on
    await db.query("update public.challenges set status = 'completed' where id = $1", [id]);
    expect(await onTheWay()).toEqual([]);
    expect(await board()).toMatchObject({ status: 'completed', stalled: false });
    await db.query("update public.challenges set status = 'active' where id = $1", [id]);
    await db.query("update public.challenges set status = 'archived' where id = $1", [other]);
  });

  it('is answered by the company that closed it, and by nobody else', async () => {
    await setStatus(id, 'completed');
    expect((await rpc<Json[]>(db, USERS.laura, 'sp_outcomes_pending')).map((c) => c.id)).toEqual([id]);
    expect((await rpc<Json[]>(db, USERS.carlos, 'sp_outcomes_pending')).map((c) => c.id)).toEqual([id]);
    for (const other of [USERS.maria, USERS.elena, USERS.admin]) {
      expect(await rpc(db, other, 'sp_outcomes_pending')).toEqual([]);
      await expectError(answer(other, id), /forbidden/);
    }
    await expectError(rpc(db, null, 'sp_save_challenge_outcome', { challenge_id: id, useful: 'yes' }), /permission denied/);
    await expectError(answer(USERS.laura, id, { useful: 'maybe' }), /invalid_field:useful|invalid_field/);
    await expectError(answer(USERS.laura, id, { would_hire: 'yes, all of them' }), /invalid_field/);
    await expectError(answer(USERS.laura, id, { change_note: 'x'.repeat(401) }), /invalid_field/);
    // The table itself answers nobody.
    for (const user of [USERS.laura, USERS.admin, USERS.jorge]) await expectError(sql(db, user, 'select * from public.challenge_outcomes'), /permission denied/);
  });

  it('one tap is enough, and only a yes reaches who took part, once', async () => {
    const admins = (await notices('challenge_outcome_received', USERS.admin)).length;
    expect(await answer(USERS.laura, id, { useful: 'partly' })).toEqual({ challenge_id: id, first: true });
    expect((await ask(USERS.laura, id))!.answer).toMatchObject({ useful: 'partly', would_hire: null, would_repeat: null, change_note: '', quotable: false, answered_by: 'Laura Ríos' });
    expect(await rpc(db, USERS.laura, 'sp_outcomes_pending')).toEqual([]);
    expect(await notices('challenge_outcome_received', USERS.admin)).toHaveLength(admins + 1);
    expect(await notices('challenge_outcome', USERS.jorge)).toEqual([]);
    expect(await ask(USERS.jorge, id)).toBeNull();

    // Its supervisor corrects it: AINDEV already knows, and Jorge learns the good news.
    expect((await answer(USERS.carlos, id, { would_hire: 'no', would_repeat: 'yes', change_note: 'Cotizar nos toma un día.' })).first).toBe(false);
    await answer(USERS.laura, id, { useful: 'no' });
    await answer(USERS.laura, id, { would_hire: 'no', would_repeat: 'yes', change_note: 'Cotizar nos toma un día.' });
    expect(await notices('challenge_outcome_received', USERS.admin)).toHaveLength(admins + 1);
    expect(await notices('challenge_outcome', USERS.jorge)).toEqual([{ params: { organization: 'Nova Manufacturing (DEMO)', challenge: 'Reto que se cierra' }, link: `/workspace/${id}` }]);
    // Never whether they would be hired, nor a sentence that may not be quoted.
    expect(await ask(USERS.jorge, id)).toEqual({ useful: true, quote: null });
  });

  it('is only quoted with permission, a sentence and a challenge that is not confidential', async () => {
    const quotable = async () => (await ask(USERS.laura, id))!.answer.quotable;
    await answer(USERS.laura, id, { quotable: true });
    expect(await quotable()).toBe(false);
    await answer(USERS.laura, id, { useful: 'no', quotable: true, change_note: 'No lo usamos.' });
    expect(await quotable()).toBe(false);
    await answer(USERS.laura, id, { quotable: true, change_note: 'Cotizar nos toma un día.' });
    expect(await quotable()).toBe(true);
    expect(await ask(USERS.jorge, id)).toEqual({ useful: true, quote: 'Cotizar nos toma un día.' });
    await db.query("update public.challenges set confidentiality = 'confidential' where id = $1", [id]);
    expect((await ask(USERS.laura, id))!.quote_allowed).toBe(false);
    await answer(USERS.laura, id, { quotable: true, change_note: 'Cotizar nos toma un día.' });
    expect(await quotable()).toBe(false);
    await db.query("update public.challenges set confidentiality = 'public' where id = $1", [id]);
  });

  it('is personal data of whoever gave it, and nobody is quoted once their account is gone', async () => {
    const given = { useful: 'yes', would_hire: 'maybe', would_repeat: 'yes', change_note: 'Ahora lo revisamos cada lunes.', quotable: true };
    const exported = async (user: string) => (await rpc<Json>(db, user, 'sp_export_my_data')).challenge_outcomes as Json[];
    await answer(USERS.laura, id, given);
    expect((await ask(USERS.laura, id))!.answer).toMatchObject({ answered_by: 'Laura Ríos', mine: true });

    // A colleague corrects it, and from then on it is their name.
    const colleague = '10000000-0000-4000-8000-000000001225';
    await db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)', [colleague, 'cierre@test.invalid', JSON.stringify({ full_name: 'Gestora Cierre', account_type: 'company' })]);
    await db.query("insert into public.organization_members(organization_id, user_id, member_role) values ($1, $2, 'manager')", [ORGS.nova, colleague]);
    expect((await ask(colleague, id))!.answer).toMatchObject({ answered_by: 'Laura Ríos', mine: false });
    await answer(colleague, id, given);
    expect((await ask(USERS.laura, id))!.answer).toMatchObject({ answered_by: 'Gestora Cierre', mine: false, quotable: true });
    expect(await exported(colleague)).toEqual([{ challenge: 'Reto que se cierra', ...given, answered_at: expect.any(String), updated_at: expect.any(String) }]);
    expect((await exported(USERS.laura)).map((x) => x.challenge)).not.toContain('Reto que se cierra');
    expect(await exported(USERS.jorge)).toEqual([]);

    await rpc(db, colleague, 'sp_delete_my_account', { confirm: 'delete' });
    expect((await ask(USERS.laura, id))!.answer).toMatchObject({ useful: 'yes', change_note: given.change_note, answered_by: 'Cuenta eliminada', quotable: false });
    expect(await ask(USERS.jorge, id)).toEqual({ useful: true, quote: null });
  });

  it('asks nothing about a challenge that nobody took part in, nor after a month', async () => {
    const empty = (await rpc<Json>(db, USERS.laura, 'sp_save_challenge', challengeInput({ title: 'Reto sin equipo' }))).id;
    for (const status of ['recruiting', 'active', 'completed']) await setStatus(empty, status);
    expect(await rpc(db, USERS.laura, 'sp_outcomes_pending')).toEqual([]);
    await expectError(answer(USERS.laura, empty), /outcome_without_team/);
    const old = await challengeWithTeam('Reto de hace tiempo');
    await setStatus(old, 'completed');
    expect((await rpc<Json[]>(db, USERS.laura, 'sp_outcomes_pending')).map((c) => c.id)).toEqual([old]);
    // The log itself never changes: only here, to be a month ahead.
    await db.exec(`alter table public.audit_logs disable trigger user; update public.audit_logs set created_at = now() - interval '31 days' where challenge_id = '${old}'; alter table public.audit_logs enable trigger user;`);
    expect(await rpc(db, USERS.laura, 'sp_outcomes_pending')).toEqual([]);
    // It can still answer from the challenge.
    expect((await ask(USERS.laura, old))!.can_answer).toBe(true);
  });

  it('AINDEV reads every case and who has not answered; nobody else does', async () => {
    const data = await rpc<Json>(db, USERS.admin, 'sp_admin_outcomes');
    const { finished, answered, useful, hire } = data.summary;
    expect(data.items).toHaveLength(answered);
    expect(finished).toBe(answered + data.waiting.length);
    expect(useful).toBeGreaterThanOrEqual(1);
    expect(hire).toBe(data.items.filter((x: Json) => x.would_hire === 'yes').length);
    // The seed's: Nova's board of inventory, with its credentials in force (earlier tests revoke some); Bajío's routes, waiting.
    const { rows: [inForce] } = await db.query<Row>("select count(*)::int as n from public.credentials where challenge_id = $1 and status = 'active'", [CHALLENGE(2)]);
    expect(data.items.find((x: Json) => x.challenge_id === CHALLENGE(2))).toMatchObject({
      organization: 'Nova Manufacturing (DEMO)', useful: 'yes', would_hire: 'yes', would_repeat: 'yes', quotable: true, team: 2, credentials: inForce.n, answered_by: 'Laura Ríos',
    });
    expect(data.waiting.map((x: Json) => x.challenge_id)).toContain(CHALLENGE(5));
    expect((await rpc<Json>(db, USERS.admin, 'sp_admin_outcomes', { limit: 1, offset: 1 })).items).toEqual([data.items[1]]);
    for (const other of [USERS.laura, USERS.carlos, USERS.elena, USERS.maria]) await expectError(rpc(db, other, 'sp_admin_outcomes'), /admin_only/);
    // AINDEV reads the answer from the challenge too, without a form to answer for the company.
    expect(await ask(USERS.admin, CHALLENGE(2))).toMatchObject({ company: false, can_answer: false, answer: { useful: 'yes' } });
  });
});

describe('«Quiero entrevistar a …» (December 2026)', () => {
  const CODE = 'SKP-2026-4A7C-91D2';
  /** Another student with a credential in force, whoever is left after the earlier tests. */
  let other: { id: string; code: string; name: string };
  const page = (actor: string | null, input: Json) => rpc<Json | null>(db, actor, 'sp_public_interview', input);
  const ask = (actor: string, input: Json = {}) => rpc<Json>(db, actor, 'sp_request_interview', { code: CODE, kind: 'job', position: 'Analista de datos', ...input });
  const mine = async (actor: string) => (await rpc<Json>(db, actor, 'sp_interviews')).items as Json[];
  const one = async (actor: string, id: string) => (await mine(actor)).find((x) => x.id === id);
  const notices = async (kind: string, user: string) => (await db.query<Row>('select params, link from public.notifications where kind = $1 and user_id = $2 order by created_at', [kind, user])).rows;
  const newcomer = async (n: number, name: string) => {
    const id = `10000000-0000-4000-8000-0000000013${String(n).padStart(2, '0')}`;
    await db.query('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)', [id, `entrevistas${n}@test.invalid`, JSON.stringify({ full_name: `Dirección ${name}`, account_type: 'company' })]);
    const { organization_id: organization } = await rpc<Json>(db, id, 'sp_complete_onboarding', { full_name: `Dirección ${name}`, headline: 'Dirección', organization_name: name, industry: 'technology', location: 'Aguascalientes', website: 'https://nueva.example' });
    return { id, organization: organization as string };
  };
  const setStatus = (organization: string, status: string) => rpc(db, USERS.admin, 'sp_admin_set_org_status', { organization_id: organization, status });

  beforeAll(async () => {
    // Earlier tests change her settings and requests: here she starts as the seed left her.
    await db.query('update public.credentials set verification_enabled = true where code = $1', [CODE]);
    await db.query('update public.profiles set interviews_open = true, open_to_opportunities = false where id = $1', [USERS.maria]);
    await db.query("delete from public.interview_requests where id <> '90000000-0000-4000-8000-000000000001'");
    [other] = (await db.query<typeof other>(`select p.id, c.code, p.full_name as name from public.credentials c join public.profiles p on p.id = c.student_id
      where c.status = 'active' and c.verification_enabled and p.deleted_at is null and p.id <> $1 order by c.code limit 1`, [USERS.maria])).rows;
  });

  it('the button knows who opens it, and tells a visitor only the name the credential already shows', async () => {
    expect(await page(null, { code: CODE })).toEqual({ name: 'María Torres', is_demo: true, open: true, viewer: 'visitor', organization: null, request: null, can_ask: false });
    expect(await page(USERS.maria, { code: CODE })).toMatchObject({ viewer: 'self', can_ask: false });
    expect(await page(USERS.laura, { code: CODE })).toMatchObject({ viewer: 'company', organization: { name: 'Nova Manufacturing (DEMO)', status: 'verified' }, request: null, can_ask: true });
    // A supervisor works for the company and does not ask on its behalf; a university and AINDEV neither.
    expect(await page(USERS.carlos, { code: CODE })).toMatchObject({ viewer: 'member', can_ask: false });
    for (const who of [USERS.elena, USERS.admin, USERS.diego]) expect(await page(who, { code: CODE })).toMatchObject({ viewer: 'other', organization: null, can_ask: false });
    // No credential, no button: unknown, hidden or by somebody's identifier.
    expect(await page(null, { code: 'SKP-2026-0000-0000' })).toBeNull();
    expect(await page(null, { student_id: USERS.maria })).toBeNull();
    await db.query('update public.credentials set verification_enabled = false where code = $1', [CODE]);
    expect(await page(USERS.laura, { code: CODE })).toBeNull();
    await expectError(ask(USERS.laura), /interview_unavailable/);
    await db.query('update public.credentials set verification_enabled = true where code = $1', [CODE]);
  });

  it('only who runs a company asks, and only for somebody it can see', async () => {
    for (const who of [USERS.carlos, USERS.diego, USERS.elena, USERS.admin]) await expectError(ask(who), /interview_companies_only/);
    await expectSpError(ask(USERS.laura, { position: 'x' }), 'invalid_field', 'position');
    await expectSpError(ask(USERS.laura, { kind: 'date' }), 'invalid_field', 'kind');
    // By their profile: who took part in its challenges, or who chose to appear in the talent of verified companies.
    expect(await page(USERS.laura, { student_id: USERS.maria })).toMatchObject({ viewer: 'company', can_ask: true });
    expect(await page(USERS.mariana, { student_id: USERS.maria })).toBeNull();
    await db.query('update public.profiles set open_to_opportunities = true where id = $1', [USERS.maria]);
    expect(await page(USERS.mariana, { student_id: USERS.maria })).toMatchObject({ can_ask: true });
    await db.query('update public.profiles set open_to_opportunities = false where id = $1', [USERS.maria]);
  });

  it('the student decides, and only then does each one read the address of the other', async () => {
    const before = (await notices('interview_requested', USERS.maria)).length;
    const { id, status } = await ask(USERS.laura, { message: 'Tu tablero ya lo usamos.' });
    expect(status).toBe('sent');
    expect((await notices('interview_requested', USERS.maria)).slice(before)).toEqual([{ params: { organization: 'Nova Manufacturing (DEMO)', position: 'Analista de datos' }, link: '/interviews' }]);
    await expectError(ask(USERS.laura), /interview_already_asked/);
    await expectError(rpc(db, USERS.laura, 'sp_save_interview_result', { interview_id: id, result: 'hired' }), /interview_not_accepted/);

    expect(await one(USERS.maria, id)).toMatchObject({ status: 'sent', kind: 'job', message: 'Tu tablero ya lo usamos.', organization: { name: 'Nova Manufacturing (DEMO)', verified: true }, contact: { name: 'Laura Ríos', email: null } });
    expect(await one(USERS.laura, id)).toMatchObject({ student: { name: 'María Torres', email: null, credential: CODE } });
    expect(JSON.stringify(await mine(USERS.laura))).not.toContain('maria.torres@');

    // Nobody answers for her.
    for (const who of [USERS.laura, USERS.diego, USERS.admin]) await expectError(rpc(db, who, 'sp_decide_interview', { interview_id: id, decision: 'accept' }), /forbidden/);
    await rpc(db, USERS.maria, 'sp_decide_interview', { interview_id: id, decision: 'accept', note: 'Puedo el martes.' });
    await expectError(rpc(db, USERS.maria, 'sp_decide_interview', { interview_id: id, decision: 'decline' }), /interview_closed/);
    expect(await notices('interview_accepted', USERS.laura)).toEqual([{ params: { student: 'María Torres', position: 'Analista de datos' }, link: '/interviews' }]);
    expect(await one(USERS.laura, id)).toMatchObject({ status: 'accepted', note: 'Puedo el martes.', student: { email: 'maria.torres@demo.skillpass.invalid' } });
    expect((await one(USERS.maria, id))!.contact.email).toMatch(/@demo\.skillpass\.invalid$/);
    // Another company, a supervisor and a classmate see none of it.
    for (const who of [USERS.mariana, USERS.carlos, USERS.diego]) expect(await one(who, id)).toBeUndefined();
  });

  it('a student can report a request, and AINDEV reads which one', async () => {
    const { id } = (await mine(USERS.maria))[0];
    const report = (actor: string, entity: string) => rpc(db, actor, 'sp_report_incident', { entity_type: 'interview', entity_id: entity, category: 'suspected_fraud', description: 'Me pidieron un depósito para la entrevista.' });
    for (const who of [USERS.diego, USERS.laura]) await expectError(report(who, id), /forbidden/);
    await report(USERS.maria, id);
    expect((await db.query<Row>("select entity_id from public.incidents where entity_type = 'interview'")).rows).toEqual([{ entity_id: id }]);
  });

  it('either side says what came out of it, and AINDEV hears of a job once', async () => {
    const { id } = (await mine(USERS.maria))[0];
    const admins = (await notices('interview_hired', USERS.admin)).length;
    for (const who of [USERS.mariana, USERS.admin, USERS.carlos]) await expectError(rpc(db, who, 'sp_save_interview_result', { interview_id: id, result: 'hired' }), /forbidden/);
    await rpc(db, USERS.maria, 'sp_save_interview_result', { interview_id: id, result: 'hired' });
    await rpc(db, USERS.laura, 'sp_save_interview_result', { interview_id: id, result: 'hired' });
    expect((await notices('interview_hired', USERS.admin)).slice(admins)).toEqual([{ params: { student: 'María Torres', organization: 'Nova Manufacturing (DEMO)' }, link: '/admin/outcomes?tab=interviews' }]);
    const data = await rpc<Json>(db, USERS.admin, 'sp_admin_interviews');
    expect(data.summary).toEqual({ asked: 2, waiting: 0, sent: 0, accepted: 2, declined: 0, hired: 2, not_hired: 0 });
    expect(data.items[0]).toMatchObject({ id, organization: 'Nova Manufacturing (DEMO)', student: 'María Torres', result: 'hired', result_side: 'company' });
    expect(data.waiting_for).toEqual({});
    for (const who of [USERS.laura, USERS.maria, USERS.elena]) await expectError(rpc(db, who, 'sp_admin_interviews'), /admin_only/);
  });

  it('a «no» gives no reasons, and that company waits to ask again; one that takes it back does not', async () => {
    const { id } = await ask(USERS.mariana);
    await rpc(db, USERS.mariana, 'sp_withdraw_interview', { interview_id: id });
    expect(await notices('interview_withdrawn', USERS.maria)).toEqual([{ params: { organization: 'Bajío Logistics Hub (DEMO)' }, link: '/interviews' }]);
    await expectError(rpc(db, USERS.maria, 'sp_decide_interview', { interview_id: id, decision: 'accept' }), /interview_closed/);
    const again = await ask(USERS.mariana);
    await expectError(rpc(db, USERS.laura, 'sp_withdraw_interview', { interview_id: again.id }), /forbidden/);
    await rpc(db, USERS.maria, 'sp_decide_interview', { interview_id: again.id, decision: 'decline' });
    expect(await notices('interview_declined', USERS.mariana)).toEqual([{ params: { student: 'María Torres', position: 'Analista de datos' }, link: '/interviews' }]);
    expect(await one(USERS.mariana, again.id)).toMatchObject({ status: 'declined', student: { email: null } });
    await expectError(ask(USERS.mariana), /interview_too_soon/);
    expect(await page(USERS.mariana, { code: CODE })).toMatchObject({ can_ask: false, request: { status: 'declined' } });
    await db.query("update public.interview_requests set decided_at = now() - interval '91 days' where id = $1", [again.id]);
    expect((await page(USERS.mariana, { code: CODE }))!.can_ask).toBe(true);
  });

  it('a company that AINDEV has not verified leaves its request written, and it leaves the day it is verified', async () => {
    const waiting = (await notices('organization_waiting', USERS.admin)).length;
    const company = await newcomer(1, 'Empresa Nueva');
    expect((await notices('organization_waiting', USERS.admin)).slice(waiting)).toEqual([{ params: { organization: 'Empresa Nueva' }, link: `/dashboard#${company.organization}` }]);
    const heard = (await notices('interview_requested', other.id)).length;
    expect((await ask(company.id, { code: other.code })).status).toBe('waiting');
    expect((await notices('interview_waiting', USERS.admin)).at(-1)).toEqual({ params: { organization: 'Empresa Nueva', student: other.name }, link: `/dashboard#${company.organization}` });
    expect((await rpc<Json>(db, USERS.admin, 'sp_admin_interviews')).waiting_for).toEqual({ [company.organization]: 1 });
    // She hears nothing, not even by looking.
    expect(await notices('interview_requested', other.id)).toHaveLength(heard);
    expect(await mine(other.id)).toEqual([]);

    await setStatus(company.organization, 'verified');
    expect((await notices('interview_requested', other.id)).at(-1)).toEqual({ params: { organization: 'Empresa Nueva', position: 'Analista de datos' }, link: '/interviews' });
    expect((await mine(other.id))[0]).toMatchObject({ status: 'sent', organization: { name: 'Empresa Nueva', verified: true } });
    // It has to be verified again: she cannot answer until then, and the request comes back on its own.
    const { id } = (await mine(company.id))[0];
    await setStatus(company.organization, 'pending');
    expect(await one(other.id, id)).toMatchObject({ status: 'waiting', organization: { verified: false } });
    await expectError(rpc(db, other.id, 'sp_decide_interview', { interview_id: id, decision: 'accept' }), /interview_closed/);
    await setStatus(company.organization, 'verified');
    expect(await one(other.id, id)).toMatchObject({ status: 'sent', organization: { verified: true } });
  });

  it('a company that is turned down asks nobody, and a student can turn the requests off', async () => {
    const company = await newcomer(2, 'Empresa Rechazada');
    const { id } = await ask(company.id, { code: other.code });
    await setStatus(company.organization, 'rejected');
    expect((await mine(company.id))[0]).toMatchObject({ id, status: 'withdrawn' });
    await expectError(ask(company.id, { code: other.code }), /interview_not_verified/);

    const patient = await newcomer(3, 'Empresa Paciente');
    await ask(patient.id, { code: other.code });
    await rpc(db, other.id, 'sp_update_privacy', { interviews_open: false });
    const heard = (await notices('interview_requested', other.id)).length;
    await setStatus(patient.organization, 'verified');
    expect(await notices('interview_requested', other.id)).toHaveLength(heard);
    expect((await mine(patient.id))[0].status).toBe('declined');
    expect(await page(null, { code: other.code })).toMatchObject({ open: false });
    await expectError(ask(USERS.mariana, { code: other.code }), /interview_unavailable/);
    // The other settings stay as they were.
    expect((await db.query<Row>('select interviews_open, skillpass_public, open_to_opportunities from public.profiles where id = $1', [other.id])).rows[0].interviews_open).toBe(false);
    await rpc(db, other.id, 'sp_update_privacy', { interviews_open: true });
  });

  it('is part of the data of both, and an account that is deleted leaves nobody waiting', async () => {
    expect((await rpc<Json>(db, USERS.maria, 'sp_export_my_data')).interviews_received).toEqual(expect.arrayContaining([expect.objectContaining({ organization: 'Nova Manufacturing (DEMO)', student_note: 'Puedo el martes.', result: 'hired' })]));
    // The one that waits for its company to be verified is not hers yet.
    expect(JSON.stringify((await rpc<Json>(db, USERS.maria, 'sp_export_my_data')).interviews_received)).not.toContain('Agroindustrias');
    expect((await rpc<Json>(db, USERS.laura, 'sp_export_my_data')).interviews_requested.map((x: Json) => x.student)).toContain('María Torres');

    await ask(USERS.mariana, { code: other.code });
    await db.exec('begin');
    await db.query('select public.sp_forget_account($1)', [other.id]);
    const { rows } = await db.query<Row>('select status, student_note from public.interview_requests where student_id = $1', [other.id]);
    expect(rows.every((r) => !['waiting', 'sent'].includes(r.status as string) && r.student_note === '')).toBe(true);
    await db.exec('rollback');
  });

  it('nobody reads the table nor the inner functions through the API', async () => {
    for (const role of ['anon', 'authenticated']) {
      expect((await db.query<Row>("select has_table_privilege($1, 'public.interview_requests', 'select, insert, update, delete') as v", [role])).rows[0].v).toBe(false);
      for (const fn of ['sp_interview_student(jsonb)', 'sp_interview_company()', 'sp_on_organization_status()', 'sp_on_organization_waiting()']) {
        expect({ role, fn, v: (await db.query<Row>("select has_function_privilege($1, $2, 'execute') as v", [role, `public.${fn}`])).rows[0].v }).toEqual({ role, fn, v: false });
      }
    }
    for (const fn of ['sp_request_interview', 'sp_decide_interview', 'sp_interviews', 'sp_admin_interviews']) await expectError(rpc(db, null, fn, {}), /permission denied/);
  });
});

describe('a challenge and the students it suits (December 2026)', () => {
  const id = (n: number) => `10000000-0000-4000-8000-0000000014${String(n).padStart(2, '0')}`;
  const BOSS = id(99);
  const [ANA, BETO, CARO, ELI, FER, GABI, IRIS] = [1, 2, 3, 4, 5, 6, 7].map(id);
  let org: string;
  let call: string;

  const signUp = (who: string, name: string, type: string) => db.query('insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3::jsonb)',
    [who, `${name.toLowerCase()}@avisos.test`, JSON.stringify({ full_name: name, account_type: type })]);
  const student = async (who: string, name: string, skills: number[], input: Json = {}) => {
    await signUp(who, name, 'student');
    await rpc(db, who, 'sp_complete_onboarding', { full_name: name, career: 'Ingeniería en Sistemas', interests: ['software'], availability: 'part_time', hours_per_week: 20, skill_ids: skills.map(COMP), ...input });
  };
  /** 40 hours in 4 weeks, open to every program: whoever has the hours and the interest starts with 40 points. */
  const save = async (title: string, asks: number[], input: Json = {}) => (await rpc<Json>(db, BOSS, 'sp_save_challenge', challengeInput({
    organization_id: org, supervisor_id: BOSS, title, tags: ['software'], target_careers: [], competencies: asks.map((n) => ({ competency_id: COMP(n), required_level: 3 })), ...input }))).id as string;
  const move = (challenge: string, status: string) => rpc(db, BOSS, 'sp_set_challenge_status', { challenge_id: challenge, status });
  const open = async (title: string, asks: number[], input: Json = {}) => { const challenge = await save(title, asks, input); await move(challenge, 'recruiting'); return challenge; };
  const told = async (challenge: string) => (await db.query<Row>(`select p.full_name as name, m.score from public.challenge_matches m join public.profiles p on p.id = m.student_id
    where m.challenge_id = $1 order by m.score desc, p.id`, [challenge])).rows;
  const notices = async (who: string) => (await db.query<Row>("select params, link from public.notifications where kind = 'challenge_match' and user_id = $1 order by created_at, id", [who])).rows;
  const reach = (actor: string | null, challenge: string) => rpc<Json | null>(db, actor, 'sp_challenge_reach', { challenge_id: challenge });

  beforeAll(async () => {
    await signUp(BOSS, 'Jefa', 'company');
    org = (await rpc<Json>(db, BOSS, 'sp_complete_onboarding', { full_name: 'Jefa', headline: 'Dirección', organization_name: 'Talleres del Norte', industry: 'manufacturing', location: 'Aguascalientes', website: 'https://talleres.example' })).organization_id;
    await rpc(db, USERS.admin, 'sp_admin_set_org_status', { organization_id: org, status: 'verified' });
    await student(ANA, 'Ana', [1, 2, 3, 4]);
    await student(BETO, 'Beto', [1, 2]);
    await student(CARO, 'Caro', [1]);
    await student(ELI, 'Eli', [1, 2, 3, 4], { availability: 'not_available' });
    await student(FER, 'Fer', [1, 2, 3, 4]);
    await rpc(db, FER, 'sp_update_privacy', { challenge_alerts: false });
    await student(GABI, 'Gabi', [1, 2, 3, 4]);
    await db.query('update public.profiles set onboarding_completed = false where id = $1', [GABI]);
  });

  it('tells nobody while it is only announced, and whoever it suits the moment its call opens', async () => {
    call = await save('Tablero de pedidos', [1, 2, 3, 4]);
    await move(call, 'published');
    expect(await told(call)).toEqual([]);
    expect(await reach(BOSS, call)).toBeNull();

    await move(call, 'recruiting');
    // Half of what it asks for and 50 points. Not Caro (one of four), who is not available, who turned the notices off, an
    // unfinished profile nor the people of the demo, although Maria has the four.
    expect(await told(call)).toEqual([{ name: 'Ana', score: 76 }, { name: 'Beto', score: 58 }]);
    expect(await notices(ANA)).toEqual([{ link: `/challenges/${call}`, params: { challenge: 'Tablero de pedidos', organization: 'Talleres del Norte', weeks: 4, hours: 40, modality: 'hybrid', compensation: 'stipend', asked: 4, have: 4, score: 76 } }]);
    expect((await notices(BETO))[0].params).toMatchObject({ have: 2, asked: 4, score: 58 });
    for (const who of [CARO, ELI, FER, GABI]) expect(await notices(who)).toEqual([]);
    // The same number the page shows them.
    for (const [who, score] of [[ANA, 76], [BETO, 58], [CARO, 49]] as const) expect((await rpc<Json>(db, who, 'sp_challenge', { id: call })).match.score).toBe(score);
  });

  it('fifty points are not enough without half of what it asks for', async () => {
    const wide = await open('Reto con cinco competencias', [1, 2, 3, 5, 6]);
    // Beto: two of five, 54 points.
    expect((await rpc<Json>(db, BETO, 'sp_challenge', { id: wide })).match.score).toBe(54);
    expect((await told(wide)).map((x) => x.name)).toEqual(['Ana']);
  });

  it('once for each person: opening it again reaches only who came later', async () => {
    await student(IRIS, 'Iris', [1, 2, 3]);
    await move(call, 'published');
    await move(call, 'recruiting');
    expect((await told(call)).map((x) => x.name)).toEqual(['Ana', 'Iris', 'Beto']);
    expect((await notices(ANA)).filter((x) => x.link === `/challenges/${call}`)).toHaveLength(1);
    expect(await notices(IRIS)).toHaveLength(1);
  });

  it('the company reads how many, never who; and how many of them applied', async () => {
    expect(await reach(BOSS, call)).toEqual({ told: 3, applied: 0 });
    const { id: application } = await rpc<Json>(db, ANA, 'sp_apply', { challenge_id: call, motivation: 'He armado tableros en la escuela y quiero uno que se use.' });
    // Caro applies on her own: she does not count as told.
    await rpc(db, CARO, 'sp_apply', { challenge_id: call, motivation: 'Quiero aprender lo que me falta con un caso real.' });
    expect(await reach(BOSS, call)).toEqual({ told: 3, applied: 1 });
    expect(await reach(USERS.admin, call)).toEqual({ told: 3, applied: 1 });
    for (const who of [USERS.laura, ANA, USERS.elena]) await expectError(reach(who, call), /forbidden/);
    await expectError(reach(null, call), /permission denied/);
    await rpc(db, ANA, 'sp_withdraw_application', { application_id: application });
    expect(await reach(BOSS, call)).toEqual({ told: 3, applied: 0 });
    // Who already said something about it is not told again, not even after withdrawing.
    await db.query('delete from public.challenge_matches where challenge_id = $1', [call]);
    await move(call, 'published');
    await move(call, 'recruiting');
    expect((await told(call)).map((x) => x.name)).toEqual(['Iris', 'Beto']);
  });

  it('AINDEV sees what came of every call, and what the ones that suit nobody ask for', async () => {
    const nobody = await open('Soldadura submarina', [11, 13, 14]);
    const data = await rpc<Json>(db, USERS.admin, 'sp_admin_reach');
    const mine = (challenge: string) => data.items.find((x: Json) => x.id === challenge);
    expect(mine(nobody)).toMatchObject({ title: 'Soldadura submarina', organization: 'Talleres del Norte', told: 0, applied: 0, accepted: 0, asks: expect.arrayContaining([{ name_es: expect.any(String), name_en: expect.any(String) }]) });
    expect(mine(nobody).asks).toHaveLength(3);
    expect(mine(call)).toMatchObject({ told: 2, applied: 0, asks: null });
    // The most recent first; the summary adds them all up, the two of the demo included.
    expect(data.items[0].id).toBe(nobody);
    expect(data.summary).toMatchObject({ calls: data.items.length, told: data.items.reduce((n: number, x: Json) => n + x.told, 0), nobody: 1 });
    // The demo's call told five, two of them applied; an earlier test may have deleted one of those accounts.
    expect(mine(CHALLENGE(4))).toMatchObject({ told: (await told(CHALLENGE(4))).length, applied: 2 });
    for (const who of [BOSS, ANA, USERS.elena]) await expectError(rpc(db, who, 'sp_admin_reach'), /admin_only/);
  });

  it('the best first, and not more than the places can take', async () => {
    await db.query(`insert into auth.users(id, email, raw_user_meta_data) select ('10000000-0000-4000-8000-0000000015' || lpad(g::text, 2, '0'))::uuid, 'grupo' || g || '@avisos.test',
      jsonb_build_object('full_name', 'Grupo ' || g, 'account_type', 'student') from generate_series(1, 35) g`);
    await db.query(`update public.profiles set onboarding_completed = true, interests = array['software'], hours_per_week = case when full_name like 'Grupo 1%' then 5 else 20 end where full_name like 'Grupo %'`);
    await db.query('insert into public.declared_skills(student_id, competency_id) select id, $1 from public.profiles where full_name like $2', [COMP(16), 'Grupo %']);
    const small = await open('Reto de un lugar', [16], { max_participants: 1 });
    const people = await told(small);
    expect(people).toHaveLength(30);
    // Eleven of them (1 and 10 to 19) have fewer hours than it needs: they come last, and five are left out.
    expect(people.slice(0, 24).every((x) => x.score === 76)).toBe(true);
    expect(people.slice(24).map((x) => x.score)).toEqual([69, 69, 69, 69, 69, 69]);
    expect(await told(await open('Reto de dos lugares', [16], { max_participants: 2 }))).toHaveLength(35);
  });

  it('a failure on the way never stops the company from opening its call', async () => {
    await db.exec(`create function public.test_fails() returns trigger language plpgsql as $$ begin raise exception 'sin espacio'; end $$;
      create trigger test_fails before insert on public.notifications for each row when (new.kind = 'challenge_match') execute function public.test_fails();`);
    const challenge = await open('Reto que se abre igual', [1, 2]);
    await db.exec('drop trigger test_fails on public.notifications; drop function public.test_fails();');
    expect((await db.query<Row>('select status, matched_at from public.challenges where id = $1', [challenge])).rows).toEqual([{ status: 'recruiting', matched_at: null }]);
    expect(await told(challenge)).toEqual([]);
    expect(await reach(BOSS, challenge)).toBeNull();
  });

  it('recommends the best of all the open ones, not the best of any twelve', async () => {
    await db.query(`insert into public.challenges(organization_id, title, status, created_by, estimated_vath, duration_weeks, published_at)
      select $1, 'Relleno ' || g, 'recruiting', $2, 40, 4, now() from generate_series(1, 14) g`, [org, BOSS]);
    await db.query("insert into public.challenge_competencies(challenge_id, competency_id) select id, $1 from public.challenges where title like 'Relleno %'", [COMP(13)]);
    const best = await open('El que más le va', [1, 2]);
    const { recommended } = await rpc<Json>(db, BETO, 'sp_student_dashboard');
    expect(recommended).toHaveLength(12);
    expect(recommended[0]).toMatchObject({ id: best, match: { score: 76 } });
    const scores = recommended.map((x: Json) => x.match.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    await db.query("delete from public.challenges where title like 'Relleno %'");
  });

  it('is the student\'s to turn off, is part of their data and goes with their account', async () => {
    const before = (await db.query<Row>('select interviews_open, open_to_opportunities from public.profiles where id = $1', [BETO])).rows[0];
    await rpc(db, BETO, 'sp_update_privacy', { challenge_alerts: false });
    expect((await db.query<Row>('select challenge_alerts, interviews_open, open_to_opportunities from public.profiles where id = $1', [BETO])).rows[0]).toEqual({ challenge_alerts: false, ...before });
    const count = (await notices(BETO)).length;
    await open('Reto mientras no quiere avisos', [1, 2]);
    expect(await notices(BETO)).toHaveLength(count);
    await rpc(db, BETO, 'sp_update_privacy', { challenge_alerts: true });

    const data = await rpc<Json>(db, BETO, 'sp_export_my_data');
    expect(data.challenge_matches).toEqual(expect.arrayContaining([{ challenge: 'Tablero de pedidos', organization: 'Talleres del Norte', match_score: 58, told_at: expect.any(String) }]));
    expect(data.profile.challenge_alerts).toBe(true);

    await db.exec('begin');
    // With an application of their own the account stays, without the person.
    expect((await db.query<{ r: string }>('select public.sp_forget_account($1) as r', [ANA])).rows[0].r).toBe('anonymized');
    expect((await db.query<Row>('select 1 from public.challenge_matches where student_id = $1', [ANA])).rows).toEqual([]);
    await db.exec('rollback');
  });

  describe('by e-mail', () => {
    const GATE = 'email-gate-for-matches';
    const claim = (extra: Json = {}) => rpc<Json[]>(db, null, 'sp_email_claim', { gate: GATE, cooldown: 0, ...extra });
    const send = async (batches: Json[]) => { await rpc(db, null, 'sp_email_done', { gate: GATE, results: batches.map((b) => ({ batch_id: b.batch_id, ok: true })) }); return batches.map((b) => [b.to, b.items.map((i: Json) => i.kind)]); };
    const room = (n: number) => db.query("insert into public.platform_settings(key, value) values ('challenge_match_emails', to_jsonb($1::int)) on conflict (key) do update set value = excluded.value", [n]);
    const state = async (who: string) => (await db.query<Row>("select status, error from public.email_outbox where user_id = $1 and kind = 'challenge_match' order by created_at, id", [who])).rows;
    const MATCH = ['challenge_match'];

    beforeAll(async () => {
      await db.query('delete from public.email_outbox');
      await db.query("update public.profiles set challenge_alerts = false where full_name like 'Grupo %'");
      await db.query("insert into public.platform_settings(key, value) values ('email_gate', to_jsonb(encode(sha256(convert_to($1, 'UTF8')), 'hex')))", [GATE]);
    });
    afterAll(async () => { await db.query("delete from public.platform_settings where key in ('email_gate', 'challenge_match_emails')"); await db.query('delete from public.email_outbox'); });

    it('goes after what somebody is waiting for, best match first and only while there is room', async () => {
      await room(1);
      await open('Correo 1', [1, 2, 3]);
      await db.query("insert into public.notifications(user_id, kind, params, link) values ($1, 'challenge_assigned', '{}', '/challenges')", [CARO]);
      // Ana and Iris have the three; Beto, two. Caro's came later and goes first.
      expect(await send(await claim({ limit: 1 }))).toEqual([['caro@avisos.test', ['challenge_assigned']]]);
      expect(await send(await claim())).toEqual([['ana@avisos.test', MATCH]]);
      expect(await claim()).toEqual([]);
      expect(await state(IRIS)).toEqual([{ status: 'pending', error: null }]);
      // Tomorrow, or with a bigger plan, the rest.
      await room(3);
      expect(await send(await claim())).toEqual([['iris@avisos.test', MATCH], ['beto@avisos.test', MATCH]]);
      expect(await claim()).toEqual([]);
    });

    it('takes 30 a day when nobody has said how many', async () => {
      await db.query("delete from public.platform_settings where key = 'challenge_match_emails'");
      await db.query('delete from public.email_outbox');
      await db.query("update auth.users set email_confirmed_at = now() where email like 'grupo%'");
      await db.query("update public.profiles set challenge_alerts = true where full_name like 'Grupo %'");
      await open('Correo para el grupo', [16], { max_participants: 5 });
      expect(await send(await claim({ limit: 50 }))).toHaveLength(30);
      expect(await claim({ limit: 50 })).toEqual([]);
      expect((await db.query<{ n: number }>("select count(*)::int as n from public.email_outbox where status = 'pending'")).rows[0].n).toBe(5);
      await db.query("update public.email_outbox set sent_at = sent_at - interval '25 hours' where status = 'sent'");
      expect(await send(await claim({ limit: 50 }))).toHaveLength(5);
      await db.query("update public.profiles set challenge_alerts = false where full_name like 'Grupo %'");
      await db.query('delete from public.email_outbox');
      await room(100);
    });

    it('one a day for each person; with something else to tell them, it goes along', async () => {
      await open('Correo 2', [1, 2, 3, 4]);
      expect((await send(await claim())).map(([to]) => to)).toEqual(['ana@avisos.test', 'iris@avisos.test', 'beto@avisos.test']);
      await open('Correo 3', [1, 2, 3, 4]);
      expect(await claim()).toEqual([]);
      await db.query("insert into public.notifications(user_id, kind, params, link) values ($1, 'challenge_assigned', '{}', '/challenges')", [IRIS]);
      expect(await send(await claim())).toEqual([['iris@avisos.test', ['challenge_match', 'challenge_assigned']]]);
      await db.query("update public.email_outbox set sent_at = sent_at - interval '21 hours' where status = 'sent'");
      expect(await send(await claim())).toEqual([['ana@avisos.test', MATCH], ['beto@avisos.test', MATCH]]);
    });

    it('is not sent once the call closed, they applied or they turned the notices off', async () => {
      await db.query('delete from public.email_outbox');
      const closes = await open('Correo 4', [1, 2, 3, 4]);
      await move(closes, 'published');
      const stays = await open('Correo 5', [1, 2, 3, 4]);
      await rpc(db, ANA, 'sp_apply', { challenge_id: stays, motivation: 'Lo vi en la plataforma antes de que llegara el correo.' });
      await rpc(db, BETO, 'sp_update_privacy', { challenge_alerts: false });
      // (The company hears of Ana's application, as always.)
      const batches = (await claim()).filter((b) => b.to !== 'jefa@avisos.test');
      expect(batches.map((b) => [b.to, b.items.map((i: Json) => i.params.challenge)])).toEqual([['iris@avisos.test', ['Correo 5']]]);
      expect(await state(ANA)).toEqual([{ status: 'skipped', error: 'closed' }, { status: 'skipped', error: 'closed' }]);
      expect(await state(BETO)).toEqual([{ status: 'skipped', error: 'closed' }, { status: 'skipped', error: 'closed' }]);
      expect(await state(IRIS)).toEqual([{ status: 'skipped', error: 'closed' }, { status: 'pending', error: null }]);
      await rpc(db, BETO, 'sp_update_privacy', { challenge_alerts: true });
    });
  });

  it('nobody reads the table nor the inner functions through the API', async () => {
    for (const role of ['anon', 'authenticated']) {
      expect((await db.query<Row>("select has_table_privilege($1, 'public.challenge_matches', 'select, insert, update, delete') as v", [role])).rows[0].v).toBe(false);
      for (const fn of ['sp_match(uuid, uuid)', 'sp_on_challenge_open()']) {
        expect({ role, fn, v: (await db.query<Row>("select has_function_privilege($1, $2, 'execute') as v", [role, `public.${fn}`])).rows[0].v }).toEqual({ role, fn, v: false });
      }
    }
    await expectError(sql(db, BOSS, 'select * from public.challenge_matches'), /permission denied/);
    await expectError(sql(db, BOSS, 'select public.sp_match($1, $2)', [ANA, call]), /permission denied/);
    await expectError(rpc(db, null, 'sp_admin_reach', {}), /permission denied/);
  });
});
