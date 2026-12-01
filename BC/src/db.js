import 'dotenv/config';
import fs from 'node:fs';
import mysql from 'mysql2/promise';

for (const key of ['DB_HOST', 'DB_USER', 'DB_NAME']) {
  if (!process.env[key]) {
    throw new Error(`Missing configuration: ${key}`);
  }
}

if (process.env.DB_PASSWORD === undefined) {
  throw new Error('Missing configuration: DB_PASSWORD');
}

// TLS is required by TiDB Cloud. DB_SSL=true turns it on (verified against the
// system CA store, or DB_SSL_CA if given). Local MySQL keeps working with it unset.
const ssl =
  process.env.DB_SSL === 'true'
    ? {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        ...(process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA) } : {}),
      }
    : undefined;

export const db = mysql.createPool({
  ssl,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 100,
  connectTimeout: 10000,
  timezone: 'Z',
  charset: 'utf8mb4',
});