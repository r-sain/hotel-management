@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  msg "%username%" "Node.js is required. Please install Node.js LTS, then run this launcher again."
  exit /b 1
)

set "SHALIMAR_PDF_ROOT=C:\ShalimarGuestPDFs"
start "Shalimar PDF Server" /min node server.js

exit /b 0
