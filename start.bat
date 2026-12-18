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

if not exist "dist\index.html" (
  echo [tier-studio] Building app...
  call npm run build
  if errorlevel 1 (
    echo [tier-studio] Build failed.
    pause
    exit /b 1
  )
)

echo [tier-studio] Starting on http://127.0.0.1:4173 ...
echo Close the browser tab (or this window) to stop the server.
call npm run start:open
if errorlevel 1 (
  echo [tier-studio] Server exited with an error.
  pause
)
