import type { NextRequest } from 'next/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { isJoinToken } from '@/lib/join-link';
import { homeImagePath, joinImage, shareImage } from '@/lib/server/share-image';
import { relativeRedirect } from '@/lib/redirect';
import type { PublicJoinLink } from '@/lib/types';

/** The picture of a university's invitation, while its link works; otherwise, the site's. */
export async function GET(request: NextRequest, { params }: RouteContext<'/og/join/[token]'>) {
  const { token } = await params;
  const param = request.nextUrl.searchParams.get('demo');
  const data = isJoinToken(token) ? await publicRead<PublicJoinLink>('sp_public_join_link', { token }, param && isUuid(param) ? param : null).catch(() => null) : null;
  return data ? shareImage(joinImage(data), 'none') : relativeRedirect(homeImagePath());
}
