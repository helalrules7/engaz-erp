export function check(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}

/** A real sync file: not empty, JSON with the v2 envelope header (readSyncFileHeader in @engaz/sync). */
export function checkSyncFile(text, message) {
  let header = null;
  try {
    header = JSON.parse(text);
  } catch {
    // reported by the check below
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  check(
    text.length > 0 && header !== null && header.v === 2 && header.alg === 'A256GCM' && uuid.test(header.companyId ?? '') && uuid.test(header.deviceId ?? '') && /^[0-9a-f]{24}$/.test(header.iv ?? '') && typeof header.data === 'string' && header.data.length > 0,
    message,
  );
}
