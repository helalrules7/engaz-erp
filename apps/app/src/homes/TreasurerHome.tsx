import { useQuery } from '@powersync/react';
import { CASH_BOXES_SQL, DRAFT_VOUCHERS_SQL, paidByBox, POSTED_PAYMENTS_SQL, type CashBoxRow, type CountRow, type PaymentRow } from '@engaz/data';
import { can, sumMoney } from '@engaz/domain';
import type { MessageKey } from '@engaz/i18n';
import { Amount, AppText, Clay, Column, Num, Row, StatusPill } from '@engaz/ui';
import { router, type Href } from 'expo-router';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { HomeGreeting, Line, Section, SoonTile, Tile, TileGrid } from './parts';

/** Spec 7.9: cash and bank boxes, cheques due, vouchers waiting. "Paid from it" until balances arrive in M2 (D17). */
export function TreasurerHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const { data: boxes } = useQuery<CashBoxRow>(CASH_BOXES_SQL);
  const { data: payments } = useQuery<PaymentRow>(POSTED_PAYMENTS_SQL);
  const { data: drafts } = useQuery<CountRow>(DRAFT_VOUCHERS_SQL);
  const paid = paidByBox(payments);
  return (
    <Column gap={12} testID="home-treasurer">
      <HomeGreeting name={who.displayName} />
      <TileGrid>
        <Tile icon="archive" color="amber" label={t('home.cashBoxes')} value={<Num variant="kpi">{boxes.length}</Num>} />
        <Tile
          icon="dollar-sign"
          color="violet"
          label={t('home.paidVouchers')}
          value={<Amount variant="kpi" value={sumMoney(payments.map((row) => row.amount))} format={{ fraction: 'drop-zero' }} currency={t('common.currency')} />}
        />
        <Tile icon="file-text" color="sky" label={t('home.drafts')} value={<Num variant="kpi">{drafts[0]?.count ?? 0}</Num>} />
        <SoonTile icon="credit-card" color="rose" label={t('home.dueCheques')} milestone="M2" />
      </TileGrid>
      <Section title={t('home.cashBoxes')}>
        {boxes.map((box) => (
          <Line key={box.id}>
            <Row gap={8} style={{ flexShrink: 1 }}>
              <AppText weight={600}>{box.name}</AppText>
              <StatusPill tone="upload" label={t(`home.kind.${box.kind}` as MessageKey)} />
              {box.owner_device_id === who.principal.deviceId ? <StatusPill tone="ok" label={t('home.onThisDevice')} /> : null}
            </Row>
            <Row gap={6}>
              <AppText variant="small" tone="muted">
                {t('home.paidFrom')}
              </AppText>
              <Amount value={paid.get(box.id) ?? '0.00'} weight={600} />
            </Row>
          </Line>
        ))}
      </Section>
      {can(who.principal.role, 'pv.write') ? <Clay variant="primary" label={t('vouchers.new')} onPress={() => router.push('/vouchers' as Href)} /> : null}
    </Column>
  );
}
