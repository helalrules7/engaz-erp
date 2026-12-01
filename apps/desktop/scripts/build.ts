import { mkdirSync, writeFileSync } from 'node:fs';
import { build, type BuildOptions } from 'esbuild';
import { originsFor } from '../src/endpoints';

// One CommonJS bundle for Electron's main process; electron itself comes from the runtime.
const common: BuildOptions = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: 'linked', logLevel: 'warning' };
mkdirSync('dist', { recursive: true });
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'dist/main.cjs' });
// The preload runs in a sandboxed renderer: CommonJS, and nothing but electron and the channel names.
await build({ ...common, entryPoints: ['src/preload.ts'], outfile: 'dist/preload.cjs' });
// The installed app's CSP allows exactly the origins its web build talks to (ENGAZ_PUBLIC_URL, set by the installer build).
const publicUrl = process.env.ENGAZ_PUBLIC_URL?.trim();
writeFileSync('dist/endpoints.json', JSON.stringify({ origins: publicUrl ? originsFor(publicUrl) : [] }));
console.log(`desktop build: dist/main.cjs${publicUrl ? ` for ${new URL(publicUrl).origin}` : ' (development origins)'}`);
