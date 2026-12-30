// Written from https://www.postgresql.org/docs/current/sql-do.html,
// https://www.postgresql.org/docs/current/functions-info.html (to_regclass),
// https://www.postgresql.org/docs/current/explicit-locking.html (advisory locks),
// https://www.postgresql.org/docs/current/datatype-json.html and
// https://www.postgresql.org/docs/current/sql-syntax-lexical.html (names have at most 63 bytes).
import { UsageError } from '@gimble/core';

/** A table as SQL names it. The name goes into the text of each query, so only plain names are taken. */
export function nameOf(prefix: string, collection: string): string {
  if (!/^[a-z_][a-z0-9_]{0,39}$/.test(prefix)) {
    throw new UsageError('Give tablePrefix up to 40 lower-case letters, digits and _, such as gimble_.');
  }
  return `"${prefix}${collection}"`;
}

/**
 * Makes the table when it is not there, one process at a time. It looks first, because a user without the right to
 * make tables may not even say CREATE TABLE IF NOT EXISTS. `json` keeps the text as it was given, and `jsonb` does not.
 */
export const creationOf = (table: string): string => `DO $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('gimble ${table}'));
  IF to_regclass('${table}') IS NULL THEN
    CREATE TABLE ${table} (
      id text COLLATE "C" PRIMARY KEY,
      type text NOT NULL,
      secret text NOT NULL,
      options json NOT NULL,
      due_at timestamptz,
      held_until timestamptz,
      version integer NOT NULL
    );
    CREATE INDEX ON ${table} (due_at);
  END IF;
END $$`;
