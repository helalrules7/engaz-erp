import '../src/polyfills';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { openDb } from '../src/db/open';
import { startSession } from '../src/session';

export default function RootLayout() {
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let opened: AbstractPowerSyncDatabase | undefined;
    (async () => {
      opened = await openDb();
      await startSession(opened);
      if (!cancelled) setDb(opened);
      else await opened.disconnect().then(() => opened?.close());
    })().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)));
    return () => {
      cancelled = true;
      const toClose = opened;
      if (toClose) void toClose.disconnect().then(() => toClose.close()).catch(() => undefined);
    };
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text>{error}</Text>
      </View>
    );
  }
  if (!db) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <PowerSyncContext.Provider value={db}>
      {/* iOS 26+ (Liquid Glass) defaults to a transparent header over the content; keep the content below it. */}
      <Stack screenOptions={{ title: 'تجربة المزامنة', headerTransparent: false }} />
    </PowerSyncContext.Provider>
  );
}
