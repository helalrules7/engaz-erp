import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Every setting comes from the environment; nothing here is a secret or a server address. */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:8081';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
export const COMPOSE_PROJECT = process.env.E2E_COMPOSE_PROJECT ?? 'engaz-dev';
export const OUT = process.env.E2E_OUT ?? fileURLToPath(new URL('../out/', import.meta.url));
export const PIN = '482917';
mkdirSync(OUT, { recursive: true });

/** The dev seed password, from the environment only and never printed (M1b review I6). */
export function password() {
  const value = process.env.DEV_SEED_PASSWORD;
  if (!value) throw new Error('DEV_SEED_PASSWORD is required (set -a; . infra/dev/.env; set +a)');
  return value;
}
