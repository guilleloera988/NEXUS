import { NextResponse } from 'next/server';
import { getSession, read } from '@/lib/server/backend';
import { failureStatus } from '@/lib/server/error-log';
import { LIMITS, limitAttempts } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

/** "Descargar mis datos": everything SkillPass holds about the signed-in person, as one JSON file (right of access). */
export async function GET() {
  const session = await getSession();
  if (!session) return fail(401, 'auth_required');
  try {
    await limitAttempts([{ rule: LIMITS.dataExport, id: session.userId }]);
  } catch {
    return fail(429, 'rate_limited');
  }
  try {
    const data = await read<Record<string, unknown>>('sp_export_my_data');
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="skillpass-mis-datos-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    const status = failureStatus(error, '/api/me/export');
    return fail(status, status === 401 ? 'auth_required' : 'unexpected');
  }
}
