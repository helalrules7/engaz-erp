import { createDb } from '@engaz/db';
import { buildApp } from './app';
import { loadConfig } from './config';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
const app = buildApp({ db, cfg, logger: true });
await app.listen({ port: cfg.port, host: cfg.host });
console.log(`api listening on http://${cfg.host}:${cfg.port}`);
