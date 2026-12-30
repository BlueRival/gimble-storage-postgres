// Written from https://node-postgres.com/apis/pool.
import { type CredentialStore, type Storage, UsageError } from '@gimble/core';
import { Pool } from 'pg';
import { credentialsIn } from './credentials.js';
import { creationOf, nameOf } from './layout.js';

export interface PostgresStorageOptions {
  /** The address of the database, such as `postgres://user:password@db.example.com:5432/app`. */
  readonly url: string;
  /** What the names of the tables start with: `gimble_` unless another is given. */
  readonly tablePrefix?: string;
}

/** Keeps what gimble stores in a PostgreSQL database. Pass it to `createCore`, which starts and stops it. */
export class PostgresStorage implements Storage {
  readonly #url: string;
  readonly #credentials: string;
  #pool: Pool | undefined;

  constructor({ url, tablePrefix = 'gimble_' }: PostgresStorageOptions) {
    this.#url = url;
    this.#credentials = nameOf(tablePrefix, 'credentials');
  }

  /** Connects, and makes the table when it is not there. */
  readonly start = async (): Promise<void> => {
    if (this.#pool !== undefined) return;
    const pool = new Pool({ connectionString: this.#url });
    // The pool replaces an idle connection that the database ended, and an event that nobody hears ends the process.
    pool.on('error', () => undefined);
    this.#pool = pool;
    try {
      await pool.query(creationOf(this.#credentials));
    } catch (error) {
      await this.stop();
      throw error;
    }
  };

  readonly stop = async (): Promise<void> => {
    const pool = this.#pool;
    this.#pool = undefined;
    await pool?.end();
  };

  readonly credentials = (): CredentialStore =>
    credentialsIn(this.#credentials, async (sql, values) => {
      if (this.#pool === undefined) throw new UsageError('The storage is not started. Call start() of the core first.');
      return this.#pool.query(sql, [...values]);
    });
}
