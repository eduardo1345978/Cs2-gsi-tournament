@echo off
chcp 65001 >nul
title CS2 Turnaj - NEZATVARAJ toto okno
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  ============================================================
  echo   Chyba program Node.js - bez neho to nepojde.
  echo   Node.js is missing - install the LTS version from nodejs.org
  echo.
  echo   1. Teraz sa otvori stranka nodejs.org
  echo   2. Stiahni verziu "LTS" a nainstaluj ju (stale len Dalej)
  echo   3. Potom znova dvakrat klikni na START.bat
  echo  ============================================================
  echo.
  start https://nodejs.org/
  pause
  exit /b
)

node server.js --open
pause
