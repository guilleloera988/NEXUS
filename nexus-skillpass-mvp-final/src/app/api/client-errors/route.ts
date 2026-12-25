import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { isBrowserNoise, routePattern } from '@/lib/error-scrub';
import { getSession } from '@/lib/server/backend';
import { appOrigin } from '@/lib/server/env';
import { recordError } from '@/lib/server/error-log';
import { clientNetwork, limitAttempts, LIMITS } from '@/lib/server/rate-limit';

/** Browser error reports (lib/client-error.ts) for the error log. Same-origin, small, limited per network. */
const Report = z.object({
  kind: z.enum(['error', 'unhandledrejection', 'boundary']),
  name: z.string().max(200).default('Error'),
  message: z.string().max(2000),
  stack: z.string().max(8000).default(''),
  path: z.string().max(1000),
});

const empty = (status: number) => new NextResponse(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin && origin !== appOrigin()) return empty(403);
  const text = await request.text();
  if (text.length > 16_000) return empty(413);
  let report: z.infer<typeof Report>;
  try {
    report = Report.parse(JSON.parse(text));
  } catch {
    return empty(400);
  }
  try {
    await limitAttempts([{ rule: LIMITS.clientErrors, id: await clientNetwork() }]);
  } catch {
    return empty(429);
  }
  if (isBrowserNoise(report.message, report.stack, request.nextUrl.origin)) return empty(204);
  const session = await getSession().catch(() => null);
  await recordError({ name: report.name, message: report.message, stack: report.stack }, {
    source: 'client', route: routePattern(report.path), path: report.path,
    userAgent: request.headers.get('user-agent'), demoId: session?.mode === 'demo' ? session.demo.id : null,
  });
  return empty(204);
}
