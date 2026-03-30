import sql from 'mssql';
import type { DbConnectionStatus } from './types';

const dbConfig: sql.config = {
  server: process.env.SQL_SERVER || '',
  database: process.env.SQL_DATABASE || '',
  user: process.env.SQL_USER || '',
  password: process.env.SQL_PASSWORD || '',
  connectionTimeout: 30000,
  requestTimeout: 30000,
  options: {
    encrypt: true,
    trustServerCertificate: false,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

let pool: sql.ConnectionPool | null = null;

export async function getPool(): Promise<sql.ConnectionPool> {
  if (!pool) {
    pool = await sql.connect(dbConfig);
    console.log(`Connected to SQL Database: ${dbConfig.server}/${dbConfig.database}`);
  }
  return pool;
}

export async function checkConnection(): Promise<DbConnectionStatus> {
  try {
    const p = await getPool();
    const start = Date.now();
    await p.request().query('SELECT 1 AS healthy');
    return { connected: true, latencyMs: Date.now() - start };
  } catch (error) {
    const err = error as Error;
    return { connected: false, error: err.message };
  }
}

export { sql };
