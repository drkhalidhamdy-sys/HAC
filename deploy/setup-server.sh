#!/usr/bin/env bash
set -euo pipefail

echo "=================================================="
echo "  Medical Center ERP — Server Deploy Script"
echo "=================================================="

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ]; then
  echo "ERROR: ملف .env غير موجود. انسخ .env.example إلى .env واملأ بيانات قاعدة البيانات أولاً:"
  echo "  cp .env.example .env && nano .env"
  exit 1
fi

mkdir -p logs

echo "[1/4] Installing dependencies..."
npm install --no-audit --no-fund

echo "[2/4] Pushing database schema (Drizzle -> PostgreSQL)..."
npm run db:push

echo "[3/4] Building Next.js production bundle..."
npm run build

echo "[4/4] Starting/reloading application..."
if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe medical-center-erp >/dev/null 2>&1; then
    pm2 reload ecosystem.config.cjs --update-env
  else
    pm2 start ecosystem.config.cjs
  fi
  pm2 save
  echo "Done! Running under PM2. Check status: pm2 status"
else
  echo "PM2 غير مثبت. يمكنك تثبيته عبر: npm install -g pm2"
  echo "أو تشغيل الخادم مباشرة عبر: npm run start"
fi

echo "Health check URL: http://127.0.0.1:3000/api/health"
