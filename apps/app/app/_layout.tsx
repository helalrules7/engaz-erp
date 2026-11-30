import '../src/polyfills';
import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AppProvider, useApp } from '../src/app-state';
import { ApprovalLimitsScreen } from '../src/screens/ApprovalLimitsScreen';
import { BlockedScreen } from '../src/screens/BlockedScreen';
import { ErrorScreen } from '../src/screens/ErrorScreen';
import { LoginScreen } from '../src/screens/LoginScreen';
import { PinScreen } from '../src/screens/PinScreen';

function Centered({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</View>;
}

function Gate() {
  const { phase, db } = useApp();
  switch (phase.name) {
    case 'booting':
      return (
        <Centered>
          <ActivityIndicator />
        </Centered>
      );
    case 'error':
      return <ErrorScreen message={phase.message} />;
    case 'login':
      return <LoginScreen message={phase.message} />;
    case 'pin-setup':
      return <PinScreen mode="setup" />;
    case 'locked':
      return <PinScreen mode="unlock" message={phase.message} />;
    case 'limits-setup':
      return <ApprovalLimitsScreen checkError={phase.message} />;
    case 'blocked':
      return <BlockedScreen message={phase.message} />;
    case 'ready':
      return db ? (
        <PowerSyncContext.Provider value={db}>
          {/* iOS 26+ (Liquid Glass) defaults to a transparent header over the content; keep the content below it. */}
          <Stack screenOptions={{ title: 'إنجاز', headerTransparent: false }} />
        </PowerSyncContext.Provider>
      ) : null;
  }
}

export default function RootLayout() {
  return (
    <AppProvider>
      <Gate />
    </AppProvider>
  );
}
