import { cairoToday } from '@engaz/domain';
import { formatShortDate, formatTime } from '@engaz/i18n';
import { AppText, Glass, StatusPill, useTheme } from '@engaz/ui';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { useSyncLamp } from './use-sync-lamp';

/**
 * Spec 9.3: always visible; tap for the reason and the last sync time. The reason opens over the screen, not inside
 * the header row: the longest reasons are the ones people tap for, and inline they pushed the phone header apart.
 */
export function SyncLamp() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, lastSyncedAt } = useSyncLamp();
  const [open, setOpen] = useState(false);
  const label = t(state.label, state.params);
  const last = lastSyncedAt ? t('lamp.lastSync', { time: `${formatShortDate(cairoToday(lastSyncedAt))} ${formatTime(lastSyncedAt)}` }) : t('lamp.neverSynced');
  return (
    <>
      <Pressable testID="sync-lamp" accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen((value) => !value)}>
        <StatusPill tone={state.tone} label={label} dot />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, alignItems: 'center', paddingTop: insets.top + 64, paddingHorizontal: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={() => setOpen(false)}
            style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: palette.overlay }}
          />
          <Glass style={{ width: '100%', maxWidth: 340, gap: 6 }}>
            <StatusPill tone={state.tone} label={label} dot />
            {state.detail ? <AppText variant="small">{t(state.detail)}</AppText> : null}
            <AppText variant="small" tone="muted">
              {last}
            </AppText>
          </Glass>
        </View>
      </Modal>
    </>
  );
}
