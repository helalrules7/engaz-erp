import { build } from 'esbuild';

// The API image runs plain Node on these bundles (M0 report: no dev dependencies or tsx in the image). argon2 is native
// and installed beside them; pg-native is an optional pg add-on that is never loaded. The banner gives the CommonJS
// parts of the bundle (Fastify, pg) a require() inside an ES module.
await build({
  entryPoints: {
    server: 'src/server.ts',
    migrate: '../../packages/db/scripts/migrate.ts',
    'bootstrap-company': 'scripts/bootstrap-company.ts',
    // D1: the old-master-key check (infra/server/master-key.sh), run in the migrate service as the database owner.
    'master-keys': 'scripts/master-keys.ts',
  },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['argon2', 'pg-native'],
  banner: { js: "import { createRequire as engazCreateRequire } from 'node:module'; const require = engazCreateRequire(import.meta.url);" },
  sourcemap: 'linked',
  logLevel: 'warning',
});
console.log('api bundles: dist/server.mjs, dist/migrate.mjs, dist/bootstrap-company.mjs, dist/master-keys.mjs');
