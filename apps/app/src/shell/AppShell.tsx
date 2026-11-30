import { AppText, Clay, Column, layout, useTheme } from '@engaz/ui';
import { useRef, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { useWhoAmI } from '../who-am-i';
import { BottomTabs } from './BottomTabs';
import { PaletteHost } from './CommandPalette';
import { MobileHeader } from './MobileHeader';
import { ShellProvider } from './ShellContext';
import { StaleGate } from '../stale/StaleGate';
import { Sidebar } from './Sidebar';
import { SyncBlockBanner } from './SyncBlockBanner';
import { TopBar } from './TopBar';

/**
 * Decision D5: the sidebar layout from 900 px (web and desktop), the header and bottom tabs below it (phones). The
 * screens have no page padding of their own: the shell gives it, with the safe-area insets (status bar, home
 * indicator, and the notch side in landscape). The one user read (useWhoAmI) lives here; screens take it from useShell.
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
          <Column gap={12} style={{ alignItems: 'center' }} testID="home-error">
            <AppText tone="muted" center>
              {t('home.whoError')}
            </AppText>
            <Clay label={t('common.retry')} onPress={() => void flight(async () => retry())} />
          </Column>
        ) : (
          <View accessibilityLabel={t('home.loading')} accessibilityRole="progressbar">
            <ActivityIndicator />
          </View>
        )}
      </View>
    );
  }
  const desktop = density === 'desktop';
  const side = Math.max(insets.left, insets.right);
  const frame: ViewStyle = desktop
    ? { flex: 1, flexDirection: 'row', gap: 14, paddingTop: layout.pagePadding + insets.top, paddingBottom: layout.pagePadding + insets.bottom, paddingHorizontal: layout.pagePadding + side }
    : { flex: 1 };
  const content: ViewStyle = desktop
    ? { gap: 12, paddingBottom: 24 }
    : { gap: 12, paddingHorizontal: layout.pagePadding + side, paddingBottom: layout.mobileContentBottom + insets.bottom + 24 };
  // The content keeps one place in the tree in both layouts; crossing 900 px swaps only the chrome around it, so the
  // open screen is not remounted and keeps what was typed in it. The paused-sync banner (final review C1) sits at the
  // top of that content on every screen, never over the navigation. It keeps its own place (rendering nothing while
  // sync runs), so showing or clearing it never remounts the open screen.
  return (
    <ShellProvider who={who}>
      <PaletteHost />
      <View style={frame}>
        {desktop ? <Sidebar /> : null}
        <View style={{ flex: 1, minWidth: 0, gap: desktop ? 12 : 0 }}>
          {desktop ? <TopBar /> : <MobileHeader />}
          <ScrollView contentContainerStyle={content}>
            <SyncBlockBanner />
            <StaleGate>{children}</StaleGate>
          </ScrollView>
        </View>
        {desktop ? null : <BottomTabs />}
      </View>
    </ShellProvider>
  );
}
