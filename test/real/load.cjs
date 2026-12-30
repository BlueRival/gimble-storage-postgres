const { PostgresStorage } = require('@gimble/storage-postgres');

const storage = new PostgresStorage({ url: 'postgres://nobody@db.invalid/none' });
if (typeof storage.credentials().claim !== 'function') throw new Error('The storage has no claim function.');
console.log('Loaded with require.');
