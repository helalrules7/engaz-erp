import { Banner, Clay } from '@engaz/ui';
import { useState } from 'react';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { GateLayout } from './GateLayout';

/** Data that has to leave as a sync file before this installation may be wiped (C3, review I7, local-work rule). */
export function BlockedScreen({ message }: { message: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [note, setNote] = useState<string | null>(null);

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (cause) {
      setNote(errorText(cause));
    }
  }

  return (
    <GateLayout title={t('blocked.title')} message={message}>
      <Clay variant="primary" label={t('action.exportSyncFile')} onPress={() => void run(async () => setNote(t('action.exported', { count: await app.exportPendingWork() })))} />
      <Clay variant="danger" label={t('action.wipeDevice')} onPress={() => void run(() => app.wipe())} />
      {note ? <Banner tone="info" message={note} /> : null}
    </GateLayout>
  );
}
