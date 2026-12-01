# 🎉 Yplay – fun módy a lobby pre CS2 server

Plugin pre **CounterStrikeSharp**, ktorý beží na tom istom dedikovanom serveri ako turnaj.
Inštaluje sa **sám** cez `server/SERVER.bat` (Metamod, CounterStrikeSharp, Yplay, oprava `gameinfo.gi`).

- **Panel:** `http://localhost:8095` (heslo = admin heslo zo `SERVER.bat`)
  - jednoduchý režim: ťukneš komu → ťukneš dlaždicu (wallhack, aimbot, mesiac, obor, gaslight…), všetko tajne, posuvník = sila
  - pokročilý režim: 50+ nastavení, trvanie (kolo / hra / natrvalo), chaos, auto-vyrovnávanie, zbraňové módy
- **Lobby ako na Xplay:** `http://IP:8095/join` – tímy, ready, skóre, tlačidlo HRAŤ
- **V hre:** `!ready`, `!t`, `!ct`, `!spec`, `!funtest` (boty), `!fundebug`

Yplay **neprepisuje turnajové pravidlá** z `turnaj.cfg`: mení iba to, čo zapneš, a po vypnutí vráti pôvodnú hodnotu.

## Kompilácia
Potrebuješ .NET 10 SDK:
```
dotnet build -c Release          # -> bin/Release/net10.0/Yplay.dll  (skopíruj do server/yplay/)
dotnet run --project tests       # testy pravidiel a matematiky mierenia
```

| Súbor | Čo robí |
|---|---|
| `src/Catalog.cs` | zoznam všetkých nastavení (pridáš riadok → objaví sa v paneli) |
| `src/Rules.cs` | pravidlá „komu čo“, chaos, auto-vyrovnávanie, trvanie, ukladanie |
| `src/AimMath.cs` | uhly pohľadu, aimbot / aim repel matematika |
| `src/Glow.cs` | obrysy cez steny a kto ich smie vidieť |
| `src/FunServerPlugin.cs` | udalosti hry, tick, lobby, API pre panel |
| `src/WebPanel.cs` | malý ručne písaný HTTP server |
| `web/index.html` / `web/join.html` | admin panel / lobby pre kamarátov |
