import { useQuery } from '@powersync/react';
import { AUDIT_COUNT_SQL, type CountRow } from '@engaz/data';
import type { MessageKey } from '@engaz/i18n';
import { AppText, Column, Num, StatusPill } from '@engaz/ui';
import { useI18n } from '../i18n/I18nProvider';
import type { WhoAmI } from '../who-am-i';
import { HomeGreeting, Line, Section, Tile, TileGrid } from './parts';

/** Spec 6.9, the phase-1 reports; the trial balance and the statements come in M2, the rest in M7. */
const REPORTS: readonly [MessageKey, string][] = [
  ['home.report.trial', 'M2'],
  ['home.report.income', 'M2'],
  ['home.report.position', 'M2'],
  ['home.report.ledger', 'M2'],
  ['home.report.statement', 'M2'],
  ['home.report.profit', 'M3'],
  ['home.report.ipc', 'M3'],
  ['home.report.subs', 'M3'],
  ['home.report.aging', 'M7'],
  ['home.report.cheques', 'M2'],
  ['home.report.cash', 'M2'],
  ['home.report.custody', 'M2'],
  ['home.report.stock', 'M4'],
  ['home.report.labor', 'M5'],
  ['home.report.equipment', 'M6'],
  ['home.report.guarantees', 'M3'],
  ['home.report.held', 'M2'],
];

/** Spec 7.9: the reports index, read only. */
export function AuditorHome({ who }: { who: WhoAmI }) {
  const { t } = useI18n();
  const { data: audit } = useQuery<CountRow>(AUDIT_COUNT_SQL);
  return (
    <Column gap={12} testID="home-auditor">
      <HomeGreeting name={who.displayName} />
      <TileGrid>
        <Tile icon="book-open" color="violet" label={t('home.auditLog')} value={<Num variant="kpi">{audit[0]?.count ?? 0}</Num>} />
      </TileGrid>
      <Section title={t('home.reportsList')}>
        {REPORTS.map(([label, milestone]) => (
          <Line key={label}>
            <AppText>{t(label)}</AppText>
            <StatusPill tone="wait" label={t('home.soonNote', { milestone })} />
          </Line>
        ))}
      </Section>
    </Column>
  );
}
