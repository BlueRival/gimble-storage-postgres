// Runs the storage against a real PostgreSQL. GIMBLE_POSTGRES_URL names a database the test may make a table in.
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { Entry } from '@gimble/server';
import { storageChecks } from '@gimble/server/testkit';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect } from '../../src/index.js';

const url = process.env['GIMBLE_POSTGRES_URL'];
if (url === undefined) throw new Error('Set GIMBLE_POSTGRES_URL to the address of a test database.');
const nameOf = () => `gimble_test_${randomUUID().replaceAll('-', '')}`;
const [table, oldTable] = [nameOf(), nameOf()];
const [storage, other] = [connect({ url, table }), connect({ url, table })];
const pool = new Pool({ connectionString: url });

beforeAll(async () => Promise.all([storage, other, storage, other].map(async (one) => one.prepare())));
afterAll(async () => {
  await Promise.all([storage.close(), other.close()]);
  await pool.query(`DROP TABLE ${table}, ${oldTable}`);
  await pool.end();
});

const entryOf = (): Entry => ({
  collection: 'connection',
  id: randomUUID(),
  group: 'customer-1',
  value: '',
  dueAt: '2026-01-31T09:00:00.000Z',
});

describe('the storage', () => {
  it.each(storageChecks)('$name', async ({ run }) => run(storage));

  it('makes changes of two servers one at a time', async () => {
    const entry = entryOf();
    await storage.insert(entry);
    const work = async ({ value, dueAt }: Entry) => {
      await wait(5);
      return { value: `${value}x`, dueAt };
    };
    await Promise.all([storage, other, storage, other].map(async (one) => one.change(entry, work)));
    expect((await other.read(entry))?.value).toBe('xxxx');
  });

  it('saves nothing and rejects when the connection is lost during the work', async () => {
    const entry = entryOf();
    await storage.insert(entry);
    const holders = `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE state = 'idle in transaction' AND query LIKE $1`;
    const work = async ({ dueAt }: Entry) => {
      const ended = await pool.query(holders, [`%${table}%`]);
      expect(ended.rowCount).toBe(1);
      await wait(50);
      return { value: 'lost', dueAt };
    };
    await expect(storage.change(entry, work)).rejects.toThrow();
    expect(await storage.read(entry)).toEqual(entry);
    expect(await storage.change(entry, async () => undefined)).toBe(true);
  });

  it('brings a table of version 0.0.4 up to date, and keeps its entries', async () => {
    await pool.query(`CREATE TABLE ${oldTable} (
      collection text COLLATE "C" NOT NULL, id text COLLATE "C" NOT NULL, owner text COLLATE "C" NOT NULL,
      value text NOT NULL, due_at text COLLATE "C" NOT NULL, PRIMARY KEY (collection, id))`);
    const entry = entryOf();
    const values = [entry.collection, entry.id, entry.group, entry.value, entry.dueAt];
    await pool.query(`INSERT INTO ${oldTable} VALUES ($1, $2, $3, $4, $5)`, values);
    const old = connect({ url, table: oldTable });
    await old.prepare();
    expect(await old.list({ collection: 'connection', group: entry.group, limit: 1 })).toEqual([entry]);
    await old.close();
  });

  it('finds what is due and the connections of a group by an index, however large the table is', async () => {
    await pool.query(`INSERT INTO ${table} SELECT 'connection', 'many-' || n, 'group-' || n % 1000, 'v',
      '2026-01-31T09:00:00.000Z' FROM generate_series(1, 20000) AS n`);
    await pool.query(`ANALYZE ${table}`);
    const plan = async (where: string) =>
      JSON.stringify(
        (await pool.query(`EXPLAIN SELECT id FROM ${table} WHERE collection = 'connection' AND ${where}`)).rows,
      );
    expect(await plan(`due_at < '2020' ORDER BY due_at LIMIT 5`)).toContain('Index');
    expect(await plan(`group_id = 'group-1' AND id > '' ORDER BY id LIMIT 100`)).toContain('Index');
  });
});
