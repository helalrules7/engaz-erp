import type { AdminDevice } from '@engaz/data';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText, useApp } from '../src/app-state';

/** The owner's devices (spec 5.12): revoke stops sync and keeps the data; revoke + wipe also wipes it (A6). */
export default function DevicesScreen() {
  const app = useApp();
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [message, setMessage] = useState('');

  async function load(): Promise<void> {
    if (!app.tokens) {
      setMessage('المزامنة واقفة؛ سجّل دخول بالباسورد عشان تشوف الأجهزة');
      return;
    }
    setDevices((await api.listDevices(await app.tokens.getAccessToken())).devices);
  }

  async function revoke(id: string, wipe: boolean): Promise<void> {
    if (!app.tokens) return;
    try {
      await api.revokeDevice(await app.tokens.getAccessToken(), id, wipe);
      await load();
    } catch (cause) {
      setMessage(errorText(cause));
    }
  }

  useEffect(() => {
    load().catch((cause: unknown) => setMessage(errorText(cause)));
  }, [app.tokens]);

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
              {item.stale ? ' · مافيش مزامنة من 7 أيام' : ''}
            </Text>
            {item.revokedAt ? null : (
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.button} onPress={() => void revoke(item.id, false)}>
                  <Text>إلغاء</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={[styles.button, styles.danger]} onPress={() => void revoke(item.id, true)}>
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
