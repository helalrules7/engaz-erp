import { HttpError } from '../errors';

/**
 * Each argon2 verify holds 64 MiB and one libuv worker. The pool has 4 by default, so at most 3 run at once
 * and one worker always stays free for fs, dns and pg.
 */
export const ARGON2_MAX_IN_FLIGHT = 3;
/** Logins waiting for a slot; past this the API answers 503 busy (a transient fault, never a failed attempt). */
export const ARGON2_MAX_QUEUE = 16;

export interface Argon2Gate {
  run<T>(task: () => Promise<T>): Promise<T>;
}

export function createArgon2Gate(maxInFlight: number = ARGON2_MAX_IN_FLIGHT, maxQueue: number = ARGON2_MAX_QUEUE): Argon2Gate {
  let inFlight = 0;
  const waiting: Array<() => void> = [];
  const release = (): void => {
    const next = waiting.shift();
    // The slot passes straight to the next waiter, so inFlight only drops when nobody waits.
    if (next) next();
    else inFlight -= 1;
  };
  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      if (inFlight < maxInFlight) {
        inFlight += 1;
      } else {
        if (waiting.length >= maxQueue) throw new HttpError(503, 'busy', 1);
        await new Promise<void>((resolve) => waiting.push(resolve));
      }
      try {
        return await task();
      } finally {
        release();
      }
    },
  };
}

/** One per process: every argon2 verify on the login path passes through it. */
export const argon2Gate = createArgon2Gate();
