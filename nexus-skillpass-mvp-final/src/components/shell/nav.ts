import type { Messages } from '@/lib/i18n';
import type { Role } from '@/lib/types';

export type NavIcon =
  | 'home' | 'target' | 'user' | 'badge' | 'check' | 'users' | 'building' | 'bell' | 'chart' | 'shield' | 'list' | 'award' | 'alert' | 'book' | 'briefcase' | 'activity' | 'help';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: number;
  /** Additional path prefixes that mark the item as active */
  match?: string[];
  /** Shorter name for the bar at the bottom of phones, which holds the first four items that have one. */
  short?: string;
  /** Kept apart, at the foot of the menu: about the account, not the work. */
  secondary?: boolean;
}

export function navFor(role: Role, t: Messages, counts: { validations: number; notifications: number }): NavItem[] {
  const N = t.nav;
  const S = N.short;
  const home: NavItem = { href: '/dashboard', label: N.dashboard, short: S.home, icon: 'home' };
  const notifications: NavItem = { href: '/notifications', label: N.notifications, icon: 'bell', badge: counts.notifications, secondary: true };
  const account: NavItem[] = [notifications, { href: '/help', label: N.help, icon: 'help', secondary: true }];
  const profile: NavItem = { href: '/profile', label: N.profile, icon: 'user' };
  const organization: NavItem = { href: '/organization', label: N.organization, icon: 'building' };
  const talent: NavItem = { href: '/talent', label: N.talent, short: S.talent, icon: 'users', match: ['/talent', '/interviews'] };
  const validations: NavItem = { href: '/validations', label: N.validations, short: S.validations, icon: 'check', badge: counts.validations };
  switch (role) {
    case 'student':
      return [
        home,
        { href: '/challenges', label: N.discover, short: S.discover, icon: 'target', match: ['/challenges'] },
        { href: '/challenges?scope=participating', label: N.myChallenges, short: S.myChallenges, icon: 'briefcase', match: ['/workspace'] },
        { href: '/my-skillpass', label: N.mySkillpass, short: S.mySkillpass, icon: 'award', match: ['/my-skillpass', '/interviews'] },
        profile,
        ...account,
      ];
    case 'company':
      return [
        home,
        { href: '/challenges?scope=mine', label: N.myChallenges, short: S.challenges, icon: 'target', match: ['/challenges', '/workspace'] },
        validations,
        talent,
        organization,
        ...account,
      ];
    case 'supervisor':
      return [
        home,
        validations,
        { href: '/challenges?scope=mine', label: N.challenges, short: S.challenges, icon: 'target', match: ['/challenges', '/workspace'] },
        talent,
        organization,
        ...account,
      ];
    case 'university':
      return [
        home,
        { href: '/pilot', label: N.pilot, short: S.pilot, icon: 'list' },
        { href: '/challenges', label: N.challenges, short: S.challenges, icon: 'target' },
        { ...organization, short: S.organization },
        ...account,
      ];
    case 'admin': {
      const A = t.dashboard.admin.sections;
      return [
        { ...home, label: A.overview, icon: 'shield' },
        { href: '/admin/users', label: A.users, icon: 'users' },
        { href: '/admin/organizations', label: A.organizations, short: S.organizations, icon: 'building' },
        { href: '/challenges?scope=all', label: A.challenges, short: S.challenges, icon: 'target', match: ['/challenges', '/workspace'] },
        { href: '/admin/outcomes', label: A.outcomes, icon: 'chart' },
        validations,
        { href: '/admin/credentials', label: A.credentials, icon: 'award' },
        { href: '/admin/competencies', label: A.competencies, icon: 'book' },
        { href: '/talent', label: N.talent, icon: 'users' },
        { href: '/admin/incidents', label: A.incidents, icon: 'alert' },
        { href: '/admin/errors', label: A.errors, icon: 'activity' },
        { href: '/admin/audit', label: A.audit, icon: 'list' },
        notifications,
      ];
    }
  }
}
