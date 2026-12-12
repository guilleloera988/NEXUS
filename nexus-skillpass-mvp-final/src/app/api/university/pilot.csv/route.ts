import { NextResponse } from 'next/server';
import { read } from '@/lib/server/backend';
import { toCsv } from '@/lib/safety';
import { failureStatus } from '@/lib/server/error-log';
import type { UniversityPilot } from '@/lib/types';

/** CSV of the pilot board, one row per student (same data and authorization as the board). */
export async function GET() {
  try {
    const data = await read<UniversityPilot>('sp_university_pilot');
    if (!data.organization || data.pending || !data.students) return new NextResponse('Forbidden', { status: 403 });
    const goal = data.organization.hours_goal ?? '';
    const header = ['student', 'program', 'semester', 'status', 'verified_hours', 'hours_goal', 'goal_progress_pct', 'credentials', 'no_new_hours_14_days', 'certificate_code', 'certificate_hours', 'demo_data'];
    const rows = data.students.map((s) => [s.full_name, s.career ?? '', s.semester ?? '', s.status, s.verified_hours, goal, s.progress ?? '', s.credentials, s.stalled,
      s.certificate?.code ?? '', s.certificate?.total_hours ?? '', s.is_demo]);
    return new NextResponse(toCsv([header, ...rows]), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="skillpass-pilot-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    const status = failureStatus(error, '/api/university/pilot.csv');
    return new NextResponse(status === 401 ? 'Unauthorized' : 'Error', { status });
  }
}
