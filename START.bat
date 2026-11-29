@echo off
chcp 65001 >nul
title CS2 Turnaj - NEZATVARAJ toto okno
cd /d "%~dp0"

rem ---------- 1) Node.js: ak chyba, skusime ho nainstalovat sami ----------
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Instalujem Node.js ^(potrebuje ho program^). Ak sa Windows opyta, klikni Ano.
  echo  Installing Node.js. If Windows asks, click Yes.
  echo.
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  rem po instalacii este nie je v PATH tohto okna - pridame ho rucne
  set "PATH=%PATH%;%ProgramFiles%\nodejs"
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  ============================================================
  echo   Node.js sa nepodarilo nainstalovat automaticky.
  echo   1. Otvori sa stranka nodejs.org
  echo   2. Stiahni verziu "LTS" a nainstaluj ju ^(stale len Dalej^)
  echo   3. Potom znova dvakrat klikni na START.bat
  echo   Node.js is missing - install the LTS version from nodejs.org
  echo  ============================================================
  echo.
  start https://nodejs.org/
  pause
  exit /b
)

rem ---------- 2) Ikona na ploche (iba prvy raz) ----------
if not exist "%USERPROFILE%\Desktop\CS2 Turnaj.lnk" (
  powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\CS2 Turnaj.lnk'); $s.TargetPath='%~dp0START.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%SystemRoot%\System32\shell32.dll,137'; $s.Save()" >nul 2>nul
  echo  Na plochu som pridal ikonu "CS2 Turnaj" - nabuduce staci kliknut na nu.
)

rem ---------- 3) Spustenie ----------
node server.js --open
pause
