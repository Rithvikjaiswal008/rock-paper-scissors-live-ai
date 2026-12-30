@echo off
cd /d "%~dp0"
echo Starting RPS Vision Arena server...
start "" http://localhost:3000
node server.js
pause
