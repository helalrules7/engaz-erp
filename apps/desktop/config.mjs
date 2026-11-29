export const DEFAULT_PORT = 40031;

/** Integer 1..65535 from an env-style value, else the fixed default. */
export function resolvePort(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return DEFAULT_PORT;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}
