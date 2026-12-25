import { NextResponse } from 'next/server';
import type { UniversityData } from '@/components/dashboards/university-dashboard';
import { mexicoToday } from '@/lib/format';
import { getMessages } from '@/lib/i18n/server';
import { read } from '@/lib/server/backend';
import { toCsv } from '@/lib/safety';
import { failureStatus } from '@/lib/server/error-log';

/** CSV export of the university's student results, in the reader's language (same data and authorization as the dashboard). */
export async function GET() {
  try {
    const data = await read<UniversityData>('sp_university_dashboard');
    if (!data.organization || data.pending || !data.students) return new NextResponse('Forbidden', { status: 403 });
    const { t } = await getMessages();
    const C = t.pilot.csv;
    const yesNo = (value: boolean) => (value ? t.common.yes : t.common.no);
    const header = [C.student, C.program, C.semester, C.challenges, C.hours, C.competencies, C.credentials, C.active, C.demo];
    const rows = data.students.map((s) => [s.full_name, s.career, s.semester ?? '', s.challenges, s.verified_vath, s.competencies, s.credentials, yesNo(s.active), yesNo(s.is_demo)]);
    return new NextResponse(toCsv([header, ...rows]), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${C.studentsFile}-${mexicoToday()}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    const status = failureStatus(error, '/api/university/students.csv');
    return new NextResponse(status === 401 ? 'Unauthorized' : 'Error', { status });
  }
}
