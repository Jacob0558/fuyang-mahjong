@echo off
cd /d "%~dp0"
set HOST=127.0.0.1
set PORT=8787
echo Fuyang Mahjong - http://127.0.0.1:8787
echo Keep this window open during play. Press Ctrl+C to stop.
node build.js || exit /b 1
node server/index.js
if errorlevel 1 pause
