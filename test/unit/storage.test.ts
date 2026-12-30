import { type Credential, UsageError } from '@gimble/core';
import * as fc from 'fast-check';
import type { PoolConfig } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PostgresStorage } from '../../src/index.js';

const { made, answers } = vi.hoisted(() => {
  interface MadePool {
    readonly config: PoolConfig;
    readonly sent: { readonly sql: string; readonly values: readonly (string | number | boolean | null)[] }[];
    readonly heard: string[];
    ended: number;
  }
  const answers: { rows: readonly object[]; error: Error | undefined } = { rows: [], error: undefined };
  return { made: new Array<MadePool>(), answers };
});

// A pool that notes what it is sent, and answers with `answers`.
vi.mock('pg', () => ({
  Pool: class {
    readonly own: (typeof made)[number];
    constructor(config: PoolConfig) {
      this.own = { config, sent: [], heard: [], ended: 0 };
      made.push(this.own);
    }
    async query(sql: string, values: readonly (string | number | boolean | null)[] = []) {
      this.own.sent.push({ sql, values });
      if (answers.error !== undefined) throw answers.error;
      return { rows: answers.rows, rowCount: answers.rows.length };
    }
    on(event: string) {
      this.own.heard.push(event);
    }
    async end() {
      this.own.ended += 1;
    }
  },
}));

afterEach(() => {
  made.length = 0;
  Object.assign(answers, { rows: [], error: undefined });
});

const url = 'postgres://user@db.example.com/app';
const row = { id: 'c-1', type: 'acme', secret: 's', options: { version: 'v1' }, version: 3 };
const hold = { now: '2026-01-31T09:00:00.000Z', holdUntil: '2026-01-31T09:01:00.000Z' };

async function started() {
  const storage = new PostgresStorage({ url });
  await storage.start();
  const [pool] = made;
  if (pool === undefined) throw new Error('The storage made no pool.');
  pool.sent.length = 0;
  return { storage, store: storage.credentials(), pool };
}

describe('the storage', () => {
  it('connects at start, hears a lost connection, and closes at stop', async () => {
    const storage = new PostgresStorage({ url });
    expect(made).toEqual([]);
    await storage.start();
    await storage.start();
    expect(made).toMatchObject([{ config: { connectionString: url }, heard: ['error'], ended: 0 }]);
    await storage.stop();
    await storage.stop();
    expect(made[0]?.ended).toBe(1);
    await storage.start();
    expect(made).toHaveLength(2);
  });

  it('closes what it opened when it cannot start, and can be started again', async () => {
    answers.error = new Error('The database is down.');
    const storage = new PostgresStorage({ url });
    await expect(storage.start()).rejects.toThrow('The database is down.');
    expect(made[0]?.ended).toBe(1);
    answers.error = undefined;
    await storage.start();
    expect(made[1]?.ended).toBe(0);
  });

  it('gives its credentials before start, and says so when they are used before it', async () => {
    const store = new PostgresStorage({ url }).credentials();
    await expect(store.get('c-1')).rejects.toThrow(UsageError);
  });

  it('gives a moment as text and never the hold', async () => {
    const { store } = await started();
    answers.rows = [{ ...row, dueAt: new Date(hold.now) }];
    const record: Credential = { ...row, dueAt: hold.now };
    expect(await store.get('c-1')).toEqual(record);
    expect(await store.claim('c-1', hold)).toEqual(record);
    expect(await store.claimDue({ ...hold, limit: 5 })).toEqual([record]);
    answers.rows = [{ ...row, dueAt: null }];
    expect(await store.get('c-1')).toEqual({ ...row, dueAt: null });
  });

  it('never puts a value into the text of a query', async () => {
    const { store, pool } = await started();
    const send = async (text: string) => {
      pool.sent.length = 0;
      const options = { version: text };
      await store.create({ id: text, type: text, secret: text, options, dueAt: text });
      await store.get(text);
      await store.update(text, 1, { secret: text, options, dueAt: text });
      await store.delete(text);
      await store.claim(text, { now: text, holdUntil: text });
      await store.claimDue({ now: text, holdUntil: text, limit: 1 });
      return pool.sent.map(({ sql }) => sql);
    };
    const expected = await send('plain');
    await fc.assert(
      fc.property(fc.string(), async (text) => {
        expect(await send(text)).toEqual(expected);
      }),
      { seed: 20261230, numRuns: 100 },
    );
  });

  it('changes only the parts that are given', async () => {
    const { store, pool } = await started();
    await store.update('c-1', 3, {});
    await store.update('c-1', 3, { dueAt: null });
    expect(pool.sent.map(({ values }) => values)).toEqual([
      ['c-1', 3, null, null, false, null],
      ['c-1', 3, null, null, true, null],
    ]);
  });

  it('puts the prefix before the names of its tables, and refuses one that could be SQL', async () => {
    await new PostgresStorage({ url, tablePrefix: 'crm_' }).start();
    expect(made[0]?.sent[0]?.sql).toContain('"crm_credentials"');
    for (const tablePrefix of ['a"; DROP TABLE b', 'A_', 'a.b_', '1_', 'a'.repeat(60)]) {
      expect(() => new PostgresStorage({ url, tablePrefix })).toThrow(UsageError);
    }
  });
});
