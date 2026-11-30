import { useQuery } from '@powersync/react';
import { HELD_VOUCHERS_SQL, PERIODS_SQL, type CountRow, type PeriodRow } from '@engaz/data';
import { AppText, Column, Num, StatusPill } from '@engaz/ui';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { DeviceHealthCard } from './DeviceHealthCard';
import { HomeGreeting, Line, Section, SoonTile, Tile, TileGrid } from './parts';
import { useDeviceHealth } from './use-device-health';

/** Spec 7.9: waiting for your approval, to review, periods and the close list, device health. */
export function AccountantHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const health = useDeviceHealth();
  const { data: held } = useQuery<CountRow>(HELD_VOUCHERS_SQL);
  const { data: periods } = useQuery<PeriodRow>(PERIODS_SQL);
  return (
    <Column gap={12} testID="home-accountant">
      <HomeGreeting name={who.displayName} />
      <TileGrid>
        <SoonTile icon="check-circle" color="amber" label={t('home.approvals')} milestone="M2" />
        <Tile icon="alert-triangle" color="rose" label={t('home.review')} value={<Num variant="count">{held[0]?.count ?? 0}</Num>} note={t('home.reviewNote')} />
        <Tile
          icon="smartphone"
          color="sky"
          label={t('home.lateDevices')}
          value={health.late === null ? <AppText variant="count" tone="muted">{t('common.dash')}</AppText> : <Num variant="count">{health.late.length}</Num>}
        />
        <SoonTile icon="credit-card" color="violet" label={t('home.chequesWeek')} milestone="M2" />
      </TileGrid>
      <Section title={t('home.periods')} glass>
        {periods.map((period) => (
          <Line key={period.id}>
            <Num>{`${String(period.month).padStart(2, '0')}/${period.year}`}</Num>
            <StatusPill tone={period.status === 'closed' ? 'ok' : 'offline'} label={period.status === 'closed' ? t('home.periodClosed') : t('home.periodOpen')} />
          </Line>
        ))}
      </Section>
      <DeviceHealthCard health={health} />
    </Column>
  );
}
