import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MyData } from '@/components/my-data';
import { dictionaries, type Locale } from '@/lib/i18n';
import { ORGS, USERS, createDatabase, rpc, type TestDb } from './helpers/pg';

type Export = Record<string, unknown> & { profile: { full_name: string } };
type Row = Record<string, unknown>;

let db: TestDb;
const exportOf = (id: string) => rpc<Export>(db, id, 'sp_export_my_data');
const render = (data: Export, locale: Locale) =>
  renderToStaticMarkup(createElement(MyData, { data, university: 'Universidad de prueba', name: data.profile.full_name, t: dictionaries[locale], locale }));

beforeAll(async () => {
  db = await createDatabase();
  // What the DEMO does not have, so that every section of the export has something to show for someone.
  await db.query("insert into public.invitations(organization_id, email, member_role, invited_by, status) select $1, u.email, 'staff', $2, 'declined' from auth.users u where u.id = $3", [ORGS.nova, USERS.laura, USERS.maria]);
  await db.query("insert into public.university_requests(student_id, university_id, status, decided_at) values ($1, $2, 'rejected', now())", [USERS.maria, ORGS.tecDemo]);
  await db.query("insert into public.legal_acceptances(user_id, version, source, locale) values ($1, '2026-12-01', 'signup', 'es')", [USERS.maria]);
  await db.query("insert into public.email_settings(user_id, enabled, locale) values ($1, true, 'en')", [USERS.maria]);
  await db.query("update public.interview_requests set status = 'sent', sent_at = now() where student_id = $1", [USERS.maria]);
  await rpc(db, USERS.maria, 'sp_issue_hour_certificate', {});
  await rpc(db, USERS.maria, 'sp_report_incident', { entity_type: 'other', category: 'privacy', description: 'Un reporte de prueba para esta página.' });
});
afterAll(async () => { await db?.close(); });

/* H35 of the general rehearsal: «Descargar mis datos» only gave a JSON file, which a person cannot read. */
describe('"Tus datos en SkillPass" (/profile/data)', () => {
  it('names every field of the export and shows no code, identifier or raw date', async () => {
    const people = await Promise.all([USERS.maria, USERS.carlos, USERS.laura, USERS.sofia].map(exportOf));
    for (const locale of ['es', 'en'] as const) {
      const pages = people.map((data) => render(data, locale));
      for (const [i, html] of pages.entries()) {
        const who = `${locale} ${people[i].profile.full_name}`;
        expect(html.match(/<code>[^<]*<\/code>/g), `${who}: fields without a name`).toBeNull();
        // Only the links to open a file carry an identifier.
        const text = html.replace(/ (?:href|id|aria-labelledby|for)="[^"]*"/g, '');
        expect(text, who).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
        expect(text, who).not.toMatch(/\d{4}-\d{2}-\d{2}/);
        expect(text, who).not.toMatch(/undefined|\[object|NaN|&gt;—|>null</);
        expect([...text.matchAll(/<(?:dd|p)[^>]*>([a-z]+(?:_[a-z]+)*)<\/(?:dd|p)>/g)].map((m) => m[1]), `${who}: codes`).toEqual([]);
      }
      // Among these people, every section of the export has something in it.
      const sections = Object.keys(people[0]).filter((k) => !['format', 'version', 'generated_at'].includes(k));
      expect(sections.filter((key) => !pages.some((html) => html.includes(`<section id="${key}"`)))).toEqual([]);
    }
  });

  it('says it in the words of the rest of SkillPass', async () => {
    const html = render(await exportOf(USERS.maria), 'es');
    expect(html).toContain('Datos personales de María Torres');
    expect(html).toMatch(/Estado: <\/dt><dd[^>]*>Aprobada<\/dd>/);
    expect(html).toMatch(/Horas declaradas: <\/dt><dd[^>]*>\d+ h<\/dd>/);
    expect(html).toContain('Credencial emitida');
    expect(html).toMatch(/Áreas de interés<\/dt><dd[^>]*>[^<]*Manufactura/);
    expect(html).toMatch(/href="\/api\/evidence\/[0-9a-f-]{36}\/file"/);
    // What she does not have is listed, not left out in silence.
    expect(html).toMatch(/Sin registros: [^<]*Retos que creaste/);
  });

  it('every movement the database records has its words', () => {
    const dir = path.resolve(import.meta.dirname, '../supabase/migrations');
    const text = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
    const calls = [...text.matchAll(/sp_audit\((case [\s\S]*? end|'[a-z_]+')/g)].flatMap((m) => [...m[1].matchAll(/'([a-z]+(?:_[a-z]+)+_?)'/g)].map((x) => x[1]));
    // Built from the decision: sp_decide_university_request.
    const actions = new Set([...calls.filter((a) => !a.endsWith('_')), ...['approve', 'reject', 'remove'].map((d) => `university_membership_${d}`), 'account_deleted']);
    expect(actions.size).toBeGreaterThan(40);
    for (const locale of ['es', 'en'] as const) {
      const words = dictionaries[locale].myData.actions as Record<string, string>;
      expect([...actions].filter((a) => !(a in words)), locale).toEqual([]);
    }
  });

  it('a field that nobody named yet still shows', async () => {
    const data = await exportOf(USERS.maria);
    const html = render({ ...data, account: { ...(data.account as Row), phone: '449 000 0000' } }, 'es');
    expect(html).toMatch(/<dt[^>]*><code>phone<\/code><\/dt><dd[^>]*>449 000 0000<\/dd>/);
  });
});
