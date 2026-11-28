@echo off
chcp 65001 >nul
title CS2 TURNAJ SERVER - NEZATVARAJ
cd /d "%~dp0"

if not exist cs2\game\bin\win64\cs2.exe (
  echo Server nie je nainstalovany. Spusti najprv 1_NAINSTALOVAT_SERVER.bat
  pause & exit /b
)
if not exist token.txt (
  echo Chyba token.txt - vytvor token na https://steamcommunity.com/dev/managegameservers
  echo (App ID 730^) a vloz ho do suboru token.txt v tomto priecinku.
  start https://steamcommunity.com/dev/managegameservers
  pause & exit /b
)
set /p TOKEN=<token.txt
set MAP=de_mirage
set /p MAP=Na akej mape? (Enter = de_mirage): 

copy /Y turnaj.cfg "cs2\game\csgo\cfg\turnaj.cfg" >nul
echo.
echo  Server startuje na mape %MAP%. Kamarati sa pripoja v CS2 konzolou:
echo    connect TVOJA_IP:27015      (heslo: password HESLO)
echo  Kameraman cez GOTV:  connect TVOJA_IP:27020
echo.
cs2\game\bin\win64\cs2.exe -dedicated -console -usercon -port 27015 +game_type 0 +game_mode 1 +sv_setsteamaccount %TOKEN% +tv_enable 1 +map %MAP% +exec turnaj.cfg
pause
