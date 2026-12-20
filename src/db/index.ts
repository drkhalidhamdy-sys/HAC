import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const useSsl =
    process.env.SQL_SSL === 'true' || process.env.SQL_SSL === '1';
  const sslConfig = useSsl ? { rejectUnauthorized: false } : undefined;
  const parsedPort = Number(process.env.SQL_PORT || 5432);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432;

  const baseConfig: PoolConfig = {
    max: Number(process.env.SQL_POOL_MAX || 10),
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: true,
    ...(sslConfig ? { ssl: sslConfig } : {}),
  };

  if (process.env.DATABASE_URL && !process.env.SQL_HOST) {
    return {
      ...baseConfig,
      connectionString: process.env.DATABASE_URL,
    };
  }

  return {
    ...baseConfig,
    host: process.env.SQL_HOST,
    port,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = err?.message || '';
      const code = err?.code || '';
      const isTransientIdleClose =
        msg.includes('Connection terminated unexpectedly') ||
        msg.includes('terminating connection due to administrator command') ||
        code === 'ECONNRESET' ||
        code === 'EPIPE' ||
        code === '57P01';

      // pg.Pool automatically evicts dead idle clients and opens fresh connections on the next query.
      if (!isTransientIdleClose) {
        console.warn('SQL pool client error (auto-recovering):', msg || code);
      }
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
