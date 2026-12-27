#!/bin/sh
set -e

if [ "${AUTO_DB_PUSH:-true}" != "false" ] && { [ -n "${DATABASE_URL:-}" ] || [ -n "${SQL_HOST:-}" ]; }; then
  echo "[entrypoint] Syncing PostgreSQL schema via Drizzle..."
  ./node_modules/.bin/drizzle-kit push --force --config=src/db/drizzle.config.ts || {
    echo "[entrypoint] Warning: drizzle-kit push returned non-zero exit status; continuing startup..."
  }
fi

if [ -n "${BOOTSTRAP_ADMIN_USERNAME:-}" ] && [ -n "${BOOTSTRAP_ADMIN_PASSWORD:-}" ]; then
  echo "[entrypoint] Ensuring bootstrap SUPER_ADMIN user exists..."
  node deploy/create-local-admin.mjs \
    --username "$BOOTSTRAP_ADMIN_USERNAME" \
    --password "$BOOTSTRAP_ADMIN_PASSWORD" \
    --name "${BOOTSTRAP_ADMIN_NAME:-مدير النظام العام}" \
    --email "${BOOTSTRAP_ADMIN_EMAIL:-}" || true
fi

exec node server.js
