/** The dev API (3000) and PowerSync (8080) on this machine, as apps/app/src/config.ts defaults to them. */
export const DEV_CONNECT_ORIGINS: readonly string[] = ['http://localhost:3000', 'http://localhost:8080', 'ws://localhost:8080'];

/** The API and PowerSync share the public origin; PowerSync streams over its WebSocket twin. */
export function originsFor(publicUrl: string): string[] {
  const url = new URL(publicUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Not an http(s) origin: ${publicUrl}`);
  return [url.origin, `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`];
}

/** dist/endpoints.json, written by scripts/build.ts. */
export function readEndpoints(text: string): string[] {
  const parsed = JSON.parse(text) as { origins?: unknown };
  if (!Array.isArray(parsed.origins) || !parsed.origins.every((origin): origin is string => typeof origin === 'string')) {
    throw new Error('endpoints.json must hold { "origins": [string] }');
  }
  return parsed.origins;
}
