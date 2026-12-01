import { Banner, Clay } from '@engaz/ui';
import { useRef, useState } from 'react';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { GateLayout } from './GateLayout';
import { exportedText } from '../state/messages';

/** Data that has to leave as a sync file before this installation may be wiped (C3, review I7, local-work rule). */
export function BlockedScreen({ message }: { message: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [note, setNote] = useState<string | null>(null);

  const [running, setRunning] = useState<'export' | 'wipe' | null>(null);
  const flight = useRef(createSingleFlight()).current;

  // Export and wipe never overlap, and neither runs twice.
  async function run(which: 'export' | 'wipe', action: () => Promise<void>): Promise<void> {
    await flight(async () => {
      setRunning(which);
      setNote(null);
      try {
        await action();
      } catch (cause) {
        setNote(errorText(cause));
      } finally {
        setRunning(null);
      }
    });
  }

  return (
    <GateLayout title={t('blocked.title')} message={message}>
      <Clay variant="primary" label={t('action.exportSyncFile')} busy={running === 'export'} disabled={running === 'wipe'} onPress={() => void run('export', async () => setNote(exportedText('action.exported', await app.exportPendingWork())))} />
      <Clay variant="danger" label={t('action.wipeDevice')} busy={running === 'wipe'} disabled={running === 'export'} onPress={() => void run('wipe', () => app.wipe())} />
      {note ? <Banner tone="info" message={note} /> : null}
    </GateLayout>
  );
}
