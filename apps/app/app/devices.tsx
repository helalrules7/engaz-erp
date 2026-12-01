import { usePowerSync } from '@powersync/react';
import { getLocalPrincipal, type AdminDevice } from '@engaz/data';
import { wholeDaysSince, type Principal } from '@engaz/domain';
import { daysAgo } from '@engaz/i18n';
import { AppText, Banner, Clay, Column, Row, Solid, StatusPill } from '@engaz/ui';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { api, errorText, useApp } from '../src/app-state';
import { ask } from '../src/ask';
import { deviceView } from '../src/devices/device-view';
import { useI18n } from '../src/i18n/I18nProvider';
import { createSingleFlight } from '../src/state/single-flight';

/**
 * The owner's devices (spec 5.12): stopping a device keeps its data on it; revoke + wipe also wipes it (A6). Which
 * label and buttons each row gets is deviceView's call: a stopped device keeps revoke + wipe (final review M3), and a
 * signed-out one shows "signed out" with no button so its sync files keep applying (review m12, A7).
 */
export default function DevicesScreen() {
  const db = usePowerSync();
  const app = useApp();
  const { t, language } = useI18n();
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [message, setMessage] = useState('');
  const flight = useRef(createSingleFlight()).current;
  const isOwner = principal?.role === 'owner';

  useEffect(() => {
    getLocalPrincipal(db)
      .then(setPrincipal)
      .catch((cause: unknown) => setMessage(errorText(cause)));
  }, [db]);

  async function load(): Promise<void> {
    if (!app.tokens) {
      setMessage(t('devices.needsOnline'));
      return;
    }
    setDevices((await api.listDevices(await app.tokens.getAccessToken())).devices);
  }

  /** One revoke at a time, the confirmation included: a double tap opens one question and sends one request. */
  async function revoke(device: AdminDevice, wipe: boolean): Promise<void> {
    const tokens = app.tokens;
    if (!tokens) return;
    await flight(async () => {
      const params = { code: device.code, name: device.displayName };
      const confirmed = wipe
        ? await ask(t('devices.revokeWipe'), t('devices.wipeBody', params), t('devices.revokeWipe'))
        : await ask(t('devices.stop'), t('devices.stopBody', params), t('devices.stop'));
      if (!confirmed) return;
      try {
        await api.revokeDevice(await tokens.getAccessToken(), device.id, wipe);
        await load();
      } catch (cause) {
        setMessage(errorText(cause));
      }
    });
  }

  useEffect(() => {
    if (isOwner) load().catch((cause: unknown) => setMessage(errorText(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load() reads app.tokens itself: reload when the token manager or the role changes, not on every render.
  }, [app.tokens, isOwner]);

  if (!principal) {
    return <View style={{ padding: 16 }}>{message ? <AppText>{message}</AppText> : <ActivityIndicator />}</View>;
  }
  if (!isOwner) return <Redirect href="/" />;

  return (
    <Column gap={12}>
      {message ? <Banner tone="warn" message={message} /> : null}
      {devices.map((device) => {
        const thisDevice = device.id === principal.deviceId;
        const view = deviceView(device, thisDevice);
        const seen = device.lastSeenAt ? t('devices.lastSeen', { when: daysAgo(wholeDaysSince(new Date(device.lastSeenAt), new Date()), language) }) : t('devices.neverSeen');
        return (
          <Solid key={device.id} style={{ gap: 8 }}>
            <Row justify="space-between" wrap>
              <AppText weight={600}>
                {device.code} · {device.displayName}
                {thisDevice ? ` · ${t('devices.thisDevice')}` : ''}
              </AppText>
              <Row gap={6}>
                <StatusPill tone={view.tone} label={t(view.status)} />
                {device.stale ? <StatusPill tone="offline" label={t('devices.stale')} /> : null}
              </Row>
            </Row>
            <AppText variant="small" tone="muted">
              {seen}
            </AppText>
            {view.canStop || view.canRevokeWipe ? (
              <Row gap={8} wrap>
                {view.canStop ? <Clay label={t('devices.stop')} onPress={() => void revoke(device, false)} /> : null}
                {view.canRevokeWipe ? <Clay variant="danger" label={t('devices.revokeWipe')} onPress={() => void revoke(device, true)} /> : null}
              </Row>
            ) : null}
          </Solid>
        );
      })}
    </Column>
  );
}
