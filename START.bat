@echo off
rem =====================================================================
rem  CS2 Turnaj - spustenie programu
rem  Tento subor iba najde Node.js a spusti server.js. Nic neinstaluje,
rem  nic nestahuje a nic nemeni vo Windows. Mozes si ho otvorit v Notepade.
rem =====================================================================
title CS2 Turnaj - NEZATVARAJ toto okno
cd /d "%~dp0"

rem --- 1) Najdeme Node.js (najprv v PATH, potom na beznych miestach) ---
set "NODE=node"
where node >nul 2>nul && goto :mame_node
set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE%" goto :mame_node
set "NODE=%ProgramFiles(x86)%\nodejs\node.exe"
if exist "%NODE%" goto :mame_node
set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if exist "%NODE%" goto :mame_node
if defined NVM_SYMLINK set "NODE=%NVM_SYMLINK%\node.exe"
if defined NVM_SYMLINK if exist "%NODE%" goto :mame_node
goto :chyba_node

:mame_node
echo.
echo  Spustam CS2 Turnaj... / Starting CS2 Turnaj...
echo  Prehliadac sa otvori sam. Toto okno nechaj otvorene.
echo.
"%NODE%" server.js --open
echo.
echo  Program sa zastavil. Ak vyssie vidis chybu, posli ju Simonovi.
pause
exit /b

:chyba_node
echo.
echo  ============================================================
echo   Nenasiel som Node.js.
echo   1. Na stranke nodejs.org stiahni verziu LTS a nainstaluj ju
echo   2. Restartuj pocitac (aby ho Windows nasiel)
echo   3. Znova dvakrat klikni na START.bat
echo.
echo   Node.js not found - install the LTS version from nodejs.org,
echo   restart the PC and run START.bat again.
echo  ============================================================
echo.
pause
