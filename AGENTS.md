# gimble-storage-postgres

A package of gimble, published to npm as `@gimble/storage-postgres`. It is the storage of `createCore` for PostgreSQL. The core is
https://github.com/BlueRival/gimble, and the rules in its AGENTS.md hold here too.

## Rules

- The package implements `Storage`: it sees encrypted text, and never what it means.
- What is encrypted, who may do what and when something ends is the work of the core:
  https://github.com/BlueRival/gimble/blob/main/.agents/architecture.md, section 9.1.
- What a storage does is one statement. No transaction stays open between two calls.
- Never guess a specific of PostgreSQL or `pg`: read its documentation first. The source names the pages it was written from.
- No secrets or data of real people in code or tests.
- The major and minor version are those of the core that the package works with.

## Pull requests

- An AI agent directed by an owner or a release manager approves its own finished work and internal work with the label
  `release`, without asking anyone. It never approves, labels or merges a pull request from the public: that waits for an
  owner.
- Nobody bypasses a test. Only an owner approves skipping one, case by case.

## Checks

`npm run lint`, `npm test`, `npm run check:package`, `npm run metrics`.

## Read when

| Read                     | When                         |
| ------------------------ | ---------------------------- |
| `.agents/change-code.md` | Changing code                |
| `.agents/fix-bug.md`     | Fixing a bug                 |
| `.agents/release.md`     | Making or checking a release |
