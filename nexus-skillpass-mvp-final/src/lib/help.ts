/*
 * Help center (/help, improvement B7): a guide per role and frequent questions. The texts live in messages.help (both
 * languages, same order); this file says where each step and answer leads, so tests/unit/help.test.ts can check that
 * every link reaches a page that exists.
 */
export const HELP_ROLES = ['student', 'company', 'supervisor', 'university'] as const;
export type HelpRole = (typeof HELP_ROLES)[number];

export const isHelpRole = (role: unknown): role is HelpRole => (HELP_ROLES as readonly unknown[]).includes(role);

/** Where each step of a role's guide happens, in the order of messages.help.roles[role].steps. */
export const HELP_STEP_LINKS: Record<HelpRole, readonly string[]> = {
  student: ['/signup', '/profile?edit=1', '/challenges', '/challenges?scope=participating', '/challenges?scope=participating', '/my-skillpass'],
  company: ['/organization', '/organization', '/challenges/new', '/challenges?scope=mine', '/validations', '/talent'],
  supervisor: ['/dashboard', '/mfa', '/validations', '/validations', '/validations'],
  university: ['/organization', '/organization#join-link', '/dashboard', '/pilot', '/verify'],
};

/** Frequent questions by topic (texts in messages.help.faq[id]); `href` is where the answer's link goes. */
export const HELP_FAQ: readonly { section: 'account' | 'skillpass' | 'privacy' | 'organizations'; items: readonly { id: string; href?: string }[] }[] = [
  { section: 'account', items: [
    { id: 'confirmEmail', href: '/login' }, { id: 'linkExpired', href: '/login' }, { id: 'forgotPassword', href: '/forgot-password' },
    { id: 'secondFactor' }, { id: 'invitation', href: '/signup' },
  ] },
  { section: 'skillpass', items: [{ id: 'cost' }, { id: 'paid', href: '/challenges' }, { id: 'owner' }, { id: 'vath' }, { id: 'verify', href: '/verify' }, { id: 'official' }, { id: 'newChallenges', href: '/challenges' }, { id: 'share', href: '/my-skillpass' }] },
  { section: 'privacy', items: [{ id: 'whoSees', href: '/my-skillpass?tab=privacy' }, { id: 'interviewMe', href: '/my-skillpass?tab=privacy' }, { id: 'myData', href: '/profile' }, { id: 'demo', href: '/demo' }] },
  { section: 'organizations', items: [
    { id: 'orgVerification', href: '/organization' }, { id: 'mustPay' }, { id: 'result' }, { id: 'publish', href: '/challenges/new' }, { id: 'reach', href: '/challenges?scope=mine' }, { id: 'finish', href: '/challenges?scope=mine' }, { id: 'interview', href: '/interviews' }, { id: 'studentMissing', href: '/dashboard' },
  ] },
];

/** Questions from HELP_FAQ that each kind of first-time visitor asks, shown on the landing page (texts in messages.help.faq[id]). */
export const LANDING_FAQ = {
  student: ['cost', 'paid', 'owner', 'official', 'whoSees'],
  company: ['cost', 'mustPay', 'result', 'orgVerification', 'verify'],
  university: ['cost', 'whoSees', 'official', 'studentMissing', 'orgVerification'],
} as const;

/** Cookie that hides the dashboard's "getting started" card in this browser (set by RoleGuideCard, read by the dashboard). */
export const ROLE_GUIDE_COOKIE = 'sp_role_guide';
