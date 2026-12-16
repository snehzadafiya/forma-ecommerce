@echo off
setlocal
cd /d "%~dp0"
title Forma - Local store
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24, then run this launcher again.
  pause
  exit /b 1
)
if not exist "node_modules\mongodb-memory-server-core\package.json" (
  echo Installing project dependencies for the first run...
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node scripts\local.mjs --open
if errorlevel 1 pause
