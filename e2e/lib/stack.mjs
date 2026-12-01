import { execFileSync } from 'node:child_process';
import { API_URL, composeProject } from './env.mjs';

export const pgContainer = () => `${composeProject()}-pg-db-1`;
export const syncContainer = () => `${composeProject()}-powersync-1`;

/** Read-only SQL through the stack's own psql (PG_USER and PG_DB from the sourced .env; nothing is printed). */
export function sql(query) {
  const user = process.env.PG_USER;
  const db = process.env.PG_DB;
  if (!user || !db) throw new Error('PG_USER and PG_DB are required (source the stack .env)');
  return execFileSync('docker', ['exec', pgContainer(), 'psql', '-U', user, '-d', db, '-tAc', query], { encoding: 'utf8' }).trim();
}

export function docker(...args) {
  execFileSync('docker', args, { stdio: 'ignore' });
}

export async function waitHealthy(container, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const health = execFileSync('docker', ['inspect', '-f', '{{.State.Health.Status}}', container], { encoding: 'utf8' }).trim();
    if (health === 'healthy') return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`FAIL: ${container} did not come back healthy`);
}

export async function apiJson(method, path, token, body) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}`);
  return response.status === 204 ? null : response.json();
}

export const isLogin = (response) => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST';

/** Only ids and the status leave a login response; tokens and keys are never printed. */
export async function readLogin(pending) {
  const response = await pending;
  const body = await response.json();
  return { status: response.status(), deviceId: body.device?.id ?? null, deviceCode: body.device?.code ?? null, userId: body.user?.id ?? null };
}
