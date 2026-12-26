#!/bin/sh
# Starts the PostgreSQL that GitHub's runner image has, makes a database and runs the live tests on it. A row lock can
# only be tested on a real database.
set -eu
sudo systemctl start postgresql.service
sudo -u postgres psql -c "CREATE ROLE gimble LOGIN PASSWORD 'gimble'"
sudo -u postgres createdb -O gimble gimble
GIMBLE_POSTGRES_URL=postgres://gimble:gimble@127.0.0.1:5432/gimble npm run test:live
