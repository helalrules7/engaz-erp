import { useEffect, useState } from 'react';
import { api, useApp } from '../app-state';
import { lateDevices, type LateDevice } from './device-health';

const REFRESH_MS = 60_000;

/** Spec 5.12 for the owner and the accountant (devices.read): asked online every minute; offline says so. */
export function useDeviceHealth(): { late: LateDevice[] | null; offline: boolean } {
  const app = useApp();
  const [late, setLate] = useState<LateDevice[] | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let alive = true;
    async function load(): Promise<void> {
      if (!app.tokens) {
        if (alive) setOffline(true);
        return;
      }
      try {
        const { devices } = await api.deviceHealth(await app.tokens.getAccessToken());
        if (!alive) return;
        setLate(lateDevices(devices, new Date()));
        setOffline(false);
      } catch {
        if (alive) setOffline(true);
      }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [app.tokens]);
  return { late, offline };
}
