import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../../infra/server/master-key.sh', import.meta.url));
const CURRENT = 'ab'.repeat(32);
const NEWER = 'cd'.repeat(32);
const OLDER = 'ef'.repeat(32);
/** The id apps/api/src/master-keys.ts gives a key; its test pins the same vector. */
const idOf = (key: string): string => createHash('sha256').update(`engaz-master-key-id-v1:${key.toLowerCase()}`).digest('hex').slice(0, 16);
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-keys-'));
  dirs.push(dir);
  return dir;
}

function envFile(dir: string): string {
  const file = path.join(dir, 'server.env');
  writeFileSync(file, `PG_USER=engaz\nSYNC_FILE_KEY_HEX=${CURRENT}\nSYNC_FILE_KEY_PREVIOUS_HEX=${NEWER},${OLDER}\nENGAZ_RELEASE=abc\n`, { mode: 0o600 });
  return file;
}

/** A docker on PATH that logs its arguments, prints `output` (the CLI's answer) and exits with `exitCode`. */
function withFakeDocker(dir: string, exitCode: number, output = ''): NodeJS.ProcessEnv {
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'docker'), '#!/bin/sh\necho "$@" >>"$FAKE_DOCKER_LOG"\n[ -z "$FAKE_DOCKER_OUT" ] || echo "$FAKE_DOCKER_OUT"\nexit "$FAKE_DOCKER_EXIT"\n');
  chmodSync(path.join(bin, 'docker'), 0o755);
  return {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    FAKE_DOCKER_LOG: path.join(dir, 'docker.log'),
    FAKE_DOCKER_EXIT: String(exitCode),
    FAKE_DOCKER_OUT: output,
  };
}

/** Runs the script expecting a failure: its exit status and stderr. */
function failure(args: string[], env: NodeJS.ProcessEnv): { status: number | null; stderr: string } {
  try {
    run(args, env);
  } catch (error) {
    const { status, stderr } = error as { status: number | null; stderr: string };
    return { status, stderr: String(stderr) };
  }
  throw new Error('master-key.sh did not fail');
}

const run = (args: string[], env: NodeJS.ProcessEnv = process.env): string =>
  execFileSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });

describe('master-key.sh (D1, review I2)', () => {
  it('names every key by the id the API records, never by the key', () => {
    expect(idOf('ab'.repeat(32))).toBe('19179fcec722c4db');
    const output = run(['ids', envFile(tempDir())]);
    expect(output).toBe(`current ${idOf(CURRENT)}\nprevious ${idOf(NEWER)}\nprevious ${idOf(OLDER)}\n`);
  });

  it('keeps a previous key while the device check refuses, and leaves the file as it was', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    const env = withFakeDocker(dir, 1, `1 device(s) still need master key ${idOf(OLDER)}`);
    const result = failure(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], env);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/kept: master key/);
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).toContain(`--profile tools run --rm --no-deps -T migrate node dist/master-keys.mjs devices-on ${idOf(OLDER)}`);
  });

  it('takes only that key out once no device needs it, keeps every other line and mode 600, and prints no key', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const output = run(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(dir, 0, `no device needs master key ${idOf(OLDER)}`));
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).toContain(`devices-on ${idOf(OLDER)}`);
    expect(readFileSync(file, 'utf8')).toBe(`PG_USER=engaz\nSYNC_FILE_KEY_HEX=${CURRENT}\nSYNC_FILE_KEY_PREVIOUS_HEX=${NEWER}\nENGAZ_RELEASE=abc\n`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    for (const key of [CURRENT, NEWER, OLDER]) expect(output).not.toContain(key);
  });

  it('does not take it as clean when the check exits 0 without printing its all-clear line, as when the CLI never ran (review N3)', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    const answers = ['', `no device needs master key ${idOf(NEWER)}`, `no device needs master key ${idOf(OLDER)} (partial)`];
    for (const answer of answers) {
      const result = failure(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(tempDir(), 0, answer));
      expect([result.status, result.stderr]).toEqual([1, expect.stringMatching(/kept: master key/)]);
    }
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('refuses a drop of an id that is not in the list before it reaches docker', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    for (const id of [idOf(CURRENT), '0000000000000000']) {
      const other = tempDir();
      const result = failure(['drop', file, id, '--project', 'engaz-staging'], withFakeDocker(other, 0, `no device needs master key ${id}`));
      expect([result.status, result.stderr]).toEqual([2, expect.stringMatching(/holds no key/)]);
      expect(existsSync(path.join(other, 'docker.log'))).toBe(false);
    }
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('ends the sessions of web and desktop devices on a previous key through the same service, leaves the env file alone, and refuses an id it does not hold (D-R1, review N1)', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    const output = run(['end-sessions', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(dir, 0, 'ended the sessions of 2 web or desktop device(s)'));
    expect(output).toContain('ended the sessions of 2');
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).toContain(`--profile tools run --rm --no-deps -T migrate node dist/master-keys.mjs end-sessions ${idOf(OLDER)}`);
    // Not the current key, and not an id the file does not hold: those refusals never reach docker.
    for (const id of [idOf(CURRENT), '0000000000000000']) {
      const other = tempDir();
      expect(() => run(['end-sessions', file, id, '--project', 'engaz-staging'], withFakeDocker(other, 0))).toThrow(/holds no key/);
      expect(existsSync(path.join(other, 'docker.log'))).toBe(false);
    }
  });
});
