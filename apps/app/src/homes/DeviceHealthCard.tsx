import { daysAgo } from '@engaz/i18n';
import { AppText, StatusPill } from '@engaz/ui';
import { ActivityIndicator } from 'react-native';
import { useI18n } from '../i18n/I18nProvider';
import type { DeviceHealthProblem, LateDevice } from './device-health';
import { Line, Section } from './parts';

/** Decision D9: the accountant's and the owner's view of devices past the 7-day line. Never locks anything. */
export function DeviceHealthCard({ health }: { health: { late: LateDevice[] | null; problem: DeviceHealthProblem | null } }) {
  const { t, language } = useI18n();
  let body;
  if (health.problem) {
    const key = health.problem === 'forbidden' ? 'home.devicesForbidden' : health.problem === 'server' ? 'home.devicesServerError' : 'home.devicesOnline';
    body = <AppText tone="muted">{t(key)}</AppText>;
  }
  else if (health.late === null) body = <ActivityIndicator />;
  else if (health.late.length === 0) body = <StatusPill tone="ok" label={t('home.allDevicesFine')} />;
  else
    body = health.late.map((device) => (
      <Line key={device.code}>
        <AppText style={{ flexShrink: 1 }}>
          {device.days === null
            ? t('home.deviceNever', { code: device.code, name: device.name })
            : t('home.deviceLate', { code: device.code, name: device.name, when: daysAgo(device.days, language) })}
        </AppText>
        <StatusPill tone="offline" label={t('devices.stale')} />
      </Line>
    ));
  return (
    <Section title={t('home.devicesHealth')} glass>
      {body}
    </Section>
  );
}
