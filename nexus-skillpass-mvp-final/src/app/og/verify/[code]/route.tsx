import type { NextRequest } from 'next/server';
import { publicRead } from '@/lib/server/backend';
import { isUuid } from '@/lib/server/demo-session';
import { certificateImage, credentialImage, homeImagePath, shareImage } from '@/lib/server/share-image';
import { relativeRedirect } from '@/lib/redirect';
import type { PublicCertificate, PublicVerification } from '@/lib/types';

/** The picture of a credential or an hours certificate that can be checked now; for any other code, the site's. */
export async function GET(request: NextRequest, { params }: RouteContext<'/og/verify/[code]'>) {
  const code = (await params).code.toUpperCase();
  const param = request.nextUrl.searchParams.get('demo');
  const demo = param && isUuid(param) ? param : null;
  if (/^CST-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(code)) {
    const data = await publicRead<PublicCertificate>('sp_public_hour_certificate', { code }, demo).catch(() => null);
    if (data?.status === 'active' && data.certificate) return shareImage(certificateImage(data.certificate), 'none');
  } else if (/^SKP-\d{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(code)) {
    const data = await publicRead<PublicVerification>('sp_public_credential', { code }, demo).catch(() => null);
    if (data?.verification.status === 'valid') return shareImage(credentialImage(data), 'none');
  }
  return relativeRedirect(homeImagePath());
}
