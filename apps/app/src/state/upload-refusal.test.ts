import { describe, expect, it } from 'vitest';
import { isUploadRefusal } from './upload-refusal';

describe('upload refusal (final review M9, review m7)', () => {
  it('ignores transient statuses and refusals the token manager handled', () => {
    expect(isUploadRefusal(401, false)).toBe(false);
    expect(isUploadRefusal(408, false)).toBe(false);
    expect(isUploadRefusal(429, false)).toBe(false);
    expect(isUploadRefusal(403, true)).toBe(false);
  });

  it('counts an unhandled 403 (device_mismatch) or any other 4xx, never a 5xx', () => {
    expect(isUploadRefusal(403, false)).toBe(true);
    expect(isUploadRefusal(400, false)).toBe(true);
    expect(isUploadRefusal(422, false)).toBe(true);
    expect(isUploadRefusal(500, false)).toBe(false);
    expect(isUploadRefusal(399, false)).toBe(false);
  });
});
