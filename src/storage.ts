import type { Entry, EntryContent, EntryKey, Storage } from '@gimble/server';
import { changesFor } from './layout.js';

type Values = (string | number)[];

/** What is used of a pool or of one connection of the package `pg`. */
interface Queries {
  query: (sql: string, values?: Values) => Promise<{ readonly rows: readonly Row[] }>;
}

interface Connection extends Queries {
  on: (event: 'error', listener: () => void) => object;
  off: (event: 'error', listener: () => void) => object;
  release: (destroy: boolean) => void;
}

/** What is used of a `Pool` of the package `pg`. */
export interface PostgresPool extends Queries {
  connect: () => Promise<Connection>;
  end: () => Promise<void>;
}

/** An entry, or the name of a column of the table. */
type Row = Entry & { readonly name?: string };

const columns = 'collection, id, group_id AS "group", value, due_at AS "dueAt"';

type Work = (current: Entry) => Promise<EntryContent | undefined>;

/** Runs `work` on the locked row and saves what it gives. The row stays locked until the transaction ends. */
async function changeRow(client: Queries, name: string, { key, work }: { key: EntryKey; work: Work }) {
  const at = [key.collection, key.id];
  const locked = `SELECT ${columns} FROM ${name} WHERE collection = $1 AND id = $2 FOR UPDATE`;
  const [current] = (await client.query(locked, at)).rows;
  if (current === undefined) return false;
  const next = await work(current);
  await (next === undefined
    ? client.query(`DELETE FROM ${name} WHERE collection = $1 AND id = $2`, at)
    : client.query(`UPDATE ${name} SET value = $3, due_at = $4 WHERE collection = $1 AND id = $2`, [
        ...at,
        next.value,
        next.dueAt,
      ]));
  return true;
}

/** Runs `work` in a transaction of its own connection. A connection that failed is not used again. */
async function inTransaction<T>(pool: PostgresPool, work: (client: Queries) => Promise<T>) {
  const client = await pool.connect();
  // While no query runs, a lost connection is only an event, and one that nobody hears ends the process. The next query
  // fails then.
  const lost = () => undefined;
  client.on('error', lost);
  let broken = true;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    broken = false;
    return result;
  } finally {
    client.off('error', lost);
    // Closing a connection undoes its open transaction.
    client.release(broken);
  }
}

/** Makes the table or brings it up to date, one process at a time. A table that is right is only looked at. */
async function prepareTable(client: Queries, name: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`gimble ${name}`]);
  const { rows } = await client.query(
    'SELECT attname AS name FROM pg_attribute WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped',
    [name],
  );
  for (const change of changesFor(
    name,
    rows.flatMap((row) => row.name ?? []),
  ))
    await client.query(change);
}

/** Takes rows that are due. They are chosen in a query of their own, which runs once, so that the limit holds. */
const claimIn = (name: string) => `WITH due AS MATERIALIZED (
  SELECT collection, id, due_at AS was FROM ${name} WHERE collection = $1 AND due_at < $2
  ORDER BY due_at LIMIT $4 FOR UPDATE SKIP LOCKED
), taken AS (
  UPDATE ${name} AS entry SET due_at = $3 FROM due
  WHERE entry.collection = due.collection AND entry.id = due.id RETURNING entry.*, due.was
) SELECT ${columns} FROM taken ORDER BY was`;

/** The storage in the table `name`, which is quoted already. */
export function storageOn(pool: PostgresPool, name: string): Storage {
  const rows = async (sql: string, values: Values) => (await pool.query(sql, values)).rows;
  return {
    prepare: async () => inTransaction(pool, async (client) => prepareTable(client, name)),
    insert: async ({ collection, id, group, value, dueAt }) => {
      const sql = `INSERT INTO ${name} (collection, id, group_id, value, due_at) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING RETURNING id`;
      return (await rows(sql, [collection, id, group, value, dueAt])).length === 1;
    },
    read: async ({ collection, id }) => {
      const [entry] = await rows(`SELECT ${columns} FROM ${name} WHERE collection = $1 AND id = $2`, [collection, id]);
      return entry;
    },
    change: async (key, work) => inTransaction(pool, async (client) => changeRow(client, name, { key, work })),
    list: async ({ collection, group, after = '', limit }) => {
      const page = `SELECT ${columns} FROM ${name} WHERE collection = $1 AND id > $2`;
      return group === undefined
        ? rows(`${page} ORDER BY id LIMIT $3`, [collection, after, limit])
        : rows(`${page} AND group_id = $4 ORDER BY id LIMIT $3`, [collection, after, limit, group]);
    },
    claim: async ({ collection, before, until, limit }) => rows(claimIn(name), [collection, before, until, limit]),
    close: async () => pool.end(),
  };
}
