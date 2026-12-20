@echo off
title Koma — Self-Photobooth Local Hub
cd /d "%~dp0"

echo.
echo   =============================================
echo     KOMA — Minimalist Self-Photobooth Hub
echo   =============================================
echo.

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call pnpm install
)

if not exist "apps\web\dist\index.html" (
  echo [2/3] Building Koma web and server...
  call pnpm build
) else if not exist "apps\server\dist\index.js" (
  echo [2/3] Building Koma web and server...
  call pnpm build
)

echo [3/3] Starting Koma Local Hub on port 3000...
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000/operator"
call pnpm start
pause
