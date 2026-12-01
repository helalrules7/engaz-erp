import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

describe('preload (review I1: a sandboxed preload may require only electron)', () => {
  it('the bundle built from preload.ts requires nothing but electron', async () => {
    const { outputFiles } = await build({
      entryPoints: ['src/preload.ts'],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['electron'],
      write: false,
      outfile: 'dist/preload.cjs',
      logLevel: 'silent',
    });
    const code = outputFiles[0]?.text ?? '';
    const required = [...code.matchAll(/require\(["']([^"']+)["']\)/g)].map((match) => match[1]);
    expect(required.length).toBeGreaterThan(0);
    expect(new Set(required)).toEqual(new Set(['electron']));
  });
});
