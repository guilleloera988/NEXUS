import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELP_FAQ, HELP_ROLES, HELP_STEP_LINKS } from '@/lib/help';
import { dictionaries } from '@/lib/i18n';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/support';

const root = path.resolve(import.meta.dirname, '../..');

/** URL patterns the app serves, from src/app (route groups removed): '/help', '/challenges/[id]'. */
function appRoutes(dir = path.join(root, 'src/app'), prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      out.push(...appRoutes(path.join(dir, entry.name), prefix + (/^\(.+\)$/.test(entry.name) ? '' : `/${entry.name}`)));
    } else if (/^(page|route)\.tsx?$/.test(entry.name)) {
      out.push(prefix || '/');
    }
  }
  return out;
}

const routes = appRoutes();
const served = (href: string) => {
  const parts = href.split(/[?#]/)[0].split('/').filter(Boolean);
  return routes.some((route) => {
    const pattern = route.split('/').filter(Boolean);
    return pattern.length === parts.length && pattern.every((s, i) => s === parts[i] || /^\[.+\]$/.test(s));
  });
};

describe('help center (B7)', () => {
  it('sends every step and answer to a page the app serves', () => {
    expect(served('/help')).toBe(true);
    expect(served('/no-such-page')).toBe(false);
    const links = [...Object.values(HELP_STEP_LINKS).flat(), ...HELP_FAQ.flatMap((g) => g.items.map((i) => i.href)).filter((h): h is string => !!h)];
    for (const href of links) expect(served(href), href).toBe(true);
  });

  it('has one link per step of each role guide, in both languages', () => {
    for (const locale of ['es', 'en'] as const) {
      for (const role of HELP_ROLES) {
        const guide = dictionaries[locale].help.roles[role];
        expect(guide.steps.length, `${locale} ${role}`).toBe(HELP_STEP_LINKS[role].length);
        expect(guide.tips.length, `${locale} ${role}`).toBeGreaterThan(0);
        for (const step of guide.steps) expect([step.title, step.text, step.cta].every((s) => s.trim().length > 0)).toBe(true);
      }
    }
  });

  it('has the text of every question, a link label where it links, and no orphan texts', () => {
    const ids = HELP_FAQ.flatMap((g) => g.items.map((i) => i.id));
    for (const locale of ['es', 'en'] as const) {
      const faq = dictionaries[locale].help.faq as Record<string, { q: string; a: string; cta?: string }>;
      expect(Object.keys(faq).sort(), locale).toEqual([...ids].sort());
      for (const group of HELP_FAQ) {
        expect(dictionaries[locale].help.faqSections[group.section], `${locale} ${group.section}`).toBeTruthy();
        for (const { id, href } of group.items) {
          expect(faq[id].q && faq[id].a, `${locale} ${id}`).toBeTruthy();
          expect(Boolean(faq[id].cta), `${locale} ${id} link label`).toBe(Boolean(href));
        }
      }
    }
  });

  it('writes to the support mailbox with an encoded subject and body', () => {
    expect(SUPPORT_EMAIL).toBe('soporte@aindev.com.mx');
    expect(supportMailto('Error en SkillPass (ref 12345)')).toBe('mailto:soporte@aindev.com.mx?subject=Error%20en%20SkillPass%20(ref%2012345)');
    expect(supportMailto('Ayuda & dudas', 'Hola:\nmi cuenta')).toBe('mailto:soporte@aindev.com.mx?subject=Ayuda%20%26%20dudas&body=Hola%3A%0Ami%20cuenta');
  });

  it('names the support mailbox in the account e-mail templates', () => {
    for (const name of ['confirmation', 'recovery']) {
      expect(readFileSync(path.join(root, `supabase/templates/${name}.html`), 'utf8'), name).toContain(`mailto:${SUPPORT_EMAIL}`);
    }
  });
});
