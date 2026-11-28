@echo off
chcp 65001 >nul
title CS2 server - instalacia
cd /d "%~dp0"
echo.
echo  Stiahnem SteamCMD (oficialny nastroj od Valve) a CS2 server.
echo  Potrebujes asi 60 GB miesta. Trva to 10-30 minut.
echo.
pause

if not exist steamcmd\steamcmd.exe (
  echo Stahujem SteamCMD...
  powershell -NoProfile -Command "Invoke-WebRequest https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip -OutFile steamcmd.zip; Expand-Archive steamcmd.zip -DestinationPath steamcmd -Force; Remove-Item steamcmd.zip"
)

echo Stahujem / aktualizujem CS2 server...
steamcmd\steamcmd.exe +force_install_dir "%~dp0cs2" +login anonymous +app_update 730 validate +quit

echo Kopirujem turnajove nastavenia...
copy /Y turnaj.cfg "cs2\game\csgo\cfg\turnaj.cfg" >nul

echo.
echo  HOTOVO. Teraz:
echo   1. Vytvor token na https://steamcommunity.com/dev/managegameservers
echo      (App ID: 730) a vloz ho do suboru token.txt v tomto priecinku.
echo   2. Spusti 2_SPUSTIT_SERVER.bat
echo.
pause
