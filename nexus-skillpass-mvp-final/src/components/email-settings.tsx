'use client';

import { setEmailSettings } from '@/actions/email';
import { ActionForm, Checkbox, Field, SubmitButton } from '@/components/ui/form';
import { SettingsSection } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n/client';

/** On/off and language of the e-mail notices (shown only where the deployment sends e-mail). */
export function EmailSettingsCard({ settings }: { settings: { enabled: boolean; locale: 'es' | 'en' | null } }) {
  const { t } = useI18n();
  const E = t.email.settings;
  return (
    <div className="mt-10 border-t border-ink-200 pt-8">
      <SettingsSection id="email-settings" title={E.title} text={E.text}>
        <ActionForm action={setEmailSettings} success={E.saved} className="card card-pad space-y-4">
          <Checkbox name="enabled" label={E.enabled} defaultChecked={settings.enabled} />
          <Field as="select" name="locale" label={E.language} className="max-w-xs" defaultValue={settings.locale ?? ''}
            options={[{ value: '', label: E.auto }, { value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} />
          <SubmitButton className="btn-dark" pendingLabel={E.saving}>{E.save}</SubmitButton>
        </ActionForm>
      </SettingsSection>
    </div>
  );
}
