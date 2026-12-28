#!/bin/sh
# usage: DATABASE_URL=postgres://... sh tests/accounts-sql.sh   (an empty throw-away database)
psql "$DATABASE_URL" -qAt -v ON_ERROR_STOP=1 -f tests/accounts.sql | tee /tmp/accounts-sql.txt; ! grep -q '^FAIL' /tmp/accounts-sql.txt && [ "$(grep -c '^ok' /tmp/accounts-sql.txt)" = 20 ]
