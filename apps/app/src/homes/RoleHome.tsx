import { Clay, Column, AppText } from '@engaz/ui';
import { useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { useWhoAmI } from '../who-am-i';
import { AccountantHome } from './AccountantHome';
import { AuditorHome } from './AuditorHome';
import { EngineerHome } from './EngineerHome';
import { OwnerHome } from './OwnerHome';
import { StorekeeperHome } from './StorekeeperHome';
import { TreasurerHome } from './TreasurerHome';

/** Decision 20: a different home for each of the six roles, on every device. */
export function RoleHome() {
  const { t } = useI18n();
  const { who, failed, retry } = useWhoAmI();
  const flight = useRef(createSingleFlight()).current;
  if (!who) {
    if (failed) {
      return (
        <Column gap={12} style={{ padding: 24 }} testID="home-error">
          <AppText tone="muted">{t('home.whoError')}</AppText>
          <Clay label={t('common.retry')} onPress={() => void flight(async () => retry())} />
        </Column>
      );
    }
    return (
      <View style={{ padding: 24 }} accessibilityLabel={t('home.loading')} accessibilityRole="progressbar">
        <ActivityIndicator />
      </View>
    );
  }
  switch (who.principal.role) {
    case 'owner':
      return <OwnerHome who={who} />;
    case 'accountant':
      return <AccountantHome who={who} />;
    case 'treasurer':
      return <TreasurerHome who={who} />;
    case 'storekeeper':
      return <StorekeeperHome who={who} />;
    case 'engineer':
      return <EngineerHome who={who} />;
    case 'auditor':
      return <AuditorHome who={who} />;
  }
}
