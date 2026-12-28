const { connect } = require('@gimble/storage-postgres');

const storage = connect({ url: 'postgres://nobody@db.invalid/none' });
if (typeof storage.claim !== 'function') throw new Error('The storage has no claim function.');
console.log('Loaded with require.');
