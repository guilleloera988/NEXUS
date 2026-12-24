import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoRestartSql } from '../scripts/demo-restart.mjs';
import { CHALLENGE, COMP, ORGS, USERS, createDatabase, rpc, sql, type TestDb } from './helpers/pg';

/*
 * The public demo is one scenario that everybody shares: sp_demo_restart leaves it as new for whoever arrives next
 * (supabase/demo/restart.sql, only in the demo project).
 */
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** What belongs to the platform, not to the scenario. */
const KEPT = ['app_error_hours', 'app_errors', 'platform_settings', 'rate_limit_hits'];

let db: TestDb;
const query = async <T = Json>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows;
const restart = (actor: string | null = USERS.maria) => rpc<boolean>(db, actor, 'sp_demo_restart');
/** Straight in the database, as whoever runs the demo. */
const force = async () => (await query<{ r: boolean }>(`select public.sp_demo_restart('{"force":true}') as r`))[0].r;

/** Every row of the scenario, with its dates as days from now and without the ids and codes that are drawn at random. */
async function scenario() {
  const [{ today }] = await query<{ today: string }>('select current_date::text as today');
  const now = Date.now();
  const relative = (value: unknown): unknown => {
    if (typeof value === 'string') {
      if (/^\d{4}-\d\d-\d\d$/.test(value)) return `day ${Math.round((Date.parse(value) - Date.parse(today)) / 864e5)}`;
      if (/^\d{4}-\d\d-\d\d[T ]\d\d:/.test(value)) return `at ${Math.round((Date.parse(value) - now) / 864e5)}`;
      return /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(value) && !/^\d0000000-|^\d1000000-|^\d2000000-/.test(value) ? 'random id' : value;
    }
    if (Array.isArray(value)) return value.map(relative);
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, relative(v)])) : value;
  };
  const tables = (await query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")).map((t) => t.name);
  const out: Record<string, string[]> = {};
  for (const table of tables.filter((name) => !KEPT.includes(name))) {
    out[table] = (await query<{ row: Json }>(`select to_jsonb(t) as row from public.${table} t`)).map(({ row }) => JSON.stringify(relative(row))).sort();
  }
  return out;
}

/** A visitor walks the guide to the end, and others touch whatever a demo lets them touch. */
async function use() {
  const evidence = await rpc<Json>(db, USERS.maria, 'sp_add_evidence', { challenge_id: CHALLENGE(1), title: 'Pruebas con dos casos', kind: 'link', url: 'https://example.com/pruebas',
    task_id: (await query<{ id: string }>('select id from public.tasks where challenge_id = $1 limit 1', [CHALLENGE(1)]))[0].id, deliverable_id: (await query<{ id: string }>('select id from public.challenge_deliverables where challenge_id = $1 limit 1', [CHALLENGE(1)]))[0].id });
  await rpc(db, USERS.maria, 'sp_save_vath', { challenge_id: CHALLENGE(1), activity_date: (await query<{ d: string }>("select (current_date - 1)::text as d"))[0].d, activity: 'Pruebas del prototipo', description: 'Probé el cotizador con dos casos reales.', hours: 1, evidence_ids: [evidence.id] });
  const { request_id } = await rpc<Json>(db, USERS.maria, 'sp_submit_for_validation', { challenge_id: CHALLENGE(1) });
  const detail = await rpc<Json>(db, USERS.carlos, 'sp_validation', { id: request_id });
  await rpc(db, USERS.carlos, 'sp_complete_validation', { request_id, summary_comment: 'Bien.', issue_credential: true,
    vath: detail.vath.map((v: Json) => ({ id: v.id, decision: 'verify' })), evidence: detail.evidence.map((e: Json) => ({ id: e.id, decision: 'approve' })), assessments: [{ competency_id: COMP(2), level: 4 }] });
  await rpc(db, USERS.maria, 'sp_update_privacy', { skillpass_public: false, public_show_university: false, public_show_career: false, open_to_opportunities: false });
  await db.query("update public.profiles set role = 'student', full_name = 'Otra persona', headline = 'Cambiado', skillpass_public = false where id = $1", [USERS.laura]);
  await rpc(db, USERS.admin, 'sp_admin_save_competency', { slug: 'inventada', name_es: 'Inventada', name_en: 'Made up', category: 'digital' });
  await db.query("update public.organizations set name = 'Otro nombre', verification_status = 'verified' where id = $1", [ORGS.agroPending]);
}

beforeAll(async () => { db = await createDatabase(); await db.exec(await demoRestartSql()); });
afterAll(async () => { await db.close(); });

describe('the shared demo restarts itself', () => {
  it('ends up exactly as the seed leaves a new database, whatever visitors did', async () => {
    const asNew = await scenario();
    expect(await restart()).toBe(true); // Loaded some day: its dates may be old.
    expect(await scenario()).toEqual(asNew);
    await use();
    expect(await scenario()).not.toEqual(asNew);
    expect(await query('select 1 from public.credentials where student_id = $1', [USERS.maria])).toHaveLength(2);
    // Maria finished the guide: the next visitor finds her at the start, although there was activity a moment ago.
    expect(await restart(USERS.elena)).toBe(true);
    expect(await scenario()).toEqual(asNew);
  });

  it('leaves alone a demo of today that nobody finished, and one that somebody is using', async () => {
    expect(await restart()).toBe(false);
    await db.query("update public.platform_settings set value = '\"2026-01-01\"' where key = 'demo_restarted_on'");
    await rpc(db, USERS.maria, 'sp_update_privacy', { skillpass_public: false, public_show_university: true, public_show_career: true, open_to_opportunities: true });
    expect(await restart()).toBe(false); // Yesterday's, but in use.
    expect(await force()).toBe(true);
    await db.query("update public.platform_settings set value = '\"2026-01-01\"' where key = 'demo_restarted_on'");
    expect(await restart()).toBe(true); // Yesterday's, and quiet.
  });

  it('takes the word of nobody but the database itself when asked to insist', async () => {
    expect(await rpc<boolean>(db, USERS.admin, 'sp_demo_restart', { force: true })).toBe(false);
    await expect(sql(db, null, "select public.sp_demo_restart('{}')")).rejects.toThrow(/permission denied/);
  });

  it('decides about every table: a new one must be emptied or kept on purpose', async () => {
    const text = await demoRestartSql();
    const emptied = [...text.slice(text.indexOf('truncate '), text.indexOf(';', text.indexOf('truncate '))).matchAll(/public\.([a-z_]+)/g)].map((m) => m[1]);
    const tables = (await query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'")).map((t) => t.name);
    expect([...emptied, ...KEPT, 'organizations', 'profiles'].sort()).toEqual(tables.sort());
  });

  it('says which rows it touches in every update and delete: Supabase refuses the others when they come from the app', async () => {
    // The first version worked straight in the database and failed from the site: the API loads the safeupdate extension.
    const text = (await demoRestartSql()).replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
    const statements = [...text.matchAll(/^\s*(update\s+public\.\w+(?:\s+\w+)?\s+set|delete\s+from)\b[^;]*(?=;)/gim)].map((m) => m[0].trim());
    expect(statements.length).toBeGreaterThan(15);
    for (const statement of statements) expect(statement).toMatch(/\bwhere\b/i);
  });

  it('refuses to touch a database where somebody is real', async () => {
    await db.query('update public.profiles set is_demo = false where id = $1', [USERS.camila]);
    await expect(restart()).rejects.toThrow(/forbidden/);
    await expect(force()).rejects.toThrow(/forbidden/);
    expect(await query('select 1 from public.challenges')).toHaveLength(8);
  });
});
