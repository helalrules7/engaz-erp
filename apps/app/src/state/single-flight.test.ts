import { describe, expect, it } from 'vitest';
import { createSingleFlight } from './single-flight';

describe('createSingleFlight', () => {
  it('skips a second call while the first is pending', async () => {
    const run = createSingleFlight();
    let release!: () => void;
    let calls = 0;
    const first = run(() => new Promise<void>((resolve) => { calls++; release = resolve; }));
    expect(await run(async () => { calls++; })).toBe(false);
    expect(calls).toBe(1);
    release();
    expect(await first).toBe(true);
  });

  it('is released after success', async () => {
    const run = createSingleFlight();
    expect(await run(async () => {})).toBe(true);
    expect(await run(async () => {})).toBe(true);
  });

  it('is released after failure, and the error reaches the first caller', async () => {
    const run = createSingleFlight();
    await expect(run(async () => { throw new Error('wrong pin'); })).rejects.toThrow('wrong pin');
    expect(await run(async () => {})).toBe(true);
  });
});
