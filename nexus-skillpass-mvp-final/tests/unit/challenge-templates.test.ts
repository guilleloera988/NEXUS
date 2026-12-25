import { describe, expect, it } from 'vitest';
import { missingForPublish } from '@/lib/challenge-readiness';
import { CHALLENGE_TEMPLATES, addDays, endOf, suggestedStart } from '@/lib/challenge-templates';
import { SEED_COMPETENCIES } from '@/lib/competency-catalog';
import { INTERESTS, UNPAID_VATH_LIMIT } from '@/lib/constants';
import { challengeSchema } from '@/lib/schemas';

const slugs = new Set(SEED_COMPETENCIES.map((c) => c.slug));

describe('ready-made challenges', () => {
  it.each(CHALLENGE_TEMPLATES)('$id only uses competencies and areas that exist, and fits the fair-work limit', (x) => {
    for (const [slug, level] of x.competencies) { expect(slugs, slug).toContain(slug); expect(level).toBeGreaterThanOrEqual(1); expect(level).toBeLessThanOrEqual(5); }
    for (const tag of x.tags) expect(INTERESTS).toContain(tag);
    expect(x.hours).toBeLessThanOrEqual(UNPAID_VATH_LIMIT);
    expect(x.due).toEqual([...x.due].sort((a, b) => a - b));
    expect(x.due.at(-1)).toBeLessThanOrEqual(x.weeks);
  });

  it.each(CHALLENGE_TEMPLATES.flatMap((x) => (['es', 'en'] as const).map((locale) => ({ x, locale, name: `${x.id} (${locale})` }))))('$name fills a challenge the server accepts and only the company can finish', ({ x, locale }) => {
    const text = x.text[locale];
    expect(text.deliverables).toHaveLength(x.due.length);
    const filled = {
      title: text.title, summary: text.objective, description: text.description, problem: text.problem, objective: text.objective, conditions: text.conditions, tags: x.tags,
      modality: 'hybrid', duration_weeks: String(x.weeks), max_participants: String(x.participants), estimated_vath: String(x.hours), compensation_type: 'none', ip_policy: 'to_be_agreed',
      confidentiality: 'public', publication_policy: 'public_allowed', start_date: '2027-02-01', end_date: endOf('2027-02-01', x.weeks),
      competencies: x.competencies.map(([, level], i) => ({ competency_id: `10000000-0000-4000-8000-00000000000${i}`, required_level: level })),
      deliverables: text.deliverables.map((d, i) => ({ id: null, ...d, due_date: endOf('2027-02-01', x.due[i]) })),
    };
    expect(challengeSchema.safeParse(filled).error?.issues ?? []).toEqual([]);
    expect(missingForPublish(filled, { competencies: filled.competencies.length, deliverables: filled.deliverables.length })).toEqual(['industry', 'location', 'supervisor_id']);
  });
});

describe('suggested dates', () => {
  it('start on a Monday, three to four weeks ahead', () => {
    for (let i = 0; i < 14; i++) {
      const today = addDays('2026-12-24', i);
      const start = suggestedStart(today);
      expect(new Date(`${start}T12:00:00Z`).getUTCDay(), today).toBe(1);
      expect(start >= addDays(today, 21) && start <= addDays(today, 27), `${today} ${start}`).toBe(true);
    }
  });
  it('end on the Friday of the last week, across months and years', () => {
    expect(endOf('2027-02-01', 6)).toBe('2027-03-12');
    expect(endOf('2026-12-28', 1)).toBe('2027-01-01');
    expect(new Date(`${endOf('2026-12-28', 3)}T12:00:00Z`).getUTCDay()).toBe(5);
  });
});
