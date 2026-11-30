import { useEffect, useState } from 'react';
import { api, useApp } from '../app-state';
import { classifyDeviceHealthError, lateDevices, type DeviceHealthProblem, type LateDevice } from './device-health';

const REFRESH_MS = 60_000;

/** Spec 5.12 for the owner and the accountant (devices.read): asked online every minute; a failure says why. */
export function useDeviceHealth(): { late: LateDevice[] | null; problem: DeviceHealthProblem | null } {
  const app = useApp();
  const [late, setLate] = useState<LateDevice[] | null>(null);
  const [problem, setProblem] = useState<DeviceHealthProblem | null>(null);
  useEffect(() => {
    let alive = true;
    function fail(why: DeviceHealthProblem): void {
      if (!alive) return;
      setLate(null);
      setProblem(why);
    }
    async function load(): Promise<void> {
      if (!app.tokens) return fail('offline');
      try {
        const { devices } = await api.deviceHealth(await app.tokens.getAccessToken());
        if (!alive) return;
        setLate(lateDevices(devices, new Date()));
        setProblem(null);
      } catch (error) {
        fail(classifyDeviceHealthError(error));
      }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [app.tokens]);
  return { late, problem };
}
