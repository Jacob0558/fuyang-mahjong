@echo off
cd /d "%~dp0"
node -e "require('node:fs').writeFileSync('server/.hk-stop','stop')"
