import { zonedParts } from '@engaz/domain';
import { AppText, chipGradients, Glass, IconChip, Row, Solid, StatusPill, useTheme, type ChipColor } from '@engaz/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from '../Icon';
import type { IconName } from '../icon-names';
import { useI18n } from '../i18n/I18nProvider';
import { greetingKey } from './greeting';

export function HomeGreeting({ name }: { name: string }) {
  const { t } = useI18n();
  return <AppText variant="section">{t(greetingKey(zonedParts(new Date()).hour), { name })}</AppText>;
}

/** A row of number cards that wraps; each card is at least 210 px wide (the KPI row of the approved screens). */
export function TileGrid({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{children}</View>;
}

export function Tile({ icon, color, label, value, note }: { icon: IconName; color: ChipColor; label: string; value: ReactNode; note?: string }) {
  return (
    <Glass style={{ flexGrow: 1, flexBasis: 210, gap: 7 }}>
      <Row gap={9}>
        <IconChip color={color} size={34}>
          <Icon name={icon} size={16} color={chipGradients[color].text} />
        </IconChip>
        <AppText variant="small" style={{ flexShrink: 1 }}>
          {label}
        </AppText>
      </Row>
      {value}
      {note ? (
        <AppText variant="small" tone="muted">
          {note}
        </AppText>
      ) : null}
    </Glass>
  );
}

/** A module that comes later (decision D17): the card is there, the number is a dash, and it says when. */
export function SoonTile({ icon, color, label, milestone }: { icon: IconName; color: ChipColor; label: string; milestone: string }) {
  const { t } = useI18n();
  return (
    <Tile
      icon={icon}
      color={color}
      label={label}
      value={
        <AppText variant="kpi" tone="muted">
          {t('common.dash')}
        </AppText>
      }
      note={t('home.soonNote', { milestone })}
    />
  );
}

export function Section({ title, children, glass = false }: { title: string; children: ReactNode; glass?: boolean }) {
  const content = (
    <>
      <AppText variant="section" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </>
  );
  return glass ? <Glass style={{ gap: 8 }}>{content}</Glass> : <Solid style={{ gap: 8 }}>{content}</Solid>;
}

export function SoonSection({ title, milestone }: { title: string; milestone: string }) {
  const { t } = useI18n();
  return (
    <Section title={title}>
      <StatusPill tone="wait" label={`${t('common.comingSoon')} · ${t('home.soonNote', { milestone })}`} />
    </Section>
  );
}

/** A divider-separated line inside a Section. */
export function Line({ children }: { children: ReactNode }) {
  const { palette } = useTheme();
  return (
    <Row justify="space-between" wrap style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: palette.divider }}>
      {children}
    </Row>
  );
}
