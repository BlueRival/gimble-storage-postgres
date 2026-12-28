import { EventEmitter } from 'node:events';
import { type Entry, UsageError } from '@gimble/server';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { quoted } from '../../src/layout.js';
import { storageOn } from '../../src/storage.js';

const settings = { seed: 20261226, numRuns: 200 };
const plain: Entry = { collection: 'connection', id: 'i', group: 'g', value: 'v', dueAt: '2026-01-31T09:00:00.000Z' };

/** The SQL that every function of the storage sends for an entry. */
async function sqlFor(entry: Entry): Promise<readonly string[]> {
  const sent: string[] = [];
  const query = async (sql: string) => {
    sent.push(sql);
    return Promise.resolve({ rows: [entry] });
  };
  const client = Object.assign(new EventEmitter(), { query, release: () => undefined });
  const storage = storageOn(
    { query, connect: async () => Promise.resolve(client), end: async () => Promise.resolve() },
    '"t"',
  );
  await storage.insert(entry);
  await storage.read(entry);
  await storage.change(entry, async () => Promise.resolve(entry));
  await storage.change(entry, async () => Promise.resolve(undefined));
  await storage.list({ collection: entry.collection, group: entry.group, after: entry.id, limit: 1 });
  await storage.claim({ collection: entry.collection, before: entry.dueAt, until: entry.dueAt, limit: 1 });
  return sent;
}

describe('the storage', () => {
  it('sends the same SQL whatever an entry holds, so no value is ever part of it', async () => {
    const expected = await sqlFor(plain);
    const texts = fc.record({ id: fc.string(), group: fc.string(), value: fc.string(), dueAt: fc.string() });
    await fc.assert(
      fc.property(texts, async (entry) => {
        expect(await sqlFor({ ...plain, ...entry })).toEqual(expected);
      }),
      settings,
    );
  });

  it('refuses a table name or quotes it, whatever the name is', async () => {
    const part = fc.string({
      unit: fc.constantFrom('a', 'z', '_', '0', '.', '"', ';', ' ', 'A', '-', '\n'),
      maxLength: 6,
    });
    const quotedName = /^"[a-z_][a-z0-9_]*"(\."[a-z_][a-z0-9_]*")?$/;
    const made = (table: string) => {
      try {
        return quoted(table);
      } catch (error) {
        expect(error).toBeInstanceOf(UsageError);
        return undefined;
      }
    };
    await fc.assert(
      fc.property(fc.oneof(part, fc.string()), (table) => {
        const name = made(table);
        if (name !== undefined) expect(name).toMatch(quotedName);
      }),
      settings,
    );
  });
});
