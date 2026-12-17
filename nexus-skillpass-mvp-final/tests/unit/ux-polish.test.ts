import { describe, expect, it } from 'vitest';
import { DEMO_PERSONA_KEYS } from '@/lib/demo-personas';
import { HELP_FAQ, LANDING_FAQ } from '@/lib/help';
import { dictionaries } from '@/lib/i18n';

const locales = Object.entries(dictionaries);

describe('demo persona buttons', () => {
  it.each(locales)('every persona has its own short name in %s', (_locale, t) => {
    const shorts = DEMO_PERSONA_KEYS.map((key) => t.demo.personas[key].short);
    for (const short of shorts) {
      expect(short.trim().length).toBeGreaterThan(0);
      // A bare title such as "Dra." or a team word such as "Equipo" says nothing on a button.
      expect(short).not.toMatch(/^(Dr|Dra)\.?$/);
      expect(short.split(' ').length > 1 || short.length > 4).toBe(true);
    }
    expect(new Set(shorts).size).toBe(shorts.length);
  });

  it('the Spanish button reads "Entrar como" and the short name', () => {
    expect(dictionaries.es.demo.enter.replace('{name}', dictionaries.es.demo.personas.university.short)).toBe('Entrar como Dra. Vázquez');
    expect(dictionaries.es.demo.enter.replace('{name}', dictionaries.es.demo.personas.admin.short)).toBe('Entrar como Equipo AINDEV');
  });
});

describe('landing page', () => {
  const helpIds = HELP_FAQ.flatMap((section) => section.items.map((item) => item.id));

  it('only shows questions that the help center answers', () => {
    for (const id of LANDING_FAQ) expect(helpIds).toContain(id);
  });

  it.each(locales)('has a question and an answer for each landing FAQ entry in %s', (_locale, t) => {
    for (const id of LANDING_FAQ) {
      expect(t.help.faq[id].q.length).toBeGreaterThan(5);
      expect(t.help.faq[id].a.length).toBeGreaterThan(20);
    }
  });

  it('shows the same trust points in both languages', () => {
    expect(dictionaries.en.landing.trust).toHaveLength(dictionaries.es.landing.trust.length);
    expect(dictionaries.es.landing.trust).toHaveLength(4);
  });

  it('never calls SkillPass certified or official in the trust points', () => {
    for (const [, t] of locales) {
      const text = JSON.stringify(t.landing.trust).toLowerCase();
      expect(text).not.toMatch(/certifi|oficial|official/);
    }
  });
});

describe('mobile header', () => {
  it.each(locales)('has a short sign-in label in %s', (_locale, t) => {
    expect(t.nav.signInShort.length).toBeGreaterThan(0);
    expect(t.nav.signInShort.length).toBeLessThanOrEqual(t.nav.signIn.length);
  });
});
