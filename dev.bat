@echo off
setlocal
chcp 65001 > nul
cd /d "%~dp0app"

if not exist "node_modules" (
  echo [tier-studio] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [tier-studio] npm install failed.
    pause
    exit /b 1
  )
)

echo [tier-studio] Starting dev servers (API: 7132, Vite: 5173)...
echo Close this window to stop both servers.
call npm run dev
if errorlevel 1 (
  echo [tier-studio] Dev server exited with an error.
  pause
)
