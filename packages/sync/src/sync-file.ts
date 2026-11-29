import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from './hex';
import type { CrudOp } from './types';

export interface SyncFileHeader {
  companyId: string;
  deviceId: string;
}

export interface SyncFilePayload extends SyncFileHeader {
  v: 2;
  exportedAt: string;
  ops: CrudOp[];
}

interface SyncFileEnvelope extends SyncFileHeader {
  v: 2;
  alg: 'A256GCM';
  iv: string;
  data: string;
}

export class InvalidSyncFileError extends Error {
  override name = 'InvalidSyncFileError';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function keyBytes(keyHex: string): Uint8Array {
  const key = fromHex(keyHex);
  if (key.length !== 32) throw new Error('Sync file key must be 32 bytes');
  return key;
}

/** The header travels in clear so the server can pick the device key; as AAD, any change to it fails decryption. */
function aad(header: SyncFileHeader): Uint8Array {
  return encoder.encode(`engaz-sync-file:v2:${header.companyId}:${header.deviceId}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function encryptSyncFile(payload: SyncFilePayload, deviceKeyHex: string): string {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = gcm(keyBytes(deviceKeyHex), iv, aad(payload)).encrypt(encoder.encode(JSON.stringify(payload)));
  const envelope: SyncFileEnvelope = { v: 2, alg: 'A256GCM', companyId: payload.companyId, deviceId: payload.deviceId, iv: toHex(iv), data: toHex(data) };
  return JSON.stringify(envelope);
}

export function readSyncFileHeader(fileText: string): SyncFileHeader {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new InvalidSyncFileError('Sync file is not JSON');
  }
  if (!isRecord(parsed) || parsed.v !== 2 || parsed.alg !== 'A256GCM') throw new InvalidSyncFileError('Unsupported sync file');
  const { companyId, deviceId, iv, data } = parsed;
  if (typeof companyId !== 'string' || typeof deviceId !== 'string' || typeof iv !== 'string' || typeof data !== 'string') {
    throw new InvalidSyncFileError('Malformed sync file envelope');
  }
  if (!UUID.test(companyId) || !UUID.test(deviceId)) throw new InvalidSyncFileError('Sync file header ids must be UUIDs');
  if (!/^[0-9a-f]{24}$/.test(iv)) throw new InvalidSyncFileError('Sync file IV must be 12 bytes');
  return { companyId, deviceId };
}

export function decryptSyncFile(fileText: string, deviceKeyHex: string): SyncFilePayload {
  const header = readSyncFileHeader(fileText);
  const envelope = JSON.parse(fileText) as SyncFileEnvelope;
  const key = keyBytes(deviceKeyHex);
  let plain: Uint8Array;
  try {
    plain = gcm(key, fromHex(envelope.iv), aad(header)).decrypt(fromHex(envelope.data));
  } catch {
    throw new InvalidSyncFileError('Sync file failed authentication');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(decoder.decode(plain));
  } catch {
    throw new InvalidSyncFileError('Sync file payload is not JSON');
  }
  if (
    !isRecord(payload) ||
    payload.v !== 2 ||
    payload.companyId !== header.companyId ||
    payload.deviceId !== header.deviceId ||
    typeof payload.exportedAt !== 'string' ||
    !Array.isArray(payload.ops)
  ) {
    throw new InvalidSyncFileError('Malformed sync file payload');
  }
  return payload as unknown as SyncFilePayload;
}
