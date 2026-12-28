import type { NextRequest } from 'next/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { homeImagePath, shareImage, skillPassImage } from '@/lib/server/share-image';
import { relativeRedirect } from '@/lib/redirect';
import type { PublicSkillPass } from '@/lib/types';

/** The picture of somebody's public page, while it is public; otherwise, the site's. */
export async function GET(request: NextRequest, { params }: RouteContext<'/og/skillpass/[slug]'>) {
  const { slug } = await params;
  const param = request.nextUrl.searchParams.get('demo');
  const data = /^[a-z0-9][a-z0-9-]{2,90}$/.test(slug) ? await publicRead<PublicSkillPass>('sp_public_skillpass', { slug }, param && isUuid(param) ? param : null).catch(() => null) : null;
  return data ? shareImage(skillPassImage(data), 'none') : relativeRedirect(homeImagePath());
}
