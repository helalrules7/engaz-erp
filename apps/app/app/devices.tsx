import { usePowerSync } from '@powersync/react';
import { getLocalPrincipal, type AdminDevice } from '@engaz/data';
import type { Principal } from '@engaz/domain';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText, useApp } from '../src/app-state';
import { ask } from '../src/ask';

/** The owner's devices (spec 5.12): stopping a device keeps its data on it; revoke + wipe also wipes it (A6). */
export default function DevicesScreen() {
  const db = usePowerSync();
  const app = useApp();
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [message, setMessage] = useState('');
  const isOwner = principal?.role === 'owner';

  useEffect(() => {
    getLocalPrincipal(db)
      .then(setPrincipal)
      .catch((cause: unknown) => setMessage(errorText(cause)));
  }, [db]);

  async function load(): Promise<void> {
    if (!app.tokens) {
      setMessage('المزامنة واقفة؛ سجّل دخول بالباسورد عشان تشوف الأجهزة');
      return;
    }
    setDevices((await api.listDevices(await app.tokens.getAccessToken())).devices);
  }

  async function revoke(device: AdminDevice, wipe: boolean): Promise<void> {
    if (!app.tokens) return;
    const confirmed = wipe
      ? await ask(
          'إلغاء ومسح',
          `الجهاز ${device.code} (${device.displayName}) هيتلغى وكل بياناته هتتمسح أول ما يكلّم السيرفر. الشغل اللي ماترفعش من الجهاز ده هيضيع نهائي.`,
          'إلغاء ومسح',
        )
      : await ask('إيقاف الجهاز', `الجهاز ${device.code} (${device.displayName}) هيوقف المزامنة. بياناته هتفضل عليه.`, 'إيقاف الجهاز');
    if (!confirmed) return;
    try {
      await api.revokeDevice(await app.tokens.getAccessToken(), device.id, wipe);
      await load();
    } catch (cause) {
      setMessage(errorText(cause));
    }
  }

  useEffect(() => {
    if (isOwner) load().catch((cause: unknown) => setMessage(errorText(cause)));
  }, [app.tokens, isOwner]);

  if (!principal) {
    return <View style={styles.screen}>{message ? <Text>{message}</Text> : <ActivityIndicator />}</View>;
  }
  if (!isOwner) return <Redirect href="/" />;

  return (
    <View style={styles.screen}>
      <Text>{message}</Text>
      <FlatList
        data={devices}
        keyExtractor={(device) => device.id}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Text>
              {item.code} · {item.displayName} · {item.revokedAt ? (item.wipeRequested ? 'ملغي ومتمسح' : 'ملغي') : 'شغال'}
              {item.id === principal.deviceId ? ' · الجهاز ده' : ''}
              {item.stale ? ' · مافيش مزامنة من 7 أيام' : ''}
            </Text>
            {item.revokedAt || item.id === principal.deviceId ? null : (
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.button} onPress={() => void revoke(item, false)}>
                  <Text>إيقاف الجهاز</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={[styles.button, styles.danger]} onPress={() => void revoke(item, true)}>
                  <Text>إلغاء ومسح</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee', gap: 6 },
  row: { flexDirection: 'row', gap: 8 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  danger: { backgroundColor: '#fca5a5' },
});
