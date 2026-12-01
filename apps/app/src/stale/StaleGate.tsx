import { usePowerSync, useStatus } from '@powersync/react';
import { pendingWork } from '@engaz/data';
import { daysAgo } from '@engaz/i18n';
import { AppText, Banner, Clay, Glass, Row } from '@engaz/ui';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, View } from 'react-native';
import { errorText, useApp } from '../app-state';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { showStaleWarning, staleNotice } from './stale';
import { exportedText } from '../state/messages';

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
  const [documents, setDocuments] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const notice = staleNotice(status.lastSyncedAt ?? null, now);
  const stale = notice !== null;
  const showStale = showStaleWarning(stale, app.syncBlock !== null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  // pendingWork reads up to 10,001 rows: once when the device turns stale, once on dismiss, once after each export.
  // Never per tick or per status event. null = not read yet or the read failed: the card then shows no count.
  // A request counter drops any result that is not from the latest read; leaving the stale state invalidates reads too.
  const alive = useRef(true);
  const latest = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const refresh = useCallback(() => {
    const request = ++latest.current;
    const current = () => alive.current && request === latest.current;
    pendingWork(db)
      .then((work) => current() && setDocuments(work.documents))
      .catch(() => current() && setDocuments(null));
  }, [db]);
  useEffect(() => {
    if (stale) {
      refresh();
    } else {
      latest.current++;
      setDocuments(null);
    }
  }, [refresh, stale]);

  // Screen readers: the live region announces the card, and focus moves to its title when the card appears.
  const title = useRef<ComponentRef<typeof View>>(null);
  const cardUp = showStale && !dismissed;
  useEffect(() => {
    if (!cardUp) return;
    if (Platform.OS === 'web') {
      title.current?.focus();
    } else {
      const handle = findNodeHandle(title.current);
      if (typeof handle === 'number') AccessibilityInfo.setAccessibilityFocus(handle);
    }
  }, [cardUp]);

  const when = notice ? daysAgo(notice.days, language) : '';
  const body = !notice ? '' : documents === null ? t('stale.bodyNoCount', { when }) : t('stale.body', { when, count: documents });
  const exportButton = (
    <Clay
      label={t('action.exportSyncFile')}
      onPress={() => {
        flight(async () => {
          try {
            setNote(exportedText('action.exported', await app.exportPendingWork()));
          } catch (cause) {
            setNote(errorText(cause));
          }
          refresh();
        }).catch(() => undefined);
      }}
    />
  );
  return (
    <>
      {!showStale ? null : dismissed ? (
        <>
          <Banner tone="warn" message={body}>
            {exportButton}
          </Banner>
          {note ? <Banner tone="info" message={note} /> : null}
        </>
      ) : (
        <Glass testID="stale-warning" accessibilityLiveRegion="polite" style={{ alignSelf: 'center', width: '100%', maxWidth: 560, gap: 12, marginTop: 24 }}>
          <View ref={title} tabIndex={-1}>
            <AppText variant="title" accessibilityRole="header">
              {t('stale.title')}
            </AppText>
          </View>
          <AppText>{body}</AppText>
          <Row gap={8} wrap>
            {exportButton}
            <Clay variant="primary" label={t('common.continue')} onPress={() => {
                setDismissed(true);
                refresh();
              }}
            />
          </Row>
          {note ? <Banner tone="info" message={note} /> : null}
        </Glass>
      )}
      {/* Same place in every state, so the router never remounts when the device turns stale or syncs again. */}
      <View style={{ display: cardUp ? 'none' : 'flex', gap: 12 }}>{children}</View>
    </>
  );
}
