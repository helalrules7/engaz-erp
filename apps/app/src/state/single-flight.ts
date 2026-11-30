/**
 * One async action at a time. A second call while the first is pending returns false without running; the guard is
 * released when the first settles, whether it resolved or threw (the error still reaches the first caller).
 * Synchronous on purpose: React state (`busy`) may not have re-rendered between two Enter presses.
 */
export function createSingleFlight(): (action: () => Promise<void>) => Promise<boolean> {
  let inFlight = false;
  return async (action) => {
    if (inFlight) return false;
    inFlight = true;
    try {
      await action();
      return true;
    } finally {
      inFlight = false;
    }
  };
}
