import { useQuery } from '@powersync/react';
import { companyDisplayName, companyIdentityFromRow, COMPANY_SQL, type CompanyRow } from '@engaz/data';
import { AppText, Row } from '@engaz/ui';
import { Image, View } from 'react-native';
import { useI18n } from '../i18n/I18nProvider';

const ENGAZ_ICON = require('../../assets/images/icon.png') as number;

/** The company the owner named in settings (D12, D13); until then the ENGAZ mark and name, never a made-up company. */
export function CompanyBrand({ compact }: { compact: boolean }) {
  const { t, language } = useI18n();
  const { data } = useQuery<CompanyRow>(COMPANY_SQL);
  const identity = companyIdentityFromRow(data[0]);
  const name = companyDisplayName(identity, language) ?? t('app.name');
  return (
    <Row gap={10}>
      <Image source={identity.logoDataUrl ? { uri: identity.logoDataUrl } : ENGAZ_ICON} style={{ width: 34, height: 34, borderRadius: 11 }} accessibilityIgnoresInvertColors />
      {compact ? null : (
        <View style={{ flexShrink: 1 }}>
          <AppText weight={600} numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="small" tone="muted">
            {t('brand.subtitle')}
          </AppText>
        </View>
      )}
    </Row>
  );
}
