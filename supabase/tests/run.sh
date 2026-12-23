#!/usr/bin/env bash
# Usage: DATABASE_URL=postgres://.../empty_scratch_db ./supabase/tests/run.sh   (NOT your Supabase database)
set -euo pipefail
cd "$(dirname "$0")/.."
for f in tests/00_supabase_stub.sql migrations/*.sql tests/10_security_test.sql; do
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
