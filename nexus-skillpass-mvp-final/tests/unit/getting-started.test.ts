import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CompanyDashboard } from '@/components/dashboards/company-dashboard';
import { dictionaries } from '@/lib/i18n';

/** "Primeros pasos" is for a company that is starting: with its first challenge, the next step takes over. */
type Data = Parameters<typeof CompanyDashboard>[0]['data'];
const company = (challenges: number, verified = true): Data => ({
  organization: { id: 'o', name: 'Nova', verification_status: verified ? 'verified' : 'pending', industry: '', location: '' }, can_manage: true,
  stats: { challenges, active: 0, open: 0, completed: 0, participants: 0, pending_applications: 0, pending_validations: 0, evidence_pending: 0, credentials: 0, verified_vath: 0 },
  challenges: [], pending_validations: [], recent_applications: [], observed_talent: [],
});
const render = (data: Data) => renderToStaticMarkup(createElement(CompanyDashboard, { data, t: dictionaries.es, locale: 'es', guide: createElement('p', null, 'PRIMEROS PASOS') }));

describe('the home of a company', () => {
  it('shows the first steps until there is a challenge', () => {
    expect(render(company(0))).toContain('PRIMEROS PASOS');
    expect(render(company(1))).not.toContain('PRIMEROS PASOS');
  });

  it('leads a new company to its first challenge, also while AINDEV verifies it', () => {
    const next = dictionaries.es.dashboard.company.next;
    for (const [data, step] of [[company(0), next.first], [company(0, false), next.pending]] as const) {
      const html = render(data);
      expect(html).toContain(step.title);
      expect(html).toContain('href="/challenges/new"');
    }
  });
});
