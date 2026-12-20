#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "  Medical Center ERP — Local Internal LAN Server Setup"
echo "========================================================"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

mkdir -p backups logs

# 1. Auto-create .env with strong random secrets if not present
if [ ! -f ".env" ]; then
  echo "[1/4] Creating .env with auto-generated local secrets..."
  GEN_DB_PASS="$(openssl rand -hex 16 2>/dev/null || node -e 'console.log(require("crypto").randomBytes(16).toString("hex"))')"
  GEN_AUTH_SECRET="$(openssl rand -hex 32 2>/dev/null || node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"

  cat > .env <<EOF
NODE_ENV=production
PORT=3000
HOSTNAME=0.0.0.0
APP_PORT=3000

LOCAL_AUTH_SECRET=${GEN_AUTH_SECRET}
COOKIE_SECURE=false
NEXT_PUBLIC_LOCAL_ONLY=true

SQL_HOST=postgres
SQL_PORT=5432
SQL_USER=erp_user
SQL_PASSWORD=${GEN_DB_PASS}
SQL_DB_NAME=medical_erp
SQL_SSL=false
SQL_POOL_MAX=10

SQL_ADMIN_USER=erp_user
SQL_ADMIN_PASSWORD=${GEN_DB_PASS}

GEMINI_API_KEY=
EOF
  chmod 600 .env
  echo "  -> Created .env (permissions 600)."
fi

# 2. Launch via Docker Compose if available, otherwise direct Node.js + local PostgreSQL
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "[2/4] Starting local PostgreSQL & ERP containers (Docker Compose)..."
  docker compose -f docker-compose.local.yml up -d --build

  echo "[3/4] Waiting for local PostgreSQL to become healthy..."
  sleep 6

  if command -v npm >/dev/null 2>&1; then
    echo "[4/4] Syncing database schema (Drizzle -> Local PostgreSQL)..."
    SQL_HOST=127.0.0.1 npm run db:push || echo "Note: Run 'SQL_HOST=127.0.0.1 npm run db:push' manually if dependencies aren't installed on host."
  fi
else
  echo "[2/4] Docker غير مثبت — جاري التشغيل المباشر عبر Node.js..."
  npm install --no-audit --no-fund
  echo "[3/4] Syncing database schema..."
  npm run db:push
  echo "[4/4] Building & starting application..."
  npm run build
  if command -v pm2 >/dev/null 2>&1; then
    pm2 startOrReload ecosystem.config.cjs --update-env
    pm2 save
  else
    echo "Run: npm run start"
  fi
fi

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost')"
echo ""
echo "========================================================"
echo "  السيرفر المحلي جاهز للعمل!"
echo "  على نفس الجهاز:      http://localhost:3000"
echo "  من باقي أجهزة الشبكة: http://${LAN_IP}:3000"
echo "  فحص الجاهزية:        http://localhost:3000/api/health"
echo ""
echo "  تأكد من فتح المنفذ 3000 على الشبكة الداخلية فقط:"
echo "    sudo ufw allow from 192.168.0.0/16 to any port 3000 proto tcp"
echo "========================================================"
