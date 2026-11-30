export const DEFAULT_PORT = 40031;

/** Integer 1..65535 from an env-style value, else the fixed default. */
export function resolvePort(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return DEFAULT_PORT;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

/**
 * Test seams, off by default. ENGAZ_DESKTOP_HIDDEN=1: the window never shows (checks must not open windows on the
 * developer's screen). ENGAZ_DESKTOP_USER_DATA: a separate profile, so each check starts as a new device.
 */
export function desktopOptions(env) {
  const userData = typeof env.ENGAZ_DESKTOP_USER_DATA === 'string' && env.ENGAZ_DESKTOP_USER_DATA.trim() !== '' ? env.ENGAZ_DESKTOP_USER_DATA.trim() : null;
  return { hidden: env.ENGAZ_DESKTOP_HIDDEN === '1', userData };
}
