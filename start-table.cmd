@echo off
cd /d "%~dp0"
chcp 65001 >nul
node build.js || exit /b 1
node server/hongkong.js
if errorlevel 1 pause
