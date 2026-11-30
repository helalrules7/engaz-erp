import type { MessageKey, MessageParams } from '@engaz/i18n';
import type { StatusTone } from '@engaz/ui/tokens';

export interface LampInput {
  connected: boolean;
  connecting: boolean;
  /** null: not known yet. */
  network: boolean | null;
  /** null: not probed (sync is up, there is no network, or the probe has not answered yet). */
  apiReachable: boolean | null;
  pendingDocuments: number;
  pendingOps: number;
  /** Sync waits for a password login or an export (the app state's syncBlock). */
  paused: boolean;
  /** Final review M9: an upload the server refused with a 4xx the app cannot fix by retrying. */
  uploadRefused: string | null;
}

export interface LampState {
  tone: StatusTone;
  label: MessageKey;
  params: MessageParams;
  /** A longer explanation, shown when the lamp is tapped. */
  detail: MessageKey | null;
}

/** The part of PowerSync's status the lamp reads (its SyncStatus). */
export interface SyncLink {
  connected: boolean;
  connecting: boolean;
  /** At least one full sync ever completed on this device; undefined while PowerSync still reads it. */
  hasSynced: boolean | undefined;
}

/**
 * PowerSync reports connected while a device's first full download is still running. Until that download completes
 * the lamp says connecting, not synced, which agrees with its card ("not synced yet").
 */
export function lampConnection(status: SyncLink): Pick<LampInput, 'connected' | 'connecting'> {
  const synced = status.connected && status.hasSynced === true;
  return { connected: synced, connecting: status.connecting || (status.connected && !synced) };
}

const WITH_COUNT: Record<'offline' | 'unreachable' | 'connecting', readonly [MessageKey, MessageKey]> = {
  offline: ['lamp.offline', 'lamp.offlineCount'],
  unreachable: ['lamp.unreachable', 'lamp.unreachableCount'],
  connecting: ['lamp.connecting', 'lamp.connectingCount'],
};

function counted(kind: keyof typeof WITH_COUNT, count: number, detail: MessageKey | null): LampState {
  const [bare, withCount] = WITH_COUNT[kind];
  return count > 0 ? { tone: 'offline', label: withCount, params: { count }, detail } : { tone: 'offline', label: bare, params: {}, detail };
}

/**
 * Spec 9.3: the lamp is always on screen (synced, or offline with the documents waiting). Decision D10: it counts
 * documents. Decision D11: no network, a server this device cannot reach, and connecting are three different states.
 */
export function lampState(input: LampInput): LampState {
  if (input.paused) return { tone: 'danger', label: 'lamp.paused', params: {}, detail: 'lamp.pausedDetail' };
  if (input.uploadRefused !== null) return { tone: 'danger', label: 'lamp.refused', params: { code: input.uploadRefused }, detail: 'lamp.refusedDetail' };
  if (input.connected) {
    if (input.pendingDocuments > 0) return { tone: 'upload', label: 'lamp.uploading', params: { count: input.pendingDocuments }, detail: null };
    if (input.pendingOps > 0) return { tone: 'upload', label: 'lamp.uploadingOps', params: {}, detail: null };
    return { tone: 'ok', label: 'lamp.synced', params: {}, detail: null };
  }
  if (input.network === false) return counted('offline', input.pendingDocuments, 'lamp.offlineDetail');
  if (input.apiReachable === false) return counted('unreachable', input.pendingDocuments, 'lamp.unreachableDetail');
  if (input.connecting || input.apiReachable === true) return counted('connecting', input.pendingDocuments, null);
  return counted('offline', input.pendingDocuments, 'lamp.offlineDetail');
}
