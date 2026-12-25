import { AUDIENCES, homeImage, isAudience, shareImage } from '@/lib/server/share-image';

/** The picture of the front page for each audience: drawn once, with each deployment. */
export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(AUDIENCES).map((audience) => ({ audience }));

export async function GET(_request: Request, { params }: RouteContext<'/og/home/[audience]'>) {
  const { audience } = await params;
  return isAudience(audience) ? shareImage(homeImage(audience), 'site') : new Response(null, { status: 404 });
}
