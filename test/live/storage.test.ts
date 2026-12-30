// Runs the storage against a real PostgreSQL. GIMBLE_POSTGRES_URL names a database the test may make a table in.
import { randomUUID } from 'node:crypto';
import type { Credential } from '@gimble/core';
import { storageChecks } from '@gimble/core/testkit';
import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { PostgresStorage } from '../../src/index.js';

const url = process.env['GIMBLE_POSTGRES_URL'];
if (url === undefined) throw new Error('Set GIMBLE_POSTGRES_URL to the address of a test database.');
const tablePrefix = `gimble_test_${randomUUID().slice(0, 8)}_`;
const table = `${tablePrefix}credentials`;
const make = () => new PostgresStorage({ url, tablePrefix });
const pool = new Pool({ connectionString: url });

afterAll(async () => {
  await pool.query(`DROP TABLE ${table}`);
  await pool.end();
});

const recordOf = (): Omit<Credential, 'version'> => ({
  id: randomUUID(),
  type: 'example-crm',
  secret: 'secret',
  options: {},
  dueAt: null,
});

describe('the storage', () => {
  it('makes one table when many processes start at once', async () => {
    const storages = Array.from({ length: 8 }, make);
    await Promise.all(storages.map(async (storage) => storage.start()));
    const record = recordOf();
    await storages[0]?.credentials().create(record);
    expect(await storages[7]?.credentials().get(record.id)).toEqual({ ...record, version: 1 });
    await Promise.all(storages.map(async (storage) => storage.stop()));
  });

  it.each(storageChecks)('$name', async ({ run }) => run(make));

  it('goes on when the database has ended its connections', async () => {
    const storage = make();
    await storage.start();
    const record = recordOf();
    await storage.credentials().create(record);
    const idle = `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE pid <> pg_backend_pid() AND query LIKE $1`;
    // It answers once each connection got the order to end. The storage has at most one that did not hear of it yet.
    expect((await pool.query(idle, [`%INSERT INTO "${table}"%`])).rowCount).toBe(1);
    const get = async () => storage.credentials().get(record.id);
    expect(await get().catch(get)).toEqual({ ...record, version: 1 });
    await storage.stop();
  });

  it('starts for a user who may use the table and make none', async () => {
    const user = `${tablePrefix}user`;
    await pool.query(
      `CREATE ROLE ${user} LOGIN PASSWORD 'test'; GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO ${user}`,
    );
    const address = new URL(url);
    [address.username, address.password] = [user, 'test'];
    const storage = new PostgresStorage({ url: address.href, tablePrefix });
    await storage.start();
    expect(await storage.credentials().get('none')).toBeUndefined();
    await storage.stop();
    await pool.query(`REVOKE ALL ON ${table} FROM ${user}; DROP ROLE ${user}`);
  });

  it('finds what is due by an index, however large the table is', async () => {
    await pool.query(`INSERT INTO ${table} (id, type, secret, options, due_at, version)
      SELECT 'many-' || n, 'example-crm', 's', '{}', '2026-01-31T09:00:00Z', 1 FROM generate_series(1, 20000) AS n`);
    await pool.query(`ANALYZE ${table}`);
    const plan = await pool.query(
      `EXPLAIN SELECT id FROM ${table} WHERE due_at <= '2020-01-01' ORDER BY due_at LIMIT 5`,
    );
    expect(JSON.stringify(plan.rows)).toContain('Index');
  });
});
