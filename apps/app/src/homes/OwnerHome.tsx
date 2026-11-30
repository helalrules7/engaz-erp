import { useQuery } from '@powersync/react';
import { companyIdentityFromRow, COMPANY_SQL, DRAFT_VOUCHERS_SQL, POSTED_PAYMENTS_SQL, PROJECTS_SQL, type CompanyRow, type CountRow, type PaymentRow, type ProjectRow } from '@engaz/data';
import { sumMoney } from '@engaz/domain';
import { Amount, AppText, Column, Num } from '@engaz/ui';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { DeviceHealthCard } from './DeviceHealthCard';
import { HomeGreeting, Line, Section, SoonSection, Tile, TileGrid } from './parts';
import { useDeviceHealth } from './use-device-health';

/** Spec 7.9: the big numbers, the approvals and project profitability. */
export function OwnerHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const health = useDeviceHealth();
  const { data: payments } = useQuery<PaymentRow>(POSTED_PAYMENTS_SQL);
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const { data: drafts } = useQuery<CountRow>(DRAFT_VOUCHERS_SQL);
  const { data: company } = useQuery<CompanyRow>(COMPANY_SQL);
  const limitsSet = companyIdentityFromRow(company[0]).limitsConfigured;
  return (
    <Column gap={12} testID="home-owner">
      <HomeGreeting name={who.displayName} />
      <TileGrid>
        <Tile
          icon="dollar-sign"
          color="amber"
          label={t('home.paidVouchers')}
          value={<Amount variant="kpi" value={sumMoney(payments.map((row) => row.amount))} format={{ fraction: 'drop-zero' }} currency={t('common.currency')} />}
        />
        <Tile icon="briefcase" color="violet" label={t('home.projects')} value={<Num variant="kpi">{projects.length}</Num>} />
        <Tile icon="file-text" color="sky" label={t('home.drafts')} value={<Num variant="kpi">{drafts[0]?.count ?? 0}</Num>} />
        <Tile
          icon="check-circle"
          color={limitsSet ? 'green' : 'rose'}
          label={t('home.limits')}
          value={
            <AppText variant="section" tone={limitsSet ? 'pos' : 'neg'}>
              {limitsSet ? t('home.limitsSet') : t('home.limitsUnset')}
            </AppText>
          }
        />
      </TileGrid>
      <SoonSection title={t('home.approvals')} milestone="M2" />
      <Section title={t('home.profitability')}>
        {projects.map((project) => (
          <Line key={project.id}>
            <AppText>
              {project.code} · {project.name}
            </AppText>
            <AppText tone="muted">{t('common.dash')}</AppText>
          </Line>
        ))}
        <AppText variant="small" tone="muted">
          {t('home.soonNote', { milestone: 'M3' })}
        </AppText>
      </Section>
      <DeviceHealthCard health={health} />
    </Column>
  );
}
