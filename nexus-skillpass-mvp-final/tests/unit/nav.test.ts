import { describe, expect, it } from 'vitest';
import { navFor } from '@/components/shell/nav';
import { dictionaries } from '@/lib/i18n';
import type { Role } from '@/lib/types';

const ROLES: Role[] = ['student', 'company', 'supervisor', 'university', 'admin'];
const menu = (role: Role) => navFor(role, dictionaries.es, { validations: 2, notifications: 3 });

describe('the menu of each role', () => {
  it('leads everybody to their home and their notices, with how many are unread', () => {
    for (const role of ROLES) {
      expect(menu(role)[0].href, role).toBe('/dashboard');
      expect(menu(role).find((item) => item.href === '/notifications'), role).toMatchObject({ badge: 3, secondary: true });
    }
  });

  it('gives phones four places at the bottom, and never the same place twice', () => {
    for (const role of ROLES) {
      const items = menu(role);
      expect(items.filter((item) => item.short).length, role).toBeGreaterThanOrEqual(4);
      expect(new Set(items.map((item) => item.href)).size, role).toBe(items.length);
      expect(new Set(items.map((item) => item.label)).size, role).toBe(items.length);
    }
  });
});
