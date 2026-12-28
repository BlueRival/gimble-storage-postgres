// Written from https://node-postgres.com/features/transactions, https://node-postgres.com/apis/pool,
// https://www.postgresql.org/docs/current/explicit-locking.html (row locks and advisory locks),
// https://www.postgresql.org/docs/current/sql-select.html (SKIP LOCKED) and
// https://www.postgresql.org/docs/current/collation.html.
import type { Storage } from '@gimble/server';
import { Pool } from 'pg';
import { quoted } from './layout.js';
import { storageOn } from './storage.js';

export interface PostgresAddress {
  /** The address of the database, such as `postgres://user:password@db.example.com:5432/app`. */
  readonly url: string;
  /** The table to use, `crm_entries` unless another is given. A schema can stand before it. */
  readonly table?: string;
}

/**
 * Keeps the entries of `createServer` in one table of a PostgreSQL database. It connects at the first use. Call
 * `prepare` once before that, and `close` at the end.
 */
export function connect({ url, table = 'crm_entries' }: PostgresAddress): Storage {
  const name = quoted(table);
  const pool = new Pool({ connectionString: url });
  // The pool replaces an idle connection that the database ended, and an event that nobody hears ends the process.
  pool.on('error', () => undefined);
  return storageOn(pool, name);
}
