import { PowerSyncContext } from '@powersync/react';
import { Slot } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useApp } from './app-state';
import { ApprovalLimitsScreen } from './screens/ApprovalLimitsScreen';
import { BlockedScreen } from './screens/BlockedScreen';
import { ErrorScreen } from './screens/ErrorScreen';
import { LoginScreen } from './screens/LoginScreen';
import { PinScreen } from './screens/PinScreen';
import { AppShell } from './shell/AppShell';

/** One screen per phase of the app state; 'ready' opens the signed-in app. */
export function Gate() {
  const { phase, db } = useApp();
  switch (phase.name) {
    case 'booting':
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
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
          <AppShell>
            <Slot />
          </AppShell>
        </PowerSyncContext.Provider>
      ) : null;
  }
}
