export type DocType =
  | 'PV' | 'RV' | 'TR' | 'JV' | 'OB' | 'IPC' | 'SIPC' | 'QS' | 'PI' | 'GRN' | 'MI' | 'ST'
  | 'SC' | 'CI' | 'EX' | 'CS' | 'CR' | 'CHR' | 'CHP' | 'LG' | 'ATT' | 'PR' | 'EQU' | 'RR';

export type DeviceKind = 'desktop' | 'web' | 'mobile';

const KIND_LETTER: Record<DeviceKind, string> = { desktop: 'D', web: 'W', mobile: 'M' };
const DEVICE_CODE = /^[DWM]\d{2,}$/;

export function isDeviceCode(code: string): boolean {
  return DEVICE_CODE.test(code);
}

export function deviceCodeFor(kind: DeviceKind, index: number): string {
  if (!Number.isInteger(index) || index < 1) throw new Error(`Invalid device index: ${index}`);
  return `${KIND_LETTER[kind]}${String(index).padStart(2, '0')}`;
}

export function formatDocNumber(type: DocType, deviceCode: string, year: number, seq: number): string {
  if (!isDeviceCode(deviceCode)) throw new Error(`Invalid device code: ${deviceCode}`);
  if (!Number.isInteger(year) || year < 2000 || year > 2999) throw new Error(`Invalid year: ${year}`);
  if (!Number.isInteger(seq) || seq < 1 || seq > 999_999) throw new Error(`Invalid sequence: ${seq}`);
  return `${type}-${deviceCode}-${year}-${String(seq).padStart(6, '0')}`;
}

/** Counters live per device code, so a re-registered device (new code) starts its own series at 1. */
export function counterKey(deviceCode: string, type: DocType, year: number): string {
  if (!isDeviceCode(deviceCode)) throw new Error(`Invalid device code: ${deviceCode}`);
  if (!Number.isInteger(year) || year < 2000 || year > 2999) throw new Error(`Invalid year: ${year}`);
  return `${deviceCode}:${type}:${year}`;
}
