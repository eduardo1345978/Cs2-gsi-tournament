# 🏆 CS2 GSI Tournament

A small, dependency-free tournament program and **broadcast overlay for Counter-Strike 2**, built on
[Game State Integration (GSI)](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration).
Made for friendly LAN/online cups: live scoreboard, automatic standings, brackets, map veto and a pro-style OBS overlay.

*Slovenská verzia: [README.sk.md](README.sk.md) · Návod pre neprogramátorov: [NAVOD.txt](NAVOD.txt)*

## Features

- **Pro-style OBS overlay** (1920×1080, transparent): scorebar with round timer and bomb timer, player cards (HP, weapon, grenades, armor, kit, money), spectated player card, kill feed with headshots, round-end and match-end panels, animations
- **Radar** with live player dots (add your own map images)
- **1v1 panel**, **clutch alert** (e.g. “1v3”) and whether it was won
- **Team stats** (opening kills, headshot %, pistol rounds, clutches) and an **economy graph**
- **Best of 1/3/5 series** with map veto (bans/picks) and series score next to the scorebar
- **Intro / break screens** with countdown, team logos and rosters
- **Player spotlight** with photo and tournament stats when the camera switches
- **Director tab** to switch scenes live (stats, bracket, standings, veto)
- **Teams** with name, tag, colour and logo; **single-elimination bracket**; **automatic standings**
- **Slovak and English** UI (separately for the web panel and the overlay)
- Built-in **test match simulator** – try everything without CS2

## Quick start

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. Windows: double-click **`START.bat`**. Other systems: `node server.js --open`.
3. The web panel opens at `http://localhost:3000` – follow the **Setup** tab (switch to English with the **EN** button).

Only **one PC** needs the GSI config: the one **spectating** the match (as spectator or via GOTV) – only spectators receive data about all players (`allplayers`). Players don't install anything.

### OBS
Add a **Browser source**: `http://localhost:3000/overlay.html`, width **1920**, height **1080** (or **3840 × 2160** for 4K – the overlay scales itself and stays sharp), above your Game Capture.

## How it works

```
CS2 (spectator) ──POST JSON──▶ server.js ──Server-Sent Events──▶ web panel + OBS overlay
                                   └──▶ data/turnaj.json (matches, teams, settings)
```

CS2 sends only **state**, never events. The server compares the previous and the new state: a kill counter went up → kill feed entry, a death counter went up → victim, score went up → round won, `phase: gameover` → the match is saved.

## Dedicated server

The `server` folder has Windows scripts to install a CS2 dedicated server with SteamCMD (`SERVER.bat`: installs and updates the server, asks for the token and passwords once, tries UPnP port forwarding and starts it with tournament rules and GOTV (`turnaj.cfg`). See `server/NAVOD_SERVER.txt`. You need a Game Server Login Token (app ID 730) in `server/token.txt`.

## Weapon icons and map images

The repo ships **no Valve assets**. The overlay draws its own weapon silhouettes. You can upload your own icons
(e.g. `weapon_ak47.png`, black icons are recoloured automatically) and radar images (`de_mirage.png`) in the **Look** tab.
They are stored in `public/ikony` and `public/mapy` and are ignored by git.

## Project structure

| File | What it does |
|---|---|
| `server.js` | HTTP server: receives GSI, tracks the match, standings, bracket, series, scenes |
| `public/index.html` | Web panel |
| `public/overlay.html` | OBS overlay |
| `public/i18n.js` | Slovak → English translations |
| `simulate.js` | Fake match for testing |
| `test-gsi.js` | Tests with realistic CS2 data: `node test-gsi.js` |
| `gamestate_integration_turnaj.cfg` | GSI config for CS2 |
| `START.bat` | One-click start on Windows |

## Disclaimer

Not affiliated with or endorsed by Valve. Counter-Strike is a trademark of Valve Corporation.
