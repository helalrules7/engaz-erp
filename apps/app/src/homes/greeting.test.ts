import { describe, expect, it } from 'vitest';
import { greetingKey } from './greeting';

describe('greeting', () => {
  it('says good morning until noon, Cairo time, and good evening after', () => {
    expect([0, 11, 12, 23].map(greetingKey)).toEqual(['home.greeting.morning', 'home.greeting.morning', 'home.greeting.evening', 'home.greeting.evening']);
  });
});
