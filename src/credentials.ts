// Written from https://node-postgres.com/features/types, https://node-postgres.com/features/queries,
// https://www.postgresql.org/docs/current/transaction-iso.html (two updates of one row at the same time) and
// https://www.postgresql.org/docs/current/sql-select.html (SKIP LOCKED).
import type { Credential, CredentialStore } from '@gimble/core';

type Value = string | number | boolean | null;

/** A record as `pg` gives it: a moment is a `Date`. */
type Row = Omit<Credential, 'dueAt'> & { readonly dueAt: Date | null };

/** Sends one query to the database. */
export type Send = (
  sql: string,
  values: readonly Value[],
) => Promise<{ readonly rows: readonly Row[]; readonly rowCount: number | null }>;

const columns = 'id, type, secret, options, due_at AS "dueAt", version';

const recordOf = ({ dueAt, ...rest }: Row): Credential => ({ ...rest, dueAt: dueAt?.toISOString() ?? null });

/**
 * The queries for one table. Each function is one statement, so PostgreSQL does it whole or not at all, and an update
 * of a row that another process has just changed looks at the row again.
 */
const queriesOf = (table: string) => ({
  create: `INSERT INTO ${table} (id, type, secret, options, due_at, version) VALUES ($1, $2, $3, $4, $5, 1)`,
  get: `SELECT ${columns} FROM ${table} WHERE id = $1`,
  update: `UPDATE ${table} SET secret = coalesce($3, secret), options = coalesce($4::json, options),
    due_at = CASE WHEN $5::boolean THEN $6::timestamptz ELSE due_at END, held_until = NULL, version = version + 1
    WHERE id = $1 AND version = $2`,
  delete: `DELETE FROM ${table} WHERE id = $1`,
  claim: `UPDATE ${table} SET held_until = $3, version = version + 1
    WHERE id = $1 AND (held_until IS NULL OR held_until <= $2) RETURNING ${columns}`,
  // The rows are chosen in a query of their own, which runs once, so that the limit holds.
  claimDue: `WITH due AS MATERIALIZED (
      SELECT id AS due_id FROM ${table} WHERE due_at <= $1 AND (held_until IS NULL OR held_until <= $1)
      ORDER BY due_at LIMIT $3 FOR UPDATE SKIP LOCKED
    ), taken AS (
      UPDATE ${table} SET held_until = $2, version = version + 1 FROM due WHERE id = due_id RETURNING ${columns}
    ) SELECT * FROM taken ORDER BY "dueAt"`,
});

/** The credentials in the table, whose name is quoted already. */
export function credentialsIn(table: string, send: Send): CredentialStore {
  const queries = queriesOf(table);
  const changesOne = async (sql: string, values: readonly Value[]) => (await send(sql, values)).rowCount === 1;
  const read = async (sql: string, values: readonly Value[]) => (await send(sql, values)).rows.map(recordOf);
  return {
    create: async ({ id, type, secret, options, dueAt }) => {
      await send(queries.create, [id, type, secret, JSON.stringify(options), dueAt]);
    },
    get: async (id) => (await read(queries.get, [id]))[0],
    update: async (id, version, { secret = null, options, dueAt }) => {
      const text = options === undefined ? null : JSON.stringify(options);
      return changesOne(queries.update, [id, version, secret, text, dueAt !== undefined, dueAt ?? null]);
    },
    delete: async (id) => changesOne(queries.delete, [id]),
    claim: async (id, { now, holdUntil }) => (await read(queries.claim, [id, now, holdUntil]))[0],
    claimDue: async ({ now, holdUntil, limit }) => read(queries.claimDue, [now, holdUntil, limit]),
  };
}
