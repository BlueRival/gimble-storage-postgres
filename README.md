# @gimble/storage-postgres

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble-storage-postgres/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble-storage-postgres/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble-storage-postgres/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble-storage-postgres)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble-storage-postgres&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble-storage-postgres)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/gimble-storage-postgres/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble-storage-postgres)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/storage-postgres)](https://badge.socket.dev/npm/package/@gimble/storage-postgres)

**Keeps the CRM connections of [gimble](https://github.com/BlueRival/gimble) in a PostgreSQL database.**

[Documentation](https://bluerival.com/oss/gimble/storage-postgres) &middot; [Change log](https://github.com/BlueRival/gimble-storage-postgres/blob/main/CHANGELOG.md)

Keeps the CRM connections of Gimble in a [PostgreSQL](https://www.postgresql.org) database. Gimble puts one interface in
front of many CRM systems. Its `createServer` links CRM accounts and encrypts what it stores; this package puts that text
in one table.

## Status

An early preview, at version 0.0.x: its interface will change. It is tested on PostgreSQL 17.

## Setup

```sh
npm install @gimble/server @gimble/storage-postgres
```

```ts
import { createServer } from '@gimble/server';
import { connect } from '@gimble/storage-postgres';

const storage = connect({ url: 'postgres://user:password@db.example.com:5432/app' });
await storage.prepare();

const server = createServer({ ...settings, storage });
```

[`createServer`](https://github.com/BlueRival/gimble/blob/main/README.md#createserver) says what the other settings are.

- `prepare()` makes the table, or brings an older one up to date. Every process can call it when it starts, at the same
  time as others. The database user needs the right to create a table for that; a table that is right is only looked at.
- The table is `crm_entries`. For another name, pass `table`, such as `crm.entries`.
- Renewing a sign-in locks one row until the CRM answers, so two servers never use the same refresh token. Each
  lock holds one connection to the database, and a storage opens 10 at most.
- Options of the connection, such as TLS, go into the address:
  [the documentation of `pg`](https://node-postgres.com/features/connecting#connection-uri) lists them.
- `await storage.close()` ends the connections. Call `server.close()` first.

Home page: https://bluerival.com/oss/gimble/storage-postgres
