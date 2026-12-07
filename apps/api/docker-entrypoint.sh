#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Menjalankan prisma migrate deploy..."
  npx prisma migrate deploy
fi

exec "$@"
