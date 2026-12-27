@echo off
chcp 65001 >nul
cd /d "%~dp0outputs\edge-gym-booker" || goto :end
node statistics.mjs
:end
pause
