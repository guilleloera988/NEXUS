'use client';

import { Flag } from 'lucide-react';
import { useI18n } from '@/lib/i18n/client';
import { ReportIncidentForm } from './profile-client';
import { Dialog } from './ui/interactive';

/** "Reportar un problema": always at hand, never in the way. The form opens only when somebody needs it. */
export function ReportIncident({ entityType, entityId }: { entityType: string; entityId?: string }) {
  const { t } = useI18n();
  return (
    <Dialog title={t.incidents.title} triggerClassName="btn-ghost btn-sm -ml-3 font-semibold text-ink-600" trigger={<><Flag className="size-4" aria-hidden /> {t.incidents.title}</>}>
      <ReportIncidentForm entityType={entityType} entityId={entityId} />
    </Dialog>
  );
}
