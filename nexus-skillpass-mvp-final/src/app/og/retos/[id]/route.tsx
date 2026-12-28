import type { NextRequest } from 'next/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { challengeImage, homeImagePath, shareImage } from '@/lib/server/share-image';
import { relativeRedirect } from '@/lib/redirect';
import type { PublicChallenge } from '@/lib/types';

/** The picture of a challenge anybody may read, while its call is there; otherwise, the site's. */
export async function GET(request: NextRequest, { params }: RouteContext<'/og/retos/[id]'>) {
  const { id } = await params;
  const param = request.nextUrl.searchParams.get('demo');
  const data = isUuid(id) ? await publicRead<PublicChallenge>('sp_public_challenge', { id }, param && isUuid(param) ? param : null).catch(() => null) : null;
  return data && !data.closed ? shareImage(challengeImage(data), 'none') : relativeRedirect(homeImagePath());
}
