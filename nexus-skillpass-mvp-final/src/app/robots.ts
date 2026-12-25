import type { MetadataRoute } from 'next';
import { PREVIEW_ROBOTS } from '@/lib/i18n/server';

const origin = () => {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000').origin;
  } catch {
    return 'http://127.0.0.1:3000';
  }
};

/** Areas behind a session. */
const PRIVATE = ['/api/', '/dashboard', '/challenges', '/workspace', '/validations', '/my-skillpass',
  '/profile', '/talent', '/interviews', '/organization', '/notifications', '/admin', '/onboarding', '/login', '/signup', '/auth/'];

/**
 * Public marketing pages are indexable; private areas, verification pages and APIs are not. The robots that draw the
 * preview of a shared link do read credentials, SkillPass pages and invitations: LinkedIn obeys this file, and without
 * them a shared credential would arrive as a bare address.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: ['/', '/demo'], disallow: ['/verify/', '/entrevista/', '/skillpass/', '/join/', '/retos/', '/og/', ...PRIVATE] },
      { userAgent: [...PREVIEW_ROBOTS], allow: '/', disallow: PRIVATE },
    ],
    sitemap: `${origin()}/sitemap.xml`,
  };
}
