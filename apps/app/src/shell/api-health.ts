import { API_URL } from '../config';

const PROBE_TIMEOUT_MS = 5000;

/** Decision D11: GET /api/health answered 2xx within 5 s. false: down, or blocked by the OS (Android 17) or a firewall. */
export async function apiReachable(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    return (await fetch(`${API_URL}/api/health`, { signal: controller.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
