import { usePowerSync, useStatus } from '@powersync/react';
import { pendingWork, type PendingWork } from '@engaz/data';
import { useEffect, useState } from 'react';
import { useApp } from '../app-state';
import { apiReachable } from './api-health';
import { lampConnection, lampState, type LampState } from './lamp';
import { hasNetwork } from './network';

/**
 * pendingWork reads and parses up to 10,001 upload-queue rows, so it runs on its own clock and only when the cheap
 * queue count moved since its last read: the count is checked 3 s after the last check ended (never two at once,
 * never on a sync-status event). The wipe and export guards keep their own exact counts; they never read the lamp.
 */
const PENDING_POLL_MS = 3000;
const PROBE_MS = 15_000;

const samePending = (a: PendingWork, b: PendingWork) => a.documents === b.documents && a.ops === b.ops && a.capped === b.capped;

/** Everything the lamp needs: PowerSync status, documents waiting, network and server reachability, app state. */
export function useSyncLamp(): { state: LampState; lastSyncedAt: Date | null } {
  const db = usePowerSync();
  const status = useStatus();
  const app = useApp();
  const [pending, setPending] = useState<PendingWork>({ documents: 0, ops: 0, capped: false });
  const [network, setNetwork] = useState<boolean | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The queue count pendingWork last summed; null: not read yet (or the last read failed).
    let summed: number | null = null;
    const check = async () => {
      const { count } = await db.getUploadQueueStats();
      if (count === summed) return;
      const work = await pendingWork(db);
      summed = count;
      if (alive) setPending((old) => (samePending(old, work) ? old : work));
    };
    const loop = () => {
      check()
        .catch(() => undefined)
        .finally(() => {
          if (alive) timer = setTimeout(loop, PENDING_POLL_MS);
        });
    };
    loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [db]);

  useEffect(() => {
    if (status.connected) {
      // Connected (a first download included): no probe, and nothing an earlier probe found may still show.
      setNetwork(null);
      setReachable(null);
      return;
    }
    let alive = true;
    const probe = async () => {
      const net = await hasNetwork();
      if (!alive) return;
      setNetwork(net);
      if (net === false) {
        setReachable(null);
        return;
      }
      const answer = await apiReachable();
      if (alive) setReachable(answer);
    };
    void probe();
    const timer = setInterval(() => void probe(), PROBE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [status.connected]);

  const state = lampState({
    ...lampConnection(status),
    network,
    apiReachable: reachable,
    pendingDocuments: pending.documents,
    pendingOps: pending.ops,
    paused: app.syncBlock !== null,
    uploadRefused: app.uploadRefused,
  });
  return { state, lastSyncedAt: status.lastSyncedAt ?? null };
}
