import { AppText, Banner, Glass, Row } from '@engaz/ui';
import type { ReactNode } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';

const ENGAZ_ICON = require('../../assets/images/icon.png') as number;

/** The screens before the app opens (sign-in, PIN, blocked, error, A10): one glass card over the amber background. */
export function GateLayout({ title, message, children }: { title: string; message?: string | null; children: ReactNode }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
    >
      <Glass style={{ width: '100%', maxWidth: 440, alignSelf: 'center', gap: 14, padding: 20 }}>
        <Row gap={12}>
          <Image source={ENGAZ_ICON} style={{ width: 44, height: 44, borderRadius: 13 }} accessibilityIgnoresInvertColors />
          <View>
            <AppText variant="title">{t('app.name')}</AppText>
            <AppText variant="small" tone="muted">
              {t('gate.subtitle')}
            </AppText>
          </View>
        </Row>
        <AppText variant="section" accessibilityRole="header">
          {title}
        </AppText>
        {message ? <Banner tone="info" message={message} /> : null}
        {children}
      </Glass>
    </ScrollView>
  );
}
