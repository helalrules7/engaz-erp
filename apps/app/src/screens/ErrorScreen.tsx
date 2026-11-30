import { AppText, Banner, Clay } from '@engaz/ui';
import { useRef, useState } from 'react';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { GateLayout } from './GateLayout';

/**
 * The local data could not be opened or read. Final review M2: "try again" first (a keystore that was not ready after a
 * reboot, a web database another tab holds); the guarded wipe stays the last way out and warns before anything is lost.
 */
export function ErrorScreen({ message }: { message: string }) {
  const { t } = useI18n();
  const app = useApp();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;

  async function run(action: () => Promise<void>): Promise<void> {
    await flight(async () => {
      setBusy(true);
      setNote(null);
      try {
        await action();
      } catch (cause) {
        setNote(errorText(cause));
      } finally {
        setBusy(false);
      }
    });
  }

  return (
    <GateLayout title={t('error.title')} message={message}>
      <AppText>{t('error.body')}</AppText>
      <Clay variant="primary" label={t('common.retry')} busy={busy} onPress={() => void run(() => app.retryBoot())} />
      <Clay variant="danger" label={t('action.wipeDevice')} disabled={busy} onPress={() => void run(() => app.wipe())} />
      {note ? <Banner tone="danger" message={note} /> : null}
    </GateLayout>
  );
}
