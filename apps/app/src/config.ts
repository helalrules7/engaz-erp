import { Platform } from 'react-native';

const devHost = process.env.EXPO_PUBLIC_DEV_HOST ?? (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');

/** API base; routes start with /api. Staging: https://fin.ahmedhelal.dev */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost}:3000`;
/** PowerSync endpoint. Staging: https://fin.ahmedhelal.dev/powersync */
export const POWERSYNC_URL = process.env.EXPO_PUBLIC_POWERSYNC_URL ?? `http://${devHost}:8080`;
/** Staging protects /api/dev/token with this secret; local dev leaves it empty. */
export const DEV_SECRET = process.env.EXPO_PUBLIC_DEV_SECRET ?? null;

const isElectron = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');

export const DEVICE_KIND: 'desktop' | 'web' | 'mobile' = Platform.OS === 'web' ? (isElectron ? 'desktop' : 'web') : 'mobile';
