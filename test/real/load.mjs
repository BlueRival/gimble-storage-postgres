import { postgresStorage } from '@gimble/storage-postgres';
import { Pool } from 'pg';

const storage = postgresStorage({ pool: new Pool() });
if (typeof storage.change !== 'function') throw new Error('The storage has no change function.');
console.log('Loaded with import.');
