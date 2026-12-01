# 🏆 CS2 Kamarátsky turnaj

*English version: [README.md](README.md)*

> **Nie si programátor?** Otvor `NAVOD.txt` a dvakrát klikni na `START.bat`. Tento README je pre tých, čo chcú vedieť, ako to funguje vo vnútri.

Program na kamarátske CS2 turnaje cez **Game State Integration (GSI)**:

- **živé skóre** a hráči na webe,
- **automatická tabuľka**: každý dohraný zápas sa sám zapíše (výhry, killy, K/D, MVP, body),
- **pavúk turnaja** (vyraďovací systém),
- **vysielací overlay pre OBS** v štýle profi turnajov.

Nepotrebuješ žiadne npm balíčky. Stačí **Node.js 18 alebo novší** (https://nodejs.org).

---

## 1. Ako to celé funguje

```
 CS2 (divák/kameraman)  ──POST JSON každých 0,1 s──▶  server.js  ──SSE──▶  web + overlay v OBS
                                                         │
                                                         └──▶ data/turnaj.json (uložené zápasy)
```

1. **CS2 posiela dáta.** Keď je v priečinku `cfg` súbor `gamestate_integration_*.cfg`, hra sama posiela stav hry (skóre, hráčov, HP, zbrane…) ako JSON na adresu, ktorá je v ňom napísaná.
2. **`server.js` ich prijíma** na adrese `/gsi`. Porovnáva nové dáta s predošlými:
   - skóre CT sa zvýšilo → CT vyhrali kolo,
   - hráčovi pribudol kill → zápis do kill feedu,
   - `phase` je `gameover` → zápas sa uloží do tabuľky.
3. **Prehliadač dostáva zmeny naživo** cez *Server-Sent Events* (`/events`). Je to jednosmerné spojenie: server posiela, stránka počúva. Na tento účel je jednoduchšie než WebSockety.

### Prečo stačí jeden „kameraman“
- **Hráč** posiela cez GSI len svoje dáta.
- **Divák (spectator / GOTV)** dostane aj `allplayers`, teda dáta o všetkých 10 hráčoch naraz.

Na tabuľku aj overlay preto stačí, keď má `.cfg` súbor **jeden človek, ktorý hru sleduje**. Takto to robia aj profi turnaje.

---

## 2. Spustenie

```bash
cd cs2-turnaj
node server.js
```

Server vypíše adresu webu a **GSI adresu** (napr. `http://192.168.1.10:3000/gsi`).

Web otvoríš na **http://localhost:3000**.

Alebo na Windows jednoducho dvojklik na `START.bat` – skontroluje Node.js, spustí server a otvorí prehliadač (`node server.js --open`).

### Test bez CS2
Na webe v záložke **Návod** klikni **Spustiť testovací zápas**, alebo v druhom termináli spusti:
```bash
node simulate.js        # zápas do 5 výhier
node simulate.js 13     # zápas do 13 výhier
```
Simulátor sa tvári ako divák, ktorý sleduje 5v5 na Mirage. Na webe sa hneď objavia hráči, kill feed aj skóre.

---

## 3. Nastavenie CS2 (na PC kameramana)

Najjednoduchšie: na webe v záložke **Návod** klikni **Nainštalovať do CS2**. Server si nájde cestu k Steamu v registroch Windows (`HKCU\Software\Valve\Steam`) a prejde všetky Steam knižnice zo súboru `libraryfolders.vdf`.

Ručne:
1. Skopíruj `gamestate_integration_turnaj.cfg` do:
   ```
   C:\Program Files (x86)\Steam\steamapps\common\Counter-Strike Global Offensive\game\csgo\cfg\
   ```
2. V súbore uprav riadok `"uri"`:
   - server beží **na tom istom PC** → `"http://127.0.0.1:3000/gsi"`
   - server beží **na inom PC v sieti** → IP adresa, ktorú vypísal server
3. **Reštartuj CS2.** Súbor sa načíta iba pri štarte hry.

> 🔑 `"token"` v `.cfg` musí byť rovnaký ako `CONFIG.token` v `server.js`. Inak server dáta odmietne.

---

## 4. Vysielanie ako na profi turnaji (OBS)

1. V OBS pridaj **Game Capture** (CS2).
2. Nad neho pridaj **Browser source**:
   - URL: `http://localhost:3000/overlay.html`
   - šírka **1920**, výška **1080** (pre 4K: **3840 × 2160**, overlay sa sám zväčší a zostane ostrý)
3. Na webe v záložke **Vysielanie** nastav názov turnaja a mená tímov.
4. Po 12. kole server vymení názvy tímov sám (polčas). Ak treba, je tam aj tlačidlo **⇄ Vymeniť strany**.

### Prispôsobenie
- **Tímy** – vytvor tím s názvom, skratkou, farbou a logom. Logo sa v prehliadači zmenší na 160 px cez `<canvas>` a uloží sa ako text (*data URL*) priamo do `turnaj.json`.
- **Návod → krok 3** – vyber, ktorý tím začína na CT a ktorý na T.
- **Vzhľad** – živý náhľad overlayu s ukážkovými dátami (`overlay.html?demo=live|freeze|over|final`), zapínanie častí overlayu, farby tímov a priehľadnosť.
- **Pavúk → Vložiť moje tímy** – vloží všetky tímy do pavúka.

### Čo overlay ukazuje
| Kedy | Čo |
|---|---|
| Rozcvička | panel „Rozcvička – zápas začne o chvíľu“ |
| Freezetime | peniaze tímov, typ nákupu (Eco / Force / Full buy) a priebeh kôl s ikonou, ako sa kolo skončilo |
| Kolo beží | hráči (HP, zbraň, granáty, kevlar, kit, bomba, peniaze), sledovaný hráč (náboje, damage v kole), kill feed s headshotmi |
| Bomba | červený časovač a lišta pod skóre |
| Koniec kola | kto vyhral, prečo (eliminácia, bomba, čas) a najlepší hráči kola |
| Koniec zápasu | víťaz, MVP a štatistiky všetkých 10 hráčov |

### Ako sa zisťuje „kto koho zabil“
GSI neposiela udalosti, iba stav. Funkcia `detectKills()` preto porovná starý a nový stav: komu pribudol kill je vrah, komu pribudla smrť je obeť z druhého tímu. Ak sa `round_killhs` zvýšil, bol to headshot.

Ak chceš overlay vidieť v prehliadači so sivým pozadím, otvor `overlay.html?bg`.

### Automatický kameraman (GOTV + auto-director)
Kameraman môže byť samostatný Steam účet (CS2 je zadarmo), ktorý zápas len sleduje:

- Na vlastnom serveri zapni GOTV (`tv_enable 1`). Kameraman sa pripojí na GOTV port servera (predvolene 27020).
- V konzole kameramana:
  - `spec_autodirector 1` – hra sama prepína kameru na zaujímavé akcie,
  - `cl_draw_only_deathnotices 1` – skryje HUD, aby nezavadzal overlayu.
- OBS potom zachytáva hru aj overlay a nikto nemusí nič klikať.

> ⚠️ Príkazy a správanie GOTV sa s update-mi CS2 menia. Ak niečo nefunguje, over si aktuálny názov príkazu.

---

## 5. Kamaráti hrajú z domu (cez internet)

GSI posiela dáta iba z PC kameramana. Ak server aj CS2 kameramana bežia **na jednom PC**, žiadna sieť sa riešiť nemusí.

Ak chceš, aby web s tabuľkou videli aj ostatní z domu, potrebuješ tunel, napríklad `cloudflared tunnel --url http://localhost:3000`. Pozor: admin tlačidlá (mazanie zápasov, pavúk) potom vidí každý, kto má odkaz.

---

## 6. Súbory – čo kde je

| Súbor | Čo robí |
|---|---|
| `server.js` | HTTP server: prijíma GSI, počíta tabuľku a pavúka, posiela stav do prehliadača |
| `public/index.html` | Admin/web: Živo, Tabuľka, Zápasy, Pavúk, Hráči, Vysielanie |
| `public/overlay.html` | Priehľadný overlay 1920×1080 pre OBS |
| `simulate.js` | Falošný zápas na testovanie |
| `test-gsi.js` | Testy s realistickými dátami z CS2: `node test-gsi.js` |
| `START.bat` | Spustenie dvojklikom na Windows |
| `NAVOD.txt` | Návod pre neprogramátora |
| `gamestate_integration_turnaj.cfg` | Konfigurák pre CS2 |
| `data/turnaj.json` | Uložené zápasy (vytvorí sa sám, môžeš ho zálohovať) |

---

## Vlastný server

V priečinku `server` sú `SERVER.bat`, ktorý server stiahne, nastaví a spustí s turnajovými pravidlami a GOTV. Návod: `server/NAVOD_SERVER.txt`.

## 7. Funkcie ako na profi turnajoch

| Funkcia | Kde |
|---|---|
| **Radar (minimapa)** s bodkami hráčov | overlay vľavo hore; obrázky máp nahráš vo Vzhľade |
| **Panel 1 na 1** | objaví sa sám, keď ostanú dvaja hráči |
| **Upozornenie na clutch** („1v3“) a či ho dal | sám počas kola, výsledok v paneli konca kola |
| **Štatistiky tímov** + graf ekonomiky | v polčase sám, inak cez Réžiu |
| **Séria Best of 1/3/5** s banmi a pickmi máp | záložka Séria, kosoštvorčeky pri skóre |
| **Úvod / prestávka** s odpočtom a súpiskami | Réžia |
| **Ukážka hráča** s fotkou a štatistikami z turnaja | sama pri prepnutí kamery, fotky v záložke Hráči |
| **Réžia** – ručné prepínanie scén | záložka Réžia |
| **Angličtina** | web: tlačidlo EN v hlavičke, overlay: Vzhľad → Jazyk overlayu |

## 8. Nápady, čo si môžeš skúsiť doprogramovať sám

- **Body za killy:** v `computeLeaderboard()` pridaj napríklad `r.points += p.kills * 0.1`.
- **Ďalšie udalosti v kill feede:** headshoty sú v `state.round_killhs`.
- **Ekonomika tímov v overlayi:** spočítaj `state.equip_value` všetkých hráčov tímu.
- **Zvuky v overlayi:** prehraj zvuk pri clutchi alebo pri položení bomby (`new Audio('zvuk.mp3').play()`).
- **Prepojenie pavúka so zápasom:** po `gameover` automaticky nastav víťaza v pavúkovi podľa mien tímov.

## 🎉 Yplay – fun módy a lobby

Na tom istom serveri beží aj **Yplay** (zložka `yplay/`): fun módy ako na Xplay (wallhack, aimbot, obor, gaslight…),
lobby s tímami a tlačidlom HRAŤ a tajné nerfy. `server/SERVER.bat` ho nainštaluje sám.
Panel: `http://localhost:8095` (heslo = admin heslo), lobby pre kamarátov: `http://IP:8095/join`.
V turnajovom paneli je hore tlačidlo **🎉 Yplay**. Viac v [yplay/README.md](yplay/README.md).
