/** The dev API (3000) and PowerSync (8080) on this machine, as apps/app/src/config.ts defaults to them. */
export const DEV_CONNECT_ORIGINS: readonly string[] = ['http://localhost:3000', 'http://localhost:8080', 'ws://localhost:8080'];

/** The API and PowerSync share the public origin; PowerSync streams over its WebSocket twin. */
export function originsFor(publicUrl: string): string[] {
  const url = new URL(publicUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Not an http(s) origin: ${publicUrl}`);
  return [url.origin, `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`];
}

function isStrictOrigin(value: string): boolean {
  try {
    if (!/^[a-z]+:\/\/[a-z0-9.:[\]-]+$/i.test(value)) return false;
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'wss:') && url.origin === value;
  } catch {
    return false;
  }
}

/** dist/endpoints.json, written by scripts/build.ts. */
export function readEndpoints(text: string): string[] {
  const parsed = JSON.parse(text) as { origins?: unknown };
  if (!Array.isArray(parsed.origins) || !parsed.origins.every((origin): origin is string => typeof origin === 'string')) {
    throw new Error('endpoints.json must hold { "origins": [string] }');
  }
  for (const origin of parsed.origins) {
    // The origins go straight into the CSP: only a bare https or wss origin, no ';', '*' or path.
    if (!isStrictOrigin(origin)) throw new Error(`endpoints.json: not an https or wss origin: ${origin}`);
  }
  return parsed.origins;
}
