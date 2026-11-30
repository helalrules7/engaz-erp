import { usePowerSync, useStatus } from '@powersync/react';
import { pendingWork } from '@engaz/data';
import { daysAgo } from '@engaz/i18n';
import { AppText, Banner, Clay, Glass, Row } from '@engaz/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { staleNotice } from './stale';

const CLOCK_MS = 60_000;

/**
 * Decision D9: once per app start a full card, then a banner until the device syncs. Never blocks work (spec 5.12).
 * Review I7: the children (the router's <Slot/>) stay mounted under the card, only hidden; unmounting them would make
 * every router.push from the sidebar, the tabs or the top bar fail while the card is up.
 */
export function StaleGate({ children }: { children: ReactNode }) {
  const db = usePowerSync();
  const status = useStatus();
  const app = useApp();
  const { t, language } = useI18n();
  const flight = useRef(createSingleFlight()).current;
  const [now, setNow] = useState(() => new Date());
  const [dismissed, setDismissed] = useState(false);
  const [documents, setDocuments] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const notice = staleNotice(status.lastSyncedAt ?? null, now);
  const stale = notice !== null;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  // pendingWork reads up to 10,001 rows: once when the device turns stale, never on a status event or a clock tick.
  useEffect(() => {
    if (!stale) return;
    let alive = true;
    pendingWork(db)
      .then((work) => alive && setDocuments(work.documents))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [db, stale]);

  const body = notice ? t('stale.body', { when: daysAgo(notice.days, language), count: documents }) : '';
  const cardUp = stale && !dismissed;
  const exportButton = (
    <Clay
      label={t('action.exportSyncFile')}
      onPress={() => {
        flight(async () => {
          try {
            setNote(t('action.exported', { count: await app.exportPendingWork() }));
          } catch (cause) {
            setNote(errorText(cause));
          }
        }).catch(() => undefined);
      }}
    />
  );
  return (
    <>
      {!stale ? null : dismissed ? (
        <Banner tone="warn" message={note ?? body}>
          {exportButton}
        </Banner>
      ) : (
        <Glass testID="stale-warning" style={{ alignSelf: 'center', width: '100%', maxWidth: 560, gap: 12, marginTop: 24 }}>
          <AppText variant="title" accessibilityRole="header">
            {t('stale.title')}
          </AppText>
          <AppText>{body}</AppText>
          <Row gap={8} wrap>
            {exportButton}
            <Clay variant="primary" label={t('common.continue')} onPress={() => setDismissed(true)} />
          </Row>
          {note ? <Banner tone="info" message={note} /> : null}
        </Glass>
      )}
      {/* Same place in every state, so the router never remounts when the device turns stale or syncs again. */}
      <View style={{ display: cardUp ? 'none' : 'flex', gap: 12 }}>{children}</View>
    </>
  );
}
