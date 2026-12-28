import { EventEmitter } from 'node:events';
import { type Entry, type EntryContent, UsageError } from '@gimble/server';
import { describe, expect, it, vi } from 'vitest';
import { connect } from '../../src/index.js';
import { storageOn } from '../../src/storage.js';

const key = { collection: 'connection', id: 'c-1' } as const;
const row: Entry = { ...key, group: 'customer-1', value: 'v', dueAt: '2026-01-31T09:00:00.000Z' };

const name = '"crm_entries"';

/** A pool with one connection. It answers a SELECT with `rows`, and fails the statement that starts with `broken`. */
function poolOf(rows: readonly Entry[], broken?: string) {
  const sent: string[] = [];
  const query = vi.fn(async (sql: string) => {
    const [verb = ''] = sql.split(' ');
    sent.push(verb);
    if (verb === broken) throw new Error(`${verb} failed.`);
    return { rows: ['SELECT', 'INSERT', 'WITH'].includes(verb) ? rows : [] };
  });
  const release = vi.fn();
  const client = Object.assign(new EventEmitter(), { query, release });
  const pool = { query, connect: async () => client, end: vi.fn(async () => undefined) };
  return { pool, client, query, release, sent };
}

describe('the storage', () => {
  it('changes an entry in one transaction and gives the connection back', async () => {
    const { pool, sent, release, client } = poolOf([row]);
    const next: EntryContent = { value: 'w', dueAt: row.dueAt };
    expect(await storageOn(pool, name).change(key, async () => next)).toBe(true);
    expect(sent).toEqual(['BEGIN', 'SELECT', 'UPDATE', 'COMMIT']);
    expect(release).toHaveBeenCalledExactlyOnceWith(false);
    expect(client.listenerCount('error')).toBe(0);
  });

  it.each(['BEGIN', 'SELECT', 'DELETE', 'COMMIT'])('rejects and drops the connection when %s fails', async (verb) => {
    const { pool, release } = poolOf([row], verb);
    await expect(storageOn(pool, name).change(key, async () => undefined)).rejects.toThrow(`${verb} failed.`);
    expect(release).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('survives a connection that is lost while the work runs', async () => {
    const { pool, client } = poolOf([row], 'DELETE');
    const work = async () => {
      client.emit('error', new Error('The server closed the connection.'));
      return undefined;
    };
    await expect(storageOn(pool, name).change(key, work)).rejects.toThrow('DELETE failed.');
  });

  it('gives what the database has', async () => {
    const storage = storageOn(poolOf([row]).pool, name);
    const { collection, group } = row;
    expect(await storage.read(key)).toEqual(row);
    expect(await storage.insert(row)).toBe(true);
    expect(await storage.list({ collection, group, limit: 1 })).toEqual([row]);
    expect(await storage.list({ collection, group: undefined, limit: 1 })).toEqual([row]);
    expect(await storage.claim({ collection, before: '2027', until: '2028', limit: 1 })).toEqual([row]);
    const empty = storageOn(poolOf([]).pool, name);
    expect(await empty.change(key, async () => undefined)).toBe(false);
  });

  it('makes a missing table, renames the column of version 0.0.4, and leaves a good table alone', async () => {
    const prepared = async (names: readonly string[]) => {
      const { pool, sent } = poolOf(names.map((column) => ({ ...row, name: column })));
      await storageOn(pool, name).prepare();
      return sent.slice(3, -1);
    };
    expect(await prepared([])).toEqual(['CREATE', 'CREATE', 'CREATE']);
    expect(await prepared(['collection', 'id', 'owner'])).toEqual(['ALTER']);
    expect(await prepared(['collection', 'id', 'group_id'])).toEqual([]);
  });

  it('ends the pool on close', async () => {
    const { pool } = poolOf([]);
    await storageOn(pool, name).close();
    expect(pool.end).toHaveBeenCalledOnce();
  });
});

describe('connect', () => {
  it('sends nothing, and refuses a table name that could be SQL', async () => {
    const url = 'postgres://nobody@db.invalid/none';
    await connect({ url, table: 'crm.links' }).close();
    for (const table of ['a"; DROP TABLE b', 'A', 'a.b.c', '']) {
      expect(() => connect({ url, table })).toThrow(UsageError);
    }
  });
});
