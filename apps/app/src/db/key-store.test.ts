import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKeyStore, DB_NAME, KEY_FORMAT, KEY_NAME } from './key-store';

const HEX = 'ab'.repeat(32);

function setup(initial: Record<string, string> = {}, opts: { failGet?: string; failDelete?: boolean } = {}) {
  const data = new Map(Object.entries(initial));
  const calls: string[] = [];
  const store = {
    async get(name: string) {
      calls.push(`get:${name}`);
      if (name === opts.failGet) throw new Error('keychain locked');
      return data.get(name) ?? null;
    },
    async set(name: string, value: string) {
      calls.push(`set:${name}`);
      data.set(name, value);
    },
    async delete(name: string) {
      calls.push(`delete:${name}`);
      data.delete(name);
    },
  };
  const ks = createKeyStore({
    store,
    deleteFiles(name) {
      calls.push(`files:${name}`);
      if (opts.failDelete) throw new Error('no permission');
    },
    randomKeyHex: () => HEX,
    now: () => 1000,
  });
  return { ks, calls, data };
}

afterEach(() => vi.restoreAllMocks());

describe('loadOrCreate', () => {
  it('writes the marker before the key when no key exists', async () => {
    const { ks, calls } = setup();
    expect(await ks.loadOrCreate()).toBe(HEX);
    expect(calls.filter((c) => c.startsWith('set:'))).toEqual([`set:${KEY_FORMAT}`, `set:${KEY_NAME}`]);
    // The marker it wrote must make a new database raw-keyed (C3), not silently passphrase-keyed.
    expect(await ks.databaseKey(HEX)).toBe(`x'${HEX}'`);
  });

  it('never overwrites an existing key and never writes its marker', async () => {
    const { ks, calls, data } = setup({ [KEY_NAME]: 'cd'.repeat(32) });
    expect(await ks.loadOrCreate()).toBe('cd'.repeat(32));
    expect(calls.some((c) => c.startsWith('set:'))).toBe(false);
    expect(data.has(KEY_FORMAT)).toBe(false);
  });
});

describe('databaseKey', () => {
  it('rejects when the marker read throws, never falling back to a form', async () => {
    const { ks } = setup({}, { failGet: KEY_FORMAT });
    await expect(ks.databaseKey(HEX)).rejects.toThrow('keychain locked');
  });

  it('uses the raw form with the marker and the passphrase form without it', async () => {
    expect(await setup({ [KEY_FORMAT]: 'raw' }).ks.databaseKey(HEX)).toBe(`x'${HEX}'`);
    expect(await setup().ks.databaseKey(HEX)).toBe(HEX);
  });
});

describe('destroy', () => {
  it('runs name, then key, then marker, then files', async () => {
    const { ks, calls } = setup({ [DB_NAME]: 'engaz-old.db' });
    await ks.destroy();
    expect(calls).toEqual([
      `get:${DB_NAME}`,
      `set:${DB_NAME}`,
      `delete:${KEY_NAME}`,
      `delete:${KEY_FORMAT}`,
      'files:engaz-old.db',
    ]);
  });

  it('deletes the default name when none is stored, and stores a new one', async () => {
    const { ks, calls, data } = setup();
    await ks.destroy();
    expect(calls).toContain('files:engaz.db');
    expect(data.get(DB_NAME)).toBe('engaz-rs.db');
  });

  it('resolves and logs when the file deleter throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { ks, data } = setup({ [KEY_NAME]: HEX }, { failDelete: true });
    await expect(ks.destroy()).resolves.toBeUndefined();
    expect(data.has(KEY_NAME)).toBe(false);
    expect(warn).toHaveBeenCalledWith('ENGAZ: an old database file was not deleted', expect.any(Error));
  });
});
