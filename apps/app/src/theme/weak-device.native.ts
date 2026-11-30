import * as Device from 'expo-device';
import { Platform } from 'react-native';

const FOUR_GIB = 4 * 1024 ** 3;

export function isWeakDevice(): boolean {
  return Platform.OS === 'android' && Device.totalMemory !== null && Device.totalMemory < FOUR_GIB;
}
