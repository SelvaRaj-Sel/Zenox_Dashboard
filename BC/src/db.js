import 'dotenv/config';
import odbc from 'odbc';

for (const key of ['DB_DSN', 'DB_USER', 'DB_NAME']) {
  if (!process.env[key]) {
    throw new Error(`Missing configuration: ${key}`);
  }
}

if (process.env.DB_PASSWORD === undefined) {
  throw new Error('Missing configuration: DB_PASSWORD');
}

const connectionString =
  process.env.DB_CONNECTION_STRING ||
  `DSN=${process.env.DB_DSN};UID=${process.env.DB_USER};PWD=${process.env.DB_PASSWORD};Database=${process.env.DB_NAME};`;

let poolInstance = null;

async function getPool() {
  if (!poolInstance) {
    poolInstance = await odbc.pool({
      connectionString,
      initialSize: 2,
      incrementSize: 2,
      maxSize: 10,
      loginTimeout: 10,
      connectionTimeout: 10,
    });
  }
  return poolInstance;
}

function formatParam(val) {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) {
    
    return val.toISOString().replace('T', ' ').replace('Z', '');
  }
  return val;
}

export const db = {
  async query(sql, params = []) {
    const pool = await getPool();
    const cleanParams = params.map(formatParam);
    return pool.query(sql, cleanParams);
  },

  async end() {
    if (poolInstance) {
      await poolInstance.close();
      poolInstance = null;
    }
  },
};
