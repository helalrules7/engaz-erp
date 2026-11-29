import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Network, Wait, type StartedNetwork, type StartedTestContainer } from 'testcontainers';
import type pg from 'pg';
import { createDb, migrateDb, type Db } from '@engaz/db';
import { testConfig } from './helpers';

/** The exact image M0 proved (report, "الإصدارات اللي اشتغلت"). */
export const POWERSYNC_IMAGE = 'journeyapps/powersync-service@sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635';

const CONFIG_DIR = new URL('../../../infra/dev/powersync/', import.meta.url);

export interface SyncStack {
  db: Db;
  pool: pg.Pool;
  powersyncUrl: string;
  stop: () => Promise<void>;
}

/** Postgres with logical replication + the real PowerSync service running the repo's service.yaml and sync-config.yaml. */
export async function startSyncStack(): Promise<SyncStack> {
  const cleanups: Array<() => Promise<unknown>> = [];
  /** Reverse order (PowerSync, then Postgres, then the network); one failing step never skips the rest. */
  const cleanup = async (): Promise<void> => {
    for (const step of [...cleanups].reverse()) await Promise.allSettled([step()]);
  };
  const logs: string[] = [];
  try {
    const network: StartedNetwork = await new Network().start();
    cleanups.push(() => network.stop());
    const postgres: StartedPostgreSqlContainer = await new PostgreSqlContainer('postgres:18')
      .withCommand(['postgres', '-c', 'wal_level=logical'])
      .withNetwork(network)
      .withNetworkAliases('pg')
      .withUsername('engaz')
      .withPassword('engaz')
      .withDatabase('engaz')
      .start();
    cleanups.push(() => postgres.stop());
    const { db, pool } = createDb(postgres.getConnectionUri());
    cleanups.push(() => pool.end());
    await migrateDb(db);
    await pool.query('CREATE DATABASE powersync_storage');
    const powersync: StartedTestContainer = await new GenericContainer(POWERSYNC_IMAGE)
      .withNetwork(network)
      .withCommand(['start', '-r', 'unified'])
      .withEnvironment({
        POWERSYNC_CONFIG_PATH: '/config/service.yaml',
        PS_DATA_SOURCE_URI: 'postgres://engaz:engaz@pg:5432/engaz',
        PS_STORAGE_SOURCE_URI: 'postgres://engaz:engaz@pg:5432/powersync_storage',
        PS_PORT: '8080',
        PS_JWT_SECRET_B64URL: testConfig.jwtSecretB64Url,
      })
      .withCopyContentToContainer([
        { content: readFileSync(new URL('service.yaml', CONFIG_DIR), 'utf8'), target: '/config/service.yaml' },
        { content: readFileSync(new URL('sync-config.yaml', CONFIG_DIR), 'utf8'), target: '/config/sync-config.yaml' },
      ])
      .withExposedPorts(8080)
      .withLogConsumer((stream) => stream.on('data', (line) => logs.push(String(line))))
      .withWaitStrategy(Wait.forHttp('/probes/liveness', 8080).forStatusCode(200))
      .withStartupTimeout(120_000)
      .start();
    cleanups.push(() => powersync.stop());
    return {
      db,
      pool,
      powersyncUrl: `http://${powersync.getHost()}:${powersync.getMappedPort(8080)}`,
      stop: cleanup,
    };
  } catch (error) {
    await cleanup();
    // A sync-config.yaml the service cannot compile shows up here, in the service's own words.
    throw new Error(`Sync stack did not start. Last PowerSync log lines:\n${logs.slice(-40).join('')}`, { cause: error });
  }
}
