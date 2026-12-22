#!/usr/bin/env bash
# Builds a throwaway database from every SQL file in order, then attacks it as an anonymous visitor.
# Needs a local Postgres 16 superuser (PGHOST, PGPORT, PGUSER, PGPASSWORD). Never point it at a real project.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=tamha_test
export PGOPTIONS="--client-min-messages=warning"
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -q -v ON_ERROR_STOP=1 -d "$DB" "$@" > /dev/null; }
run -f tests/db/supabase-stub.sql
psql -q -d postgres -c "alter database $DB set search_path = public, extensions"
for f in schema UPDATE_ALL $(ls supabase | grep -E '^0(1[0-9]|2[0-9])_' | sed 's/\.sql$//'); do
  # pg_net and pg_cron only exist on Supabase; the stub provides the functions we call
  sed -E 's/^create extension if not exists pg_(net|cron);//' "supabase/$f.sql" | run -f - || { echo "FAILED: $f.sql"; exit 1; }
done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/db/attacks.sql 2>&1 | sed -nE 's/^.*NOTICE:  (ok - .*)$/\1/p; /ERROR/p'
psql -q -d postgres -c "drop database $DB"
echo "all database attack tests passed"
