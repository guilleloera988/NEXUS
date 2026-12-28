import { describe, expect, it } from 'vitest';
import { dictionaries } from '@/lib/i18n';
import { matchReason, suits, whyItSuits } from '@/lib/match';
import type { Match } from '@/lib/types';

const match = (score: number, sources: string): Match => ({
  score, skills: 0, interests: 0, career: 0, availability: 0, weekly_hours: 0,
  competencies: [...sources].map((s, i) => ({ competency_id: String(i), slug: `c${i}`, name_es: `C${i}`, name_en: `C${i}`, required_level: 3, source: s === 'v' ? 'verified' : s === 'd' ? 'declared' : 'missing' })),
}) as Match;

/* The home names a challenge with the same rule the notice uses (sp_on_challenge_open; its cases are in database.test.ts). */
describe('a challenge that suits somebody', () => {
  it('asks for fifty points and half of the competencies, verified or declared', () => {
    expect(suits(match(76, 'dddd'))).toBe(true);
    expect(suits(match(58, 'vd--'))).toBe(true);
    expect(suits(match(49, 'vd--'))).toBe(false);
    expect(suits(match(54, 'dd---'))).toBe(false);
    expect(suits(match(70, 'd--'))).toBe(false);
    expect(suits(match(61, 'd'))).toBe(true);
  });

  it('says why in one sentence', () => {
    expect(whyItSuits(dictionaries.es, match(76, 'vdd-'))).toBe('Tienes 3 de las 4 competencias que pide.');
    expect(whyItSuits(dictionaries.en, match(76, 'vd'))).toBe('You have the 2 competencies it asks for.');
    expect(matchReason(dictionaries.es, 1, 1)).toBe('Tienes la competencia que pide.');
  });
});
