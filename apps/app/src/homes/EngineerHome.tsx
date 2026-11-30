import { useQuery } from '@powersync/react';
import { CASH_BOXES_SQL, paidByBox, POSTED_PAYMENTS_SQL, RECENT_VOUCHERS_SQL, type CashBoxRow, type PaymentRow, type RecentVoucherRow } from '@engaz/data';
import { can, sumMoney } from '@engaz/domain';
import { formatDate, type MessageKey } from '@engaz/i18n';
import { Amount, AppText, Clay, Column, Glass, StatusPill } from '@engaz/ui';
import { router, type Href } from 'expo-router';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { HomeGreeting, Line, Section, SoonTile, TileGrid } from './parts';

/** Spec 7.9: custody balance, snap an invoice, attendance, receiving, quantity survey (the engineer phone screen). */
export function EngineerHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const { data: boxes } = useQuery<CashBoxRow>(CASH_BOXES_SQL);
  const { data: payments } = useQuery<PaymentRow>(POSTED_PAYMENTS_SQL);
  const { data: recent } = useQuery<RecentVoucherRow>(RECENT_VOUCHERS_SQL);
  const custody = boxes.filter((box) => box.kind === 'custody' && box.owner_device_id === who.principal.deviceId);
  const paid = paidByBox(payments);
  const paidFromCustody = sumMoney(custody.map((box) => paid.get(box.id) ?? '0.00'));
  return (
    <Column gap={12} testID="home-engineer">
      <HomeGreeting name={who.displayName} />
      <Glass style={{ gap: 6 }}>
        <AppText variant="small" tone="muted">
          {t('home.custody')}
        </AppText>
        {custody.length === 0 ? (
          <AppText tone="muted">{t('home.noCustody')}</AppText>
        ) : (
          <>
            <AppText variant="small">{t('home.custodyPaid')}</AppText>
            <Amount variant="hero" value={paidFromCustody} format={{ fraction: 'drop-zero' }} currency={t('common.currency')} />
            <AppText variant="small" tone="muted">
              {t('home.custodyNote')}
            </AppText>
          </>
        )}
      </Glass>
      <Clay variant="primary" label={`${t('home.snapInvoice')} · ${t('common.comingSoon')}`} disabled />
      {can(who.principal.role, 'pv.write') ? <Clay label={t('vouchers.new')} onPress={() => router.push('/vouchers' as Href)} /> : null}
      <TileGrid>
        <SoonTile icon="users" color="sky" label={t('home.labor')} milestone="M5" />
        <SoonTile icon="package" color="violet" label={t('home.receiving')} milestone="M4" />
        <SoonTile icon="edit-3" color="green" label={t('home.quantities')} milestone="M3" />
      </TileGrid>
      <Section title={t('home.recent')}>
        {recent.map((voucher) => (
          <Line key={voucher.id}>
            <Column gap={2} style={{ flexShrink: 1 }}>
              <AppText weight={500}>{voucher.memo ?? voucher.doc_number ?? t('status.draft')}</AppText>
              <AppText variant="small" tone="muted">
                {formatDate(voucher.doc_date)}
              </AppText>
            </Column>
            <Column gap={2} style={{ alignItems: 'flex-end' }}>
              <Amount value={voucher.amount} format={{ fraction: 'drop-zero' }} weight={600} tone="neg" />
              <StatusPill tone={voucher.status === 'posted' ? 'done' : voucher.status === 'quarantined' ? 'danger' : 'wait'} label={t(`status.${voucher.status}` as MessageKey)} />
            </Column>
          </Line>
        ))}
      </Section>
    </Column>
  );
}
