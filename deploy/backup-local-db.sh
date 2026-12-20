#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

mkdir -p backups
STAMP="$(date +%Y-%m-%d_%H-%M)"
DB_USER="${SQL_USER:-erp_user}"
DB_NAME="${SQL_DB_NAME:-medical_erp}"
OUT_FILE="backups/medical_erp_${STAMP}.sql.gz"

if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^medical_erp_local_db$'; then
  docker exec medical_erp_local_db pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$OUT_FILE"
else
  PGPASSWORD="${SQL_PASSWORD:-}" pg_dump -h "${SQL_HOST:-127.0.0.1}" -p "${SQL_PORT:-5432}" -U "$DB_USER" "$DB_NAME" | gzip > "$OUT_FILE"
fi

# Keep last 30 days of backups
find backups -name 'medical_erp_*.sql.gz' -type f -mtime +30 -delete

echo "Backup saved: $OUT_FILE"
