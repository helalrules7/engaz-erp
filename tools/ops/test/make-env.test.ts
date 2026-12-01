import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../../infra/server/make-env.sh', import.meta.url));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-env-'));
  dirs.push(dir);
  return dir;
}

const run = (args: string[], cwd?: string): string => execFileSync('bash', [SCRIPT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function parse(file: string): Record<string, string> {
  const entries = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line): [string, string] => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]);
  return Object.fromEntries(entries);
}

/** An env file from before: the database owner and storage, a master key and a JWT secret (and whatever else is given). */
function oldEnv(dir: string, extra: string[] = []): string {
  const file = path.join(dir, 'old.env');
  const lines = [
    'PG_USER=engaz',
    'PG_PASSWORD=old-owner-password',
    'PG_DB=engaz',
    'PG_STORAGE_USER=powersync_storage',
    'PG_STORAGE_PASSWORD=old-storage-password',
    'PG_STORAGE_DB=powersync_storage',
    `SYNC_FILE_KEY_HEX=${'cd'.repeat(32)}`,
    `PS_JWT_SECRET_B64URL=${'j'.repeat(43)}`,
    'ENGAZ_BACKUP_DIR=/backups/engaz/pgbackrest',
    ...extra,
  ];
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

describe('make-env.sh (M1c)', () => {
  it('writes every key with fresh secrets, mode 600, an absolute path to its pgBackRest file, and prints no value', () => {
    const dir = tempDir();
    // A relative <env-file>: Compose would read a relative ENGAZ_PGBACKREST_ENV from infra/server/ (review m12).
    const output = run(['new', 'server.env', '--backup-dir', '/backups/engaz/pgbackrest'], dir);
    const file = path.join(dir, 'server.env');
    const env = parse(file);
    expect(Object.keys(env)).toHaveLength(20);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
    expect(env.SYNC_FILE_KEY_PREVIOUS_HEX).toBe('');
    expect(Buffer.from(env.PS_JWT_SECRET_B64URL ?? '', 'base64url')).toHaveLength(32);
    expect(env.ENGAZ_API_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(env.ENGAZ_POWERSYNC_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(env.ENGAZ_BACKUP_DIR).toBe('/backups/engaz/pgbackrest');
    expect(path.isAbsolute(env.ENGAZ_PGBACKREST_ENV ?? '')).toBe(true);
    expect(realpathSync(env.ENGAZ_PGBACKREST_ENV ?? '')).toBe(realpathSync(`${file}.pgbackrest`));
    expect(parse(`${file}.pgbackrest`).PGBACKREST_REPO1_CIPHER_PASS).toMatch(/^[0-9a-f]{64}$/);
    for (const target of [file, `${file}.pgbackrest`]) expect(statSync(target).mode & 0o777).toBe(0o600);
    for (const value of Object.values(env).filter((entry) => entry.length >= 24)) expect(output).not.toContain(value);
  });

  it('keeps every value of the old pair on an upgrade and only adds the missing keys (review I3)', () => {
    const dir = tempDir();
    const old = oldEnv(dir, ['POWERSYNC_TAG=1.29.1']);
    writeFileSync(`${old}.pgbackrest`, `PGBACKREST_REPO1_CIPHER_PASS=${'ef'.repeat(32)}\nPGBACKREST_REPO2_TYPE=s3\n`);
    const file = path.join(dir, 'server.env');
    run(['upgrade', old, file]);
    const env = parse(file);
    expect(env).toMatchObject({
      PG_PASSWORD: 'old-owner-password',
      PG_STORAGE_PASSWORD: 'old-storage-password',
      SYNC_FILE_KEY_HEX: 'cd'.repeat(32),
      SYNC_FILE_KEY_PREVIOUS_HEX: '',
      PS_JWT_SECRET_B64URL: 'j'.repeat(43),
      ENGAZ_BACKUP_DIR: '/backups/engaz/pgbackrest',
      POWERSYNC_TAG: '1.29.1',
    });
    expect(env.ENGAZ_API_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(parse(`${file}.pgbackrest`)).toEqual({ PGBACKREST_REPO1_CIPHER_PASS: 'ef'.repeat(32), PGBACKREST_REPO2_TYPE: 's3' });
    // An upgrade of the result changes nothing but the path of its own pgBackRest file.
    const again = path.join(dir, 'again.env');
    run(['upgrade', file, again]);
    expect({ ...parse(again), ENGAZ_PGBACKREST_ENV: '' }).toEqual({ ...env, ENGAZ_PGBACKREST_ENV: '' });
    expect(parse(`${again}.pgbackrest`)).toEqual(parse(`${file}.pgbackrest`));
  });

  it('rotates only on request: the old master key leads the previous list, and the JWT secret is replaced (review I3, D1)', () => {
    const dir = tempDir();
    const old = oldEnv(dir, [`SYNC_FILE_KEY_PREVIOUS_HEX=${'ab'.repeat(32)}`]);
    const rotated = path.join(dir, 'rotated.env');
    const output = run(['upgrade', old, rotated, '--rotate-master-key', '--rotate-jwt']);
    const env = parse(rotated);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
    expect(env.SYNC_FILE_KEY_HEX).not.toBe('cd'.repeat(32));
    expect(env.SYNC_FILE_KEY_PREVIOUS_HEX).toBe(`${'cd'.repeat(32)},${'ab'.repeat(32)}`);
    expect(env.PS_JWT_SECRET_B64URL).not.toBe('j'.repeat(43));
    for (const value of [env.SYNC_FILE_KEY_HEX ?? '', 'cd'.repeat(32), env.PS_JWT_SECRET_B64URL ?? '']) expect(output).not.toContain(value);
    // One flag rotates one secret: --rotate-master-key alone keeps the JWT secret.
    const keyOnly = path.join(dir, 'key-only.env');
    run(['upgrade', old, keyOnly, '--rotate-master-key']);
    expect([parse(keyOnly).SYNC_FILE_KEY_PREVIOUS_HEX, parse(keyOnly).PS_JWT_SECRET_B64URL]).toEqual([`${'cd'.repeat(32)},${'ab'.repeat(32)}`, 'j'.repeat(43)]);
  });

  it('never makes a new backup cipher pass for an env file that names one: it reads the file it names, or refuses (second review N2)', () => {
    const dir = tempDir();
    // An M1c-era env file copied away without its pgBackRest pair: the file it names is gone too.
    const named = path.join(dir, 'named.pgbackrest');
    const old = oldEnv(dir, [`ENGAZ_PGBACKREST_ENV=${named}`]);
    const refused = path.join(dir, 'refused.env');
    expect(() => run(['upgrade', old, refused])).toThrow(/pgBackRest/);
    expect([existsSync(refused), existsSync(`${refused}.pgbackrest`)]).toEqual([false, false]);
    // The file it names is there: its cipher pass travels on.
    writeFileSync(named, `PGBACKREST_REPO1_CIPHER_PASS=${'ef'.repeat(32)}\n`);
    const kept = path.join(dir, 'kept.env');
    run(['upgrade', old, kept]);
    expect(parse(`${kept}.pgbackrest`)).toEqual({ PGBACKREST_REPO1_CIPHER_PASS: 'ef'.repeat(32) });
    // An old file that names none (M0, decision C17) gets a new pass.
    const m0Dir = tempDir();
    const fresh = path.join(m0Dir, 'server.env');
    run(['upgrade', oldEnv(m0Dir), fresh]);
    expect(parse(`${fresh}.pgbackrest`).PGBACKREST_REPO1_CIPHER_PASS).toMatch(/^[0-9a-f]{64}$/);
  });

  it('never writes over an existing file', () => {
    const file = path.join(tempDir(), 'server.env');
    writeFileSync(file, 'KEEP=1\n');
    expect(() => run(['new', file, '--backup-dir', '/backups/engaz/pgbackrest'])).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('KEEP=1\n');
  });
});
