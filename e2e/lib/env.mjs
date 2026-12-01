import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Every setting comes from the environment; nothing here is a secret or a server address. */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:8081';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';

/** The compose project of the stack under test: never guessed, so a check can't land on someone's dev stack. */
export function composeProject() {
  const value = process.env.E2E_COMPOSE_PROJECT;
  if (!value) throw new Error('E2E_COMPOSE_PROJECT is required (the compose project of the stack under test)');
  return value;
}
export const OUT = process.env.E2E_OUT ?? fileURLToPath(new URL('../out/', import.meta.url));
export const PIN = '482917';
mkdirSync(OUT, { recursive: true });

/** The dev seed password, from the environment only and never printed (M1b review I6). */
export function password() {
  const value = process.env.DEV_SEED_PASSWORD;
  if (!value) throw new Error('DEV_SEED_PASSWORD is required (set -a; . infra/dev/.env; set +a)');
  return value;
}

/** The only variables Electron gets: no database password, no key, no seed password, nothing secret. */
const ELECTRON_PASSTHROUGH = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP', 'SYSTEMROOT', 'DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'ENGAZ_CONNECT_ORIGINS', 'ENGAZ_WEB_DIR', 'ENGAZ_DESKTOP_PORT'];
export function electronEnv(extra) {
  const env = {};
  for (const name of ELECTRON_PASSTHROUGH) if (process.env[name] !== undefined) env[name] = process.env[name];
  return { ...env, ...extra };
}
