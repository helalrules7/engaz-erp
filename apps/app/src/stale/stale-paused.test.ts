import { describe, expect, it } from 'vitest';
import { showStaleWarning } from './stale';

describe('the stale warning while sync is paused (M1b final re-review)', () => {
  it('shows only for a stale device whose sync is not paused: the paused banner already says why and what to do', () => {
    expect([showStaleWarning(true, false), showStaleWarning(true, true), showStaleWarning(false, false), showStaleWarning(false, true)]).toEqual([true, false, false, false]);
  });
});
