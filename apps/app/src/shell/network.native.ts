import * as Network from 'expo-network';

export async function hasNetwork(): Promise<boolean | null> {
  try {
    return (await Network.getNetworkStateAsync()).isConnected ?? null;
  } catch {
    return null;
  }
}
