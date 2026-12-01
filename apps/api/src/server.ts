import { createDb } from '@engaz/db';
import { buildApp } from './app';
import { loadConfig } from './config';
import { startMaintenance } from './maintenance';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
const app = buildApp({ db, cfg, logger: true });
await app.listen({ port: cfg.port, host: cfg.host });
startMaintenance(db, app.log);
console.log(`api listening on http://${cfg.host}:${cfg.port}`);
