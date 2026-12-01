import { Banner, Clay } from '@engaz/ui';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { canPasswordLogin } from '../state/sync-block';
import { exportedText } from '../state/messages';

/**
 * Final review C1: while sync is paused (expired session, a user disabled and enabled again, a revoked or unknown
 * device), every screen says why and offers the ways on: a password login, which resumes sync as the same device, and
 * a sync file of the waiting work. Local work goes on under it (local-work rule). Nothing renders while sync runs.
 */
export function SyncBlockBanner() {
  const app = useApp();
  const { t } = useI18n();
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // The export and the password login never overlap, and neither runs twice.
  const flight = useRef(createSingleFlight()).current;

  if (app.syncBlock === null) return null;

  const exportFile = () =>
    void flight(async () => {
      setExporting(true);
      setNote(null);
      try {
        setNote(exportedText('action.exported', await app.exportPendingWork()));
      } catch (cause) {
        setNote(errorText(cause));
      } finally {
        setExporting(false);
      }
    });

  return (
    <View testID="sync-block" style={{ gap: 12 }}>
      <Banner tone="warn" message={app.syncBlock}>
        {canPasswordLogin(app.syncBlockKind) ? (
          <Clay testID="sync-block-login" label={t('action.passwordLogin')} disabled={exporting} onPress={() => void flight(async () => app.reauthenticate())} />
        ) : null}
        <Clay testID="sync-block-export" label={t('action.exportSyncFile')} busy={exporting} onPress={exportFile} />
      </Banner>
      {note ? <Banner tone="info" message={note} /> : null}
    </View>
  );
}
