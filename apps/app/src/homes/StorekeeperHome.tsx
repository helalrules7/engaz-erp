import { useQuery } from '@powersync/react';
import { MY_WAREHOUSES_SQL, type WarehouseRow } from '@engaz/data';
import { AppText, Column, Num } from '@engaz/ui';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { HomeGreeting, Line, Section, SoonTile, Tile, TileGrid } from './parts';

/** Spec 7.9: stock and shortage alerts, notes waiting, transfers (M4); the stores this device owns today. */
export function StorekeeperHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const { data: warehouses } = useQuery<WarehouseRow>(MY_WAREHOUSES_SQL, [who.principal.deviceId]);
  return (
    <Column gap={12} testID="home-storekeeper">
      <HomeGreeting name={who.displayName} />
      <TileGrid>
        <Tile icon="package" color="amber" label={t('home.myWarehouses')} value={<Num variant="kpi">{warehouses.length}</Num>} />
        <SoonTile icon="alert-triangle" color="rose" label={t('home.stockAlerts')} milestone="M4" />
        <SoonTile icon="clipboard" color="sky" label={t('home.pendingNotes')} milestone="M4" />
        <SoonTile icon="truck" color="violet" label={t('home.transfers')} milestone="M4" />
      </TileGrid>
      <Section title={t('home.myWarehouses')}>
        {warehouses.length === 0 ? <AppText tone="muted">{t('home.noWarehouses')}</AppText> : null}
        {warehouses.map((warehouse) => (
          <Line key={warehouse.id}>
            <AppText>{warehouse.name}</AppText>
          </Line>
        ))}
      </Section>
    </Column>
  );
}
