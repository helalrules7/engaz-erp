import { AppText, Clay, Column, layout, useTheme } from '@engaz/ui';
import { useRef, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { useWhoAmI } from '../who-am-i';
import { BottomTabs } from './BottomTabs';
import { MobileHeader } from './MobileHeader';
import { ShellProvider } from './ShellContext';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

/**
 * Decision D5: the sidebar layout from 900 px (web and desktop), the header and bottom tabs below it (phones). The
 * screens have no page padding of their own: the shell gives it, with the safe-area insets (status bar, home
 * indicator, and the notch side in landscape).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { who, failed, retry } = useWhoAmI();
  const { density } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const flight = useRef(createSingleFlight()).current;
  if (!who) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {failed ? (
          <Column gap={12} style={{ alignItems: 'center' }}>
            <AppText tone="muted" center>
              {t('home.whoError')}
            </AppText>
            <Clay label={t('common.retry')} onPress={() => void flight(async () => retry())} />
          </Column>
        ) : (
          <ActivityIndicator />
        )}
      </View>
    );
  }
  const side = Math.max(insets.left, insets.right);
  return (
    <ShellProvider who={who}>
      {density === 'desktop' ? (
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            gap: 14,
            paddingTop: layout.pagePadding + insets.top,
            paddingBottom: layout.pagePadding + insets.bottom,
            paddingHorizontal: layout.pagePadding + side,
          }}
        >
          <Sidebar />
          <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
            <TopBar />
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>{children}</ScrollView>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <MobileHeader />
          <ScrollView contentContainerStyle={{ gap: 12, paddingHorizontal: layout.pagePadding + side, paddingBottom: layout.mobileContentBottom + insets.bottom + 24 }}>{children}</ScrollView>
          <BottomTabs />
        </View>
      )}
    </ShellProvider>
  );
}
