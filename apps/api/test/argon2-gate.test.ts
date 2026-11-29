import { describe, expect, it } from 'vitest';
import { ARGON2_MAX_IN_FLIGHT, createArgon2Gate } from '../src/auth/argon2-gate';
import { HttpError } from '../src/errors';

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('argon2 gate', () => {
  it('leaves one libuv worker free (default 4 threads, so at most 3 verifies)', () => {
    expect(ARGON2_MAX_IN_FLIGHT).toBe(3);
  });

  it('runs at most maxInFlight tasks at once and starts queued ones in order as slots free', async () => {
    const gate = createArgon2Gate(2, 4);
    const started: number[] = [];
    const tasks = Array.from({ length: 4 }, () => deferred());
    const runs = tasks.map((task, i) =>
      gate.run(async () => {
        started.push(i);
        await task.promise;
        return i;
      }),
    );
    await Promise.resolve();
    expect(started).toEqual([0, 1]);
    tasks[1]!.resolve();
    await runs[1];
    await Promise.resolve();
    expect(started).toEqual([0, 1, 2]);
    for (const task of tasks) task.resolve();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
  });

  it('refuses with 503 busy when the queue is full and frees the slot of a failed task', async () => {
    const gate = createArgon2Gate(1, 1);
    const blocker = deferred();
    const running = gate.run(() => blocker.promise);
    const queued = gate.run(async () => {
      throw new Error('argon2 failed');
    });
    const refused = gate.run(async () => 'never');
    await expect(refused).rejects.toBeInstanceOf(HttpError);
    await expect(refused).rejects.toMatchObject({ statusCode: 503, code: 'busy' });
    blocker.resolve();
    await running;
    await expect(queued).rejects.toThrow('argon2 failed');
    expect(await gate.run(async () => 'next')).toBe('next');
  });
});
