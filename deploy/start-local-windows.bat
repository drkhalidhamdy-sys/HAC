@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo ========================================================
echo   Medical Center ERP — Local Windows LAN Server Setup
echo ========================================================

cd /d "%~dp0.."
if not exist "backups" mkdir backups
if not exist "logs" mkdir logs

if not exist ".env" (
  echo [1/4] Creating .env from .env.example...
  copy /Y ".env.example" ".env" >nul
  echo.
  echo يرجى فتح ملف .env ووضع كلمة مرور قوية في SQL_PASSWORD و SQL_ADMIN_PASSWORD
  echo ووضع مفتاح عشوائي في LOCAL_AUTH_SECRET ثم إعادة تشغيل هذا الملف.
  echo.
  notepad ".env"
  pause
  exit /b 1
)

where docker >nul 2>nul
if %errorlevel%==0 (
  echo [2/4] Starting Docker Compose Local Stack...
  docker compose -f docker-compose.local.yml up -d --build
  echo [3/4] Waiting for PostgreSQL...
  timeout /t 6 /nobreak >nul
  where npm >nul 2>nul
  if !errorlevel!==0 (
    echo [4/4] Pushing database schema...
    set SQL_HOST=127.0.0.1
    call npm run db:push
  )
) else (
  echo [2/4] Docker غير مثبت — التشغيل المباشر عبر Node.js...
  call npm install --no-audit --no-fund
  echo [3/4] Pushing database schema...
  call npm run db:push
  echo [4/4] Building & starting Next.js server on port 3000...
  call npm run build
  start "Medical Center ERP Server" cmd /k "npm run start"
)

echo.
echo ========================================================
echo   العناوين المتاحة لفتح البرنامج على الشبكة الداخلية:
echo   على نفس الجهاز: http://localhost:3000
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
  for /f "tokens=* delims= " %%b in ("%%a") do (
    echo   من أجهزة الشبكة: http://%%b:3000
  )
)
echo   تأكد من السماح للمنفذ 3000 في Windows Defender Firewall
echo ========================================================
pause
