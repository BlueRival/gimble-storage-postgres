# @gimble/storage-postgres

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble-storage-postgres/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble-storage-postgres/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble-storage-postgres/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble-storage-postgres)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble-storage-postgres&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble-storage-postgres)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/gimble-storage-postgres/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble-storage-postgres)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/storage-postgres)](https://badge.socket.dev/npm/package/@gimble/storage-postgres)

**Keeps the CRM connections of [gimble](https://github.com/BlueRival/gimble) in a PostgreSQL database.**

[Documentation](https://bluerival.com/oss/gimble/storage-postgres) &middot; [Change log](https://github.com/BlueRival/gimble-storage-postgres/blob/main/CHANGELOG.md)

A customer connects a CRM once and expects it to stay connected: after a deploy, on every server, months later. gimble
puts one interface in front of many CRM systems and renews those sign-ins. This package keeps them in the
[PostgreSQL](https://www.postgresql.org) database you already run. gimble encrypts them first, so the table holds no
readable token.

## Setup

```sh
npm install @gimble/core @gimble/storage-postgres
```

```js
import { createCore } from '@gimble/core';
import { PostgresStorage } from '@gimble/storage-postgres';

const core = createCore({
  encryptionKey,
  transport,
  connectors,
  storage: new PostgresStorage({ url: 'postgres://user:password@db.example.com:5432/app' }),
});
await core.start();
```

[The README of gimble](https://github.com/BlueRival/gimble/blob/main/README.md#createcore) says what the other settings
are.

| Option        | What it is                                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `url`         | The address of the database. Options of the connection, such as TLS, go into it: [the documentation of `pg`](https://node-postgres.com/features/connecting#connection-uri) has them. |
| `tablePrefix` | What the names of the tables start with. It is `gimble_` unless you give another.                                                                                                    |

- `core.start()` connects and makes the table `gimble_credentials` when it is not there. Any number of processes can do
  so at the same time. The database user needs the right to create a table only for that first time.
- `core.stop()` closes the connections. A storage opens 10 at most.
- Every process that uses the same database shares the work: a sign-in is renewed by one of them at a time. No
  transaction is open while a CRM answers.
- It is tested on PostgreSQL 17.

Home page: https://bluerival.com/oss/gimble/storage-postgres

## License

Apache License 2.0. If you need a different license, write to oss@bluerival.com and we will discuss the details.

See [LICENSE](https://github.com/BlueRival/gimble-storage-postgres/blob/main/LICENSE) and [NOTICE](https://github.com/BlueRival/gimble-storage-postgres/blob/main/NOTICE). Versions up to 0.0.8 keep the MIT license
they were released under.
