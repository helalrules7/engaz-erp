import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from './hex';
import type { CrudOp } from './types';

export interface SyncFilePayload {
  v: 1;
  companyId: string;
  deviceId: string;
  exportedAt: string;
  ops: CrudOp[];
}

interface SyncFileEnvelope {
  v: 1;
  alg: 'A256GCM';
  iv: string;
  data: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function keyBytes(keyHex: string): Uint8Array {
  const key = fromHex(keyHex);
  if (key.length !== 32) throw new Error('Sync file key must be 32 bytes');
  return key;
}

export function encryptSyncFile(payload: SyncFilePayload, keyHex: string): string {
  const key = keyBytes(keyHex);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = gcm(key, iv).encrypt(encoder.encode(JSON.stringify(payload)));
  const envelope: SyncFileEnvelope = { v: 1, alg: 'A256GCM', iv: toHex(iv), data: toHex(data) };
  return JSON.stringify(envelope);
}

export function decryptSyncFile(fileText: string, keyHex: string): SyncFilePayload {
  const envelope = JSON.parse(fileText) as SyncFileEnvelope;
  if (envelope.v !== 1 || envelope.alg !== 'A256GCM') throw new Error('Unsupported sync file');
  const plain = gcm(keyBytes(keyHex), fromHex(envelope.iv)).decrypt(fromHex(envelope.data));
  const payload = JSON.parse(decoder.decode(plain)) as SyncFilePayload;
  if (payload.v !== 1) throw new Error('Unsupported sync file payload');
  return payload;
}
