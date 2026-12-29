@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  msg "%username%" "Node.js is required. Please install Node.js LTS, then run this launcher again."
  exit /b 1
)

set "SHALIMAR_PDF_ROOT=C:\ShalimarGuestPDFs"

for /f "tokens=2" %%A in ('tasklist /FI "WINDOWTITLE eq Shalimar PDF Server*" /FO CSV /NH 2^>nul') do (
  taskkill /PID %%~A /T /F >nul 2>nul
)

start "Shalimar PDF Server" /min node server.js

exit /b 0
