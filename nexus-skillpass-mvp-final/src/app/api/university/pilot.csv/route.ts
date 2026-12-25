import { NextResponse } from 'next/server';
import { mexicoToday } from '@/lib/format';
import { getMessages } from '@/lib/i18n/server';
import { read } from '@/lib/server/backend';
import { toCsv } from '@/lib/safety';
import { failureStatus } from '@/lib/server/error-log';
import type { UniversityPilot } from '@/lib/types';

/** CSV of the pilot board, one row per student, in the reader's language (same data and authorization as the board). */
export async function GET() {
  try {
    const data = await read<UniversityPilot>('sp_university_pilot');
    if (!data.organization || data.pending || !data.students) return new NextResponse('Forbidden', { status: 403 });
    const { t } = await getMessages();
    const C = t.pilot.csv;
    const yesNo = (value: boolean) => (value ? t.common.yes : t.common.no);
    const goal = data.organization.hours_goal ?? '';
    const header = [C.student, C.program, C.semester, C.status, C.hours, C.goal, C.progress, C.credentials, C.stalled, C.certificate, C.certificateHours, C.certificateCurrent, C.demo];
    const rows = data.students.map((s) => [s.full_name, s.career ?? '', s.semester ?? '', t.pilot.status[s.status], s.verified_hours, goal, s.progress ?? '', s.credentials, yesNo(s.stalled),
      s.certificate?.code ?? '', s.certificate?.total_hours ?? '', s.certificate ? yesNo(s.certificate.current !== false) : '', yesNo(s.is_demo)]);
    return new NextResponse(toCsv([header, ...rows]), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${C.file}-${mexicoToday()}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    const status = failureStatus(error, '/api/university/pilot.csv');
    return new NextResponse(status === 401 ? 'Unauthorized' : 'Error', { status });
  }
}
