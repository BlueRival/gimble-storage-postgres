const { postgresStorage } = require('@gimble/storage-postgres');
const { Pool } = require('pg');

const storage = postgresStorage({ pool: new Pool() });
if (typeof storage.change !== 'function') throw new Error('The storage has no change function.');
console.log('Loaded with require.');
