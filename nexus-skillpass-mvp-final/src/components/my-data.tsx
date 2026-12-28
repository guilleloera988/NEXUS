import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { competencyName, formatBytes, formatDate, formatDateTime, formatHours, formatNumber } from '@/lib/format';
import { fmt, type Locale, type Messages } from '@/lib/i18n';
import type { NotificationItem } from '@/lib/types';
import { NotificationText } from './notification-text';
import { PrintButton } from './ui/interactive';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Row = { [key: string]: Json };
type Labels = Record<string, string>;
const isRow = (v: Json | undefined): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const without = (v: Json | undefined, ...keys: string[]): Row => (isRow(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k))) : {});
const isEmpty = (v: Json | undefined) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Identifiers and codes for machines, or what another field already says: they are only in the JSON file. */
const JSON_ONLY = new Set(['id', 'is_demo', 'university_id', 'competency_id', 'name_es', 'name_en', 'mime_type', 'entity_type', 'params']);
const HOURS = /(^|_)hours$|^hours_goal$/;

/** The words for the codes the database stores: by field, or by "section.field" where the same name means different things. */
const wordsFor = (t: Messages): Record<string, Labels> => {
  const V = t.myData.values;
  return {
    availability: t.enums.availability, interests: t.enums.interests, university_verified_via: V.verifiedVia, member_role: t.enums.memberRole, industry: t.enums.industries,
    modality: t.enums.modality, publication_policy: t.enums.publicationPolicy, outcome: t.status.outcome, item_type: V.item, decision: V.decision, source: V.legalSource, locale: V.language,
    'profile.role': t.roles, 'audit_log.role': V.auditRole, 'audit_log.action': t.myData.actions, 'organizations.kind': t.dashboard.admin.kinds, 'evidence.kind': t.enums.evidenceKind,
    'incidents_reported.category': t.enums.incidentCategory, 'competencies.category': t.enums.category,
    'university_requests.status': V.universityRequest, 'invitations_received.status': V.invitation, 'applications.status': t.status.application, 'participations.status': t.status.assignment,
    'interviews_received.kind': t.interview.kinds, 'interviews_received.status': t.interview.status, 'interviews_received.result': t.interview.results,
    'interviews_requested.kind': t.interview.kinds, 'interviews_requested.status': t.interview.status, 'interviews_requested.result': t.interview.results,
    'challenge_outcomes.useful': t.outcome.usefulOptions, 'challenge_outcomes.would_hire': t.outcome.scale, 'challenge_outcomes.would_repeat': t.outcome.scale,
    'tasks.status': t.status.task, 'evidence.status': t.status.evidence, 'hours.status': t.status.vath, 'validations.status': t.status.request, 'credentials.status': t.status.credential,
    'hour_certificates.status': t.certificate.status, 'challenges_created.status': t.status.challenge, 'incidents_reported.status': t.status.incident,
  };
};

/**
 * What sp_export_my_data returns, in words (H35 of the general rehearsal: a person cannot read the JSON file).
 * The order and the names come from t.myData; a field nobody named yet shows its own key, so nothing is left out.
 */
export function MyData({ data, university, name, t, locale }: { data: Record<string, unknown>; university?: string | null; name: string; t: Messages; locale: Locale }) {
  const D = t.myData;
  const words = wordsFor(t);
  const parts = D.parts as Record<string, Labels>;

  function show(section: string, key: string, row: Row): ReactNode {
    const v = row[key];
    if ((key === 'competency' || key === 'slug') && 'name_es' in row) return competencyName(locale, { name_es: String(row.name_es), name_en: String(row.name_en) });
    if (key === 'slug') return `/skillpass/${v}`;
    if (section === 'notifications' && key === 'kind') return <NotificationText item={row as unknown as NotificationItem} t={t} />;
    if (key === 'level') return `${v}\u00a0· ${t.rubric.levels[v as 1].label}`;
    if (key === 'size_bytes') return formatBytes(Number(v));
    if (typeof v === 'boolean') return v ? t.common.yes : t.common.no;
    if (typeof v === 'number') return HOURS.test(key) ? `${formatHours(locale, v)} h` : formatNumber(locale, v, 2);
    const known = words[`${section}.${key}`] ?? words[key] ?? {};
    if (Array.isArray(v)) return v.map((x) => known[String(x)] ?? String(x)).join(', ');
    const text = String(v);
    if (known[text]) return known[text];
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(locale, text);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return formatDateTime(locale, text);
    if (key === 'url' && text.startsWith('https://')) return <a href={text} className="link" rel="noreferrer">{text}</a>;
    return text;
  }

  /** One object: a table for a section of its own, or a run of "name: value" for each entry of a list. */
  function fields(section: string, labels: Labels, row: Row, entry?: { heading?: string }): ReactNode {
    const keys = [...Object.keys(labels), ...Object.keys(row).filter((k) => !(k in labels) && !JSON_ONLY.has(k))].filter((k) => k !== entry?.heading && !isEmpty(row[k]));
    return (
      <dl className={`text-sm ${entry ? 'flex flex-wrap gap-x-5 gap-y-1' : 'grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3'}`}>
        {keys.map((key) => {
          const v = row[key];
          const rows = Array.isArray(v) && isRow(v[0]) ? (v as Row[]) : null;
          const nested = isRow(v) || rows;
          const inline = entry && !nested;
          return (
            <div key={key} className={nested ? 'basis-full' : 'min-w-0'}>
              <dt className={`text-ink-500 ${inline ? 'inline' : 'text-xs'}`}>{labels[key] ?? <code>{key}</code>}{inline && ': '}</dt>
              <dd className={`break-words whitespace-pre-line text-ink-900 ${inline ? 'inline' : ''} ${nested ? 'mt-1 border-l-2 border-ink-200 pl-3' : ''}`}>
                {isRow(v) ? fields(key, parts[key] ?? {}, v, {}) : rows ? list(key, parts[key] ?? {}, rows) : show(section, key, row)}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }

  function list(section: string, labels: Labels, rows: Row[]): ReactNode {
    const heading = Object.keys(labels)[0];
    return (
      <ul className="divide-y divide-ink-200">
        {rows.map((raw, i) => {
          // A decision keeps the values before and after it: here, the hours and the credential it left.
          const row = { ...without(raw.previous_value, 'status'), ...without(raw.new_value, 'status'), ...without(raw, 'previous_value', 'new_value') };
          const plain = Object.values(row).every((v) => typeof v !== 'object' || v === null || (Array.isArray(v) && !isRow(v[0])));
          return (
            <li key={i} className={`flex flex-wrap items-baseline gap-x-5 gap-y-1 py-2.5 first:pt-0 last:pb-0 ${plain ? 'break-inside-avoid' : ''}`}>
              <p className="min-w-0 font-semibold break-words">{show(section, heading, row)}</p>
              {fields(section, labels, row, { heading })}
              {section === 'evidence' && row.file_name && (
                <a href={`/api/evidence/${row.id}/file`} className="link no-print text-sm">{D.openFile}</a>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  const profile = isRow(data.profile as Json) ? { ...(data.profile as Row), university: university ?? null } : {};
  const sections = Object.entries(D.sections).map(([key, { title, fields: labels }]) => {
    const value = (key === 'profile' ? profile : data[key]) as Json | undefined;
    const rows = Array.isArray(value) ? (value as Row[]) : null;
    const zero = key === 'reviews_done' && isRow(value) && Object.values(value).every((n) => n === 0);
    return { key, title, count: rows?.length, body: isEmpty(value) || zero ? null : rows ? list(key, labels, rows) : fields(key, labels, value as Row) };
  });
  const filled = sections.filter((s) => s.body);
  const empty = sections.filter((s) => !s.body).map((s) => s.title);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <PrintButton label={t.skillpass.print} className="btn-primary" target="my-data" />
        <a href="/api/me/export" download className="btn-outline"><Download className="size-4" aria-hidden /> {D.json}</a>
        <p className="basis-full text-sm text-ink-600">{D.jsonHelp}</p>
      </div>
      <nav aria-label={D.contents} className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {filled.map((s) => (
            <li key={s.key}><a href={`#${s.key}`} className="chip">{s.title}{s.count ? ` (${s.count})` : ''}</a></li>
          ))}
        </ul>
      </nav>
      <div id="my-data" className="space-y-6">
        <div>
          <p className="print-only text-lg font-extrabold">{t.brand.full}</p>
          <p className="font-semibold">{fmt(D.heading, { name })}</p>
          <p className="text-sm text-ink-500">{fmt(D.generated, { date: formatDateTime(locale, String(data.generated_at)) })}</p>
        </div>
        {filled.map((s) => (
          <section key={s.key} id={s.key} aria-labelledby={`${s.key}-title`} className="card scroll-mt-24 p-5 sm:p-6 print:border-0 print:p-0">
            <h2 id={`${s.key}-title`} className="mb-4 text-lg font-bold break-after-avoid">{s.title}</h2>
            {s.body}
          </section>
        ))}
        {empty.length > 0 && <p className="text-sm text-ink-500">{fmt(D.nothing, { sections: empty.join(', ') })}</p>}
      </div>
    </>
  );
}
