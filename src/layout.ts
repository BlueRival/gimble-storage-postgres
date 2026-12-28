import { UsageError } from '@gimble/server';

/** The table as SQL names it. The name goes into the text of each query, so only plain names are taken. */
export function quoted(table: string): string {
  if (!/^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/.test(table)) {
    throw new UsageError('Give the table a name of lower-case letters, digits and _, such as crm_entries.');
  }
  return table
    .split('.')
    .map((part) => `"${part}"`)
    .join('.');
}

/** Makes the table. The texts sort by their bytes, whatever language the database is set to. */
const create = (name: string) => [
  `CREATE TABLE ${name} (
  collection text COLLATE "C" NOT NULL,
  id text COLLATE "C" NOT NULL,
  group_id text COLLATE "C" NOT NULL,
  value text NOT NULL,
  due_at text COLLATE "C" NOT NULL,
  PRIMARY KEY (collection, id)
)`,
  `CREATE INDEX ON ${name} (collection, group_id, id)`,
  `CREATE INDEX ON ${name} (collection, due_at)`,
];

/** What the table needs, from the names of the columns it has. Version 0.0.4 called the group an owner. */
export function changesFor(name: string, columns: readonly string[]): readonly string[] {
  if (columns.length === 0) return create(name);
  return columns.includes('owner') ? [`ALTER TABLE ${name} RENAME COLUMN owner TO group_id`] : [];
}
