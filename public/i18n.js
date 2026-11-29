// =============================================================
//  Preklady (slovenčina -> angličtina)
// =============================================================
//  Ako to funguje: stránky sú napísané po slovensky. Keď je zapnutá
//  angličtina, prejdeme všetky texty na stránke a tie, ktoré poznáme,
//  vymeníme. MutationObserver sleduje, keď sa na stránke objaví nový
//  text (napr. nový kill), a preloží aj ten.
//
//  Chceš pridať jazyk alebo opraviť preklad? Stačí upraviť tento súbor.
// =============================================================

const I18N_EN = {
  // --- hlavička a záložky ---
  'Kamarátsky turnaj': 'Friendly tournament', 'Návod': 'Setup', 'Živo': 'Live', 'Réžia': 'Director', 'Séria': 'Series',
  'Tabuľka': 'Standings', 'Zápasy': 'Matches', 'Pavúk': 'Bracket', 'Tímy': 'Teams', 'Vzhľad': 'Look', 'Hráči': 'Players',
  '● Server beží': '● Server running', '● Odpojené od servera': '● Disconnected from server',

  // --- návod ---
  'Prepoj program s CS2': 'Connect the program to CS2',
  'Klikni na tlačidlo. Program sám nájde CS2 a vloží do neho malý súbor, vďaka ktorému mu hra posiela skóre a hráčov.':
    'Click the button. The program finds CS2 and adds a small file to it, so the game sends the score and players.',
  'Nainštalovať do CS2': 'Install into CS2', 'Hľadám CS2…': 'Looking for CS2…',
  'Hotovo. Súbor je uložený v:': 'Done. The file is saved in:', 'Teraz': 'Now', 'reštartuj CS2': 'restart CS2', '(vypni a zapni).': '(close it and start it again).',
  'CS2 sa nepodarilo nájsť automaticky. Urob to ručne:': "CS2 couldn't be found automatically. Do it by hand:",
  '1.': '1.', 'Stiahni tento súbor': 'Download this file', '2. Presuň ho do priečinka:': '2. Move it to the folder:',
  '(Tip: v Steame klikni na CS2 pravým → Spravovať → Prehľadávať lokálne súbory → game → csgo → cfg)':
    '(Tip: in Steam right-click CS2 → Manage → Browse local files → game → csgo → cfg)',
  'Zapni CS2 a pozeraj zápas ako divák': 'Start CS2 and watch the match as a spectator',
  'Ak bolo CS2 zapnuté,': 'If CS2 was running,', 'vypni ho a zapni znova': 'close it and start it again',
  '. Potom sa pripoj do zápasu ako': '. Then join the match as a', 'divák (spectator)': 'spectator',
  'alebo cez GOTV. Pozor: keď sám hráš, program vidí iba teba.': 'or through GOTV. Note: when you play yourself, the program only sees you.',
  'CS2 zatiaľ neposiela dáta': 'CS2 is not sending data yet',
  'Vyber tímy': 'Pick the teams', 'Tím, ktorý začína ako': 'The team starting as', 'CT (modrí)': 'CT (blue)',
  ', a tím, ktorý začína ako': ', and the team starting as', 'T (oranžoví)': 'T (orange)',
  '. Tímy s logom a farbou si vytvoríš v záložke': '. Create teams with a logo and colour in the tab',
  '. Po polčase sa vymenia samé.': '. They swap automatically at halftime.',
  'Názov turnaja': 'Tournament name', 'Tím CT': 'CT team', 'Tím T': 'T team', 'alebo napíš meno': 'or type a name',
  'Napr. Prlosiak Cup': 'E.g. Friday Cup', '— bez tímu —': '— no team —', 'Uložiť': 'Save', '⇄ Vymeniť strany': '⇄ Swap sides',
  'Pridaj overlay do OBS': 'Add the overlay to OBS', 'V OBS najprv pridaj obraz hry: dole v': 'In OBS, first add the game: under',
  'Zdroje': 'Sources', 'klikni': 'click', 'Zachytávanie hry': 'Game Capture', '(Game Capture) → vyber CS2.': '→ pick CS2.',
  'Znova': 'Again', 'Prehliadač': 'Browser', '(Browser).': '', 'Do políčka': 'Into the', 'vlož túto adresu:': 'field paste this address:',
  'Kopírovať': 'Copy', 'Šírka 1920': 'Width 1920', 'Výška 1080': 'Height 1080', '→ OK. Prehliadač musí byť v zozname': '→ OK. The browser source must be',
  'nad': 'above', 'hrou.': 'the game in the list.',
  'Vyskúšaj to (aj bez CS2)': 'Try it (even without CS2)',
  'Spustí sa vymyslený zápas, aby si videl, ako overlay vyzerá. Trvá asi 3 minúty a uloží sa do tabuľky – potom ho môžeš v záložke Zápasy zmazať.':
    'A made-up match starts so you can see the overlay. It takes about 3 minutes and is saved to the standings – you can delete it in the Matches tab.',
  '▶ Spustiť testovací zápas': '▶ Start test match', 'Testovací zápas beží…': 'Test match running…', 'Otvoriť overlay': 'Open overlay',
  'Niečo nefunguje?': 'Something not working?', 'Kontrolka v kroku 2 je červená:': 'The light in step 2 is red:',
  'reštartoval si CS2? Si v zápase (nie v menu)? Okno s programom (čierne okno) musí ostať zapnuté.':
    'did you restart CS2? Are you in a match (not the menu)? The program window (black window) must stay open.',
  'Overlay v OBS je prázdny:': 'The overlay in OBS is empty:',
  'je normálne, kým nebeží zápas. Skús krok 5. Ak ani potom nič, v OBS klikni na Prehliadač pravým →':
    "that's normal until a match runs. Try step 5. If still nothing, in OBS right-click the browser source →",
  'Obnoviť': 'Refresh', 'Vidím iba jedného hráča:': 'I only see one player:',
  'hráš namiesto pozerania. Overlay potrebuje diváka.': "you're playing instead of spectating. The overlay needs a spectator.",
  'Vymazať všetky zápasy a pavúka': 'Delete all matches and the bracket',

  'Ovládanie z iného zariadenia': 'Control from another device', 'Nové admin heslo': 'New admin password', 'Nastaviť heslo': 'Set password',
  'Zrušiť heslo': 'Remove password', 'Heslo je nastavené': 'Password is set', 'Heslo nie je nastavené': 'No password set', 'Heslo je zrušené': 'Password removed',
  'Na tomto počítači môžeš všetko bez hesla. Ak chceš turnaj ovládať napríklad z mobilu alebo iného PC v tej istej sieti, nastav heslo. Bez hesla sa z iných zariadení dá iba pozerať.':
    'On this computer you can do everything without a password. To control the tournament from a phone or another PC on the same network, set a password. Without it, other devices can only watch.',
  'Ovládaš turnaj z iného zariadenia. Pri prvej zmene sa ťa stránka opýta na admin heslo.': "You're controlling the tournament from another device. The page asks for the admin password on the first change.",
  'Ovládaš turnaj z iného zariadenia. Zadaj admin heslo:': "You're on another device. Enter the admin password:", 'Nesprávne heslo.': 'Wrong password.',
  'Heslo musí mať aspoň 4 znaky': 'The password needs at least 4 characters', 'Heslo sa dá nastaviť iba na počítači s programom': 'The password can only be set on the computer running the program',
  'Zrušiť heslo? Z iných zariadení sa potom nebude dať nič meniť.': 'Remove the password? Other devices will no longer be able to change anything.',
  'Ocenenia': 'Awards', 'MVP, kráľ headshotov, majster clutchov a ďalšie': 'MVP, headshot king, clutch master and more', 'Ocenenia turnaja': 'Tournament awards',
  'MVP turnaja': 'Tournament MVP', 'Kráľ headshotov': 'Headshot king', 'Majster clutchov': 'Clutch master', 'Kráľ prvých killov': 'Entry king',
  'Najvyššie ADR': 'Highest ADR', 'Najviac killov v zápase': 'Most kills in a match', 'Šanca na výhru kola': 'Round win chance',
  'Body: výhra 3, remíza 1. Pri rovnosti rozhoduje rating. HS % = koľko killov bolo headshotom, ADR = priemerný damage za kolo.':
    'Points: win 3, draw 1. Ties are broken by rating. HS % = share of headshot kills, ADR = average damage per round.',
  'Výsledky na Discord': 'Results to Discord', 'Poslať testovaciu správu': 'Send test message', 'Odpojiť': 'Disconnect',
  'Po každom zápase pošle program výsledok, MVP a štatistiky do vášho Discord kanála. Webhook vytvoríš v Discorde: nastavenia kanála →':
    'After every match the program posts the result, MVP and stats to your Discord channel. Create a webhook in Discord: channel settings →',
  'Integrácie': 'Integrations', 'Webhooky': 'Webhooks', 'Nový webhook': 'New Webhook', 'Kopírovať URL webhooku': 'Copy Webhook URL',
  'Discord nie je prepojený.': 'Discord is not connected.', 'Discord je prepojený. Výsledky sa budú posielať samé.': 'Discord is connected. Results are posted automatically.',
  'Discord je prepojený': 'Discord connected', 'Discord je odpojený': 'Discord disconnected', 'To nie je adresa Discord webhooku': "That's not a Discord webhook address",
  'Testovacia správa je v Discorde': 'Test message sent to Discord', 'Najprv ulož adresu webhooku': 'Save the webhook address first',
  'Klikni na meno víťaza – postúpi do ďalšieho kola. Ak sa mená v pavúkovi zhodujú s tímami zo záložky Tímy, víťaz zápasu (alebo celej série) postúpi sám.':
    'Click the winner – they advance. If the names in the bracket match your teams, the winner of the match (or the whole series) advances automatically.',
  'Domov': 'Home', 'Pokročilé': 'Advanced', 'Jednoduché': 'Simple',
  'Keď svietia všetky 4 svetlá nazeleno, si pripravený.': "When all 4 lights are green, you're ready.",
  'Program beží': 'Program running', 'CS2 je prepojené': 'CS2 connected', 'CS2 posiela hru': 'CS2 sends the game', 'Overlay je v OBS': 'Overlay in OBS',
  'Čierne okno nechaj zapnuté.': 'Keep the black window open.', 'Hotovo, urobilo sa to samo.': 'Done, it happened automatically.',
  'Hotovo. Ak bolo CS2 zapnuté, vypni ho a zapni znova.': 'Done. If CS2 was running, restart it.', 'Hľadám CS2…': 'Looking for CS2…',
  'CS2 som nenašiel. Pokročilé → Návod → krok 1.': "Couldn't find CS2. Advanced → Setup → step 1.",
  'Zapni CS2 a choď do zápasu ako divák (spectator).': 'Start CS2 and join a match as a spectator.',
  'Vidno iba teba – prepni sa na diváka.': 'Only you are visible – switch to spectator.',
  'Overlay je otvorený.': 'The overlay is open.', 'Klikni „Kopírovať adresu pre OBS“ a vlož ju do OBS.': 'Click “Copy address for OBS” and paste it into OBS.',
  '📋 Kopírovať adresu pre OBS': '📋 Copy address for OBS', 'V OBS: Zdroje → + → Prehliadač → vlož adresu → šírka 1920, výška 1080': 'In OBS: Sources → + → Browser → paste the address → width 1920, height 1080',
  '▶ Skúšobný zápas': '▶ Test match', 'Skúšobný zápas beží…': 'Test match running…', 'Vymyslený zápas, aby si videl, či všetko ide': 'A made-up match to check everything works',
  '🎬 Ukázať úvod': '🎬 Show intro', '„Začíname o chvíľu“ s odpočtom 5 minút': '“Starting soon” with a 5 minute countdown',
  '🎮 Späť na hru': '🎮 Back to game', 'Názvy tímov': 'Team names', 'Modrí (CT)': 'Blue (CT)', 'Oranžoví (T)': 'Orange (T)', 'Tím 1': 'Team 1', 'Tím 2': 'Team 2',
  'Logá, farby, séria, pavúk a ďalšie nájdeš pod tlačidlom': 'Logos, colours, series, bracket and more are under the button',
  'hore.': 'at the top.', 'Názvy tímov sú uložené': 'Team names saved', 'Overlay ukazuje úvod': 'The overlay shows the intro',
  'Technická pauza': 'Technical pause', 'Timeout': 'Timeout', 'Zápas bude čoskoro pokračovať': 'The match will resume shortly',
  'Rating': 'Rating', 'Najviac ACE': 'Most aces', 'Autopilot': 'Autopilot',
  'Rating 1,00 = priemerný hráč (vzorec HLTV 1.0).': 'Rating 1.00 = average player (HLTV 1.0 formula).',
  '📄 Stiahnuť výsledky na zdieľanie': '📄 Download results to share', '📄 Výsledky na zdieľanie': '📄 Results to share',
  'Stiahne stránku s tabuľkou, oceneniami a zápasmi – pošli ju do Discordu': 'Downloads a page with standings, awards and matches – share it on Discord',
  '– scény sa prepínajú samé: rozcvička → úvod, začiatok zápasu → hra, po zápase → tabuľka': '– scenes switch by themselves: warmup → intro, match start → game, after the match → standings',
  'Autopilot je zapnutý': 'Autopilot on', 'Autopilot je vypnutý': 'Autopilot off',
  // --- živo / tabuľka / zápasy ---
  'Čakám na dáta z CS2…': 'Waiting for data from CS2…', 'Udalosti': 'Events', 'Žiadni hráči': 'No players',
  'Hráč': 'Player', 'Killy': 'Kills', 'Smrti': 'Deaths', 'Asist.': 'Ast.', 'Body': 'Points', 'V': 'W', 'R': 'D', 'P': 'L',
  'Body: výhra 3, remíza 1. Pri rovnosti rozhoduje K/D.': 'Points: win 3, draw 1. Ties are broken by K/D.',
  'Zatiaľ žiadny dohraný zápas.': 'No finished match yet.', 'Zatiaľ žiadne zápasy.': 'No matches yet.',
  'Zmazať': 'Delete', 'Hrá sa': 'Live', 'Rozcvička': 'Warmup', 'Koniec': 'Ended', 'Polčas': 'Halftime',
  'Naozaj zmazať tento zápas?': 'Really delete this match?', 'Napíš RESET na potvrdenie': 'Type RESET to confirm',

  // --- réžia ---
  'Čo práve ukazuješ': "What you're showing", 'Klikni a overlay v OBS sa hneď prepne. „Hra“ vráti bežný pohľad na zápas.':
    'Click and the overlay in OBS switches right away. “Game” goes back to the normal match view.',
  'Hra': 'Game', 'Bežný overlay počas zápasu': 'Normal overlay during the match', 'Úvod': 'Intro',
  'Začíname o chvíľu, tímy a súpisky, odpočet': 'Starting soon, teams and rosters, countdown', 'Prestávka': 'Break',
  'Medzi mapami, s odpočtom': 'Between maps, with a countdown', 'Štatistiky tímov': 'Team stats',
  'Headshoty, prvé killy, clutche a graf ekonomiky': 'Headshots, opening kills, clutches and the economy graph',
  'Výber máp': 'Map veto', 'Bany a picky zo záložky Séria': 'Bans and picks from the Series tab',
  'Kto s kým hrá a kto postúpil': 'Who plays whom and who advanced', 'Tabuľka hráčov': 'Player standings', 'Top 10 hráčov turnaja': 'Top 10 players',
  'Odpočet (minúty) pre úvod a prestávku': 'Countdown (minutes) for intro and break', 'Vlastný nadpis (nepovinné)': 'Custom heading (optional)',
  'Napr. Finále začne o chvíľu': 'E.g. The final starts soon', 'Overlay naživo': 'Live overlay', 'Overlay ukazuje hru': 'The overlay shows the game',

  // --- séria ---
  'Nová séria': 'New series', 'Formát': 'Format', 'Tím A (začína veto)': 'Team A (starts the veto)', 'Tím B': 'Team B',
  'Mapy v hre (jedna na riadok, 7 máp)': 'Map pool (one per line, 7 maps)', 'Začať výber máp': 'Start map veto',
  '— vyber tím —': '— pick a team —', 'Na rade:': 'Up next:', 'Výber máp je hotový.': 'Map veto is done.',
  'banuje mapu – klikni na ňu': 'bans a map – click it', 'vyberá mapu – klikni na ňu': 'picks a map – click it',
  'Vrátiť posledný krok': 'Undo last step', 'Ukázať v overlayi': 'Show in overlay', 'Zrušiť sériu': 'Cancel series', 'Zrušiť sériu?': 'Cancel the series?',
  'Výsledky máp': 'Map results', '— nehralo sa —': '— not played —', 'rozhodujúca mapa': 'decider',
  'Po dohraní mapy sa výsledok zapíše sám (ak sú v kroku 3 Návodu vybrané tieto tímy). Tu ho môžeš opraviť.':
    'After a map ends the result is saved automatically (if these teams are picked in step 3 of Setup). You can fix it here.',
  'Vyber dva rôzne tímy': 'Pick two different teams', 'Séria je vytvorená – začni banovať': 'Series created – start banning',

  // --- pavúk ---
  'Nový pavúk': 'New bracket', 'Jeden hráč alebo tím na riadok. Poradie sa zamieša, voľné miesta dostanú BYE.':
    'One player or team per line. The order is shuffled, empty spots get a BYE.',
  'Vložiť moje tímy': 'Insert my teams', 'Vytvoriť pavúka': 'Create bracket', 'Zmazať pavúka': 'Delete bracket',
  'Klikni na meno víťaza – postúpi do ďalšieho kola.': 'Click the winner – they advance to the next round.',
  'Pavúk ešte nie je vytvorený. Napíš tímy hore a klikni Vytvoriť pavúka.': 'No bracket yet. Type the teams above and click Create bracket.',
  'Pavúk ešte nie je vytvorený.': 'No bracket yet.', 'Pavúk turnaja': 'Tournament bracket',
  'Finále': 'Final', 'Semifinále': 'Semifinal', 'Štvrťfinále': 'Quarterfinal', 'Osemfinále': 'Round of 16',

  // --- tímy ---
  'Nový tím': 'New team', 'Upraviť tím': 'Edit team', '+ Logo': '+ Logo', 'Názov tímu': 'Team name', 'Skratka (max 4)': 'Tag (max 4)',
  'Farba': 'Colour', 'Hráči (nepovinné)': 'Players (optional)', 'Uložiť tím': 'Save team', 'Nový / Vyčistiť': 'New / Clear',
  'Odstrániť logo': 'Remove logo', 'Upraviť': 'Edit', 'bez hráčov': 'no players', 'Zatiaľ žiadne tímy. Vytvor prvý hore.': 'No teams yet. Create the first one above.',
  'Zmazať tento tím?': 'Delete this team?', 'Tím je zmazaný': 'Team deleted', 'Najprv napíš názov tímu': 'Type a team name first',
  'Klikni a vyber obrázok': 'Click and choose an image', 'Tímy a názov turnaja sú uložené': 'Teams and tournament name saved',

  // --- vzhľad ---
  'Náhľad overlayu': 'Overlay preview', 'Kolo beží': 'Round live', 'Nákup (freezetime)': 'Buy time (freezetime)', 'Koniec kola': 'Round end',
  'Koniec zápasu': 'Match end', 'Ukážkové dáta – vidíš to aj bez zápasu. Zmeny sa prejavia hneď.': 'Sample data – you see it even without a match. Changes apply right away.',
  'Čo sa má zobrazovať': 'What to show', 'Štýl': 'Style', 'Hráči po stranách': 'Players on the sides', 'Karta sledovaného hráča': 'Spectated player card',
  'Kill feed (vpravo hore)': 'Kill feed (top right)', 'Peniaze tímov pri nákupe': 'Team money during buy time', 'Priebeh kôl (štvorčeky)': 'Round history (squares)',
  'Panel „vyhrali kolo“': '“Won the round” panel', 'Výsledky na konci zápasu': 'Results at match end', 'Názov turnaja pod skóre': 'Tournament name under the score',
  'Radar (minimapa)': 'Radar (minimap)', 'Panel 1 na 1': '1 vs 1 panel', 'Upozornenie na clutch': 'Clutch alert',
  'Ukážka hráča pri prepnutí kamery': 'Player spotlight when the camera switches', 'Kosoštvorčeky série pri skóre': 'Series diamonds next to the score',
  'Štatistiky tímov v polčase': 'Team stats at halftime', 'Použiť farby tímov (namiesto modrej a oranžovej)': 'Use team colours (instead of blue and orange)',
  'Po 12. kole automaticky vymeniť strany': 'Swap sides automatically after round 12', 'Priehľadnosť panelov': 'Panel opacity',
  'Jazyk overlayu': 'Overlay language', 'Zvuky': 'Sounds', 'Zvuky zapnuté': 'Sounds on', 'Hlasitosť': 'Volume',
  'Overlay prehrá zvuk pri kille, headshote, bombe, výhre kola, clutchi a konci zápasu. V OBS zaškrtni pri zdroji Prehliadač': 'The overlay plays sounds for kills, headshots, the bomb, round wins, clutches and the match end. In OBS tick on the browser source',
  '„Ovládať zvuk cez OBS“': '“Control audio via OBS”', ', inak ich stream nebude počuť. Vlastný zvuk: daj do priečinka': ', otherwise the stream won\'t hear them. Custom sound: put into the folder',
  'súbor s rovnakým menom, napríklad': 'a file with the same name, for example',
  '▶ Kill': '▶ Kill', '▶ Bomba': '▶ Bomb', '▶ Zneškodnenie': '▶ Defuse', '▶ Výbuch': '▶ Explosion', '▶ Výhra kola': '▶ Round win', '▶ Vyhratý clutch': '▶ Clutch won', '▶ Koniec zápasu': '▶ Match end', '▶ Prepnutie scény': '▶ Scene switch',
  'Vlastné ikony zbraní': 'Custom weapon icons', 'Nahrať ikony zbraní': 'Upload weapon icons', 'Zmazať vlastné ikony': 'Delete custom icons',
  'Zmazať všetky vlastné ikony?': 'Delete all custom icons?', 'Vlastné ikony sú zmazané': 'Custom icons deleted', 'Zatiaľ žiadne vlastné ikony': 'No custom icons yet',
  'Vyber obrázky zbraní (PNG, SVG alebo WEBP). Pomenované musia byť podľa CS2, napríklad': 'Choose weapon images (PNG, SVG or WEBP). Name them like in CS2, for example',
  'alebo': 'or', '. Čierne ikony program sám prefarbí. Zbrane bez ikony dostanú našu siluetu.': '. Black icons are recoloured automatically. Weapons without an icon get the built-in silhouette.',
  'Obrázky máp pre radar': 'Map images for the radar', 'Nahrať obrázky máp': 'Upload map images', 'Zatiaľ žiadne obrázky máp': 'No map images yet',
  'Bez obrázka radar ukazuje bodky hráčov na mriežke. S obrázkom mapy (štvorcový, ideálne 1024×1024) sú bodky presne na mieste. Súbor pomenuj podľa mapy, napríklad':
    'Without an image the radar shows player dots on a grid. With a map image (square, ideally 1024×1024) the dots sit exactly in place. Name the file after the map, for example',

  // --- hráči ---
  'Fotka a prezývka sa ukážu v overlayi, keď kamera prepne na hráča.': 'The photo and nickname appear in the overlay when the camera switches to the player.',
  'Fotka': 'Photo', 'Steam meno': 'Steam name', 'Prezývka v turnaji': 'Tournament nickname', 'Klikni a vyber fotku': 'Click and choose a photo',
  'Hráči sa objavia, keď server dostane prvé dáta z CS2.': 'Players appear once the server gets the first data from CS2.', 'Fotka je uložená': 'Photo saved',
  'Adresa je skopírovaná – vlož ju do OBS': 'Address copied – paste it into OBS',

  // --- overlay ---
  'Kolo': 'Round', 'Peniaze tímu': 'Team money', 'Zápas začne o chvíľu': 'The match starts soon', 'Začíname o chvíľu': 'Starting soon',
  'Asistencie': 'Assists', 'V kole': 'This round', 'Dmg': 'Dmg', 'MVP zápasu': 'Match MVP', 'Remíza': 'Draw',
  'Eliminácia': 'Elimination', 'Bomba vybuchla': 'Bomb exploded', 'Bomba zneškodnená': 'Bomb defused', 'Čas vypršal': 'Time ran out',
  'Vyhrané kolá': 'Rounds won', 'Headshoty': 'Headshots', 'Prvý kill v kole': 'Opening kills', 'Výhra po prvom kille': 'Won after opening kill',
  'Pištoľové kolá': 'Pistol rounds', 'Vyhrané clutche': 'Clutches won', 'Hodnota výbavy na začiatku kola': 'Equipment value at round start',
  'Séria nie je nastavená.': 'No series set up.', 'Rozhodujúca': 'Decider', 'banuje mapu': 'bans a map', 'vyberá mapu': 'picks a map',
  '– banuje mapu': '– bans a map', '– vyberá mapu': '– picks a map', 'Nôž': 'Knife',
  'Bomba položená!': 'Bomb planted!', 'Bomba zneškodnená!': 'Bomb defused!', 'Bomba vybuchla!': 'Bomb exploded!', 'Polčas – strany vymenené': 'Halftime – sides swapped',
};

// Texty s premennými (mená, čísla) – regulárne výrazy
const I18N_EN_PATTERNS = [
  [/^Kolo (\d+)$/, 'Round $1'],
  [/^(.+) vyhrali kolo$/, '$1 win the round'],
  [/^(.+) vyhrávajú zápas$/, '$1 win the match'],
  [/^(.+) vyhral clutch 1v(\d+)!$/, '$1 won a 1v$2 clutch!'],
  [/^(.+) nevyhral clutch 1v(\d+)$/, '$1 lost a 1v$2 clutch'],
  [/^(.+) je v clutchi 1v(\d+)$/, '$1 is in a 1v$2 clutch'],
  [/^(\d+) killy v kole, K\/D (.+)$/, '$1 kills this round, K/D $2'],
  [/^(\d+) killov$/, '$1 kills'],
  [/^Séria na (\d) mapy: (.+)$/, 'Best of $1 series: $2'],
  [/^Výber máp – (.+) vs (.+), Best of (\d)$/, 'Map veto – $1 vs $2, Best of $3'],
  [/^(.+) vs (.+), Best of (\d) – stav (.+)$/, '$1 vs $2, Best of $3 – score $4'],
  [/^(Ban|Pick) – (.+)$/, '$1 – $2'],
  [/^(.+) zabanoval$/, '$1 banned'], [/^(.+) vybral$/, '$1 picked'],
  [/^(.+), celý turnaj$/, '$1, whole tournament'], [/^(.+), tento zápas$/, '$1, this match'],
  [/^Posledné dáta pred (\d+) s(\. Bomba je položená\.)?$/, (m, s, b) => `Last data ${s} s ago${b ? '. The bomb is planted.' : ''}`],
  [/^(CS2 posiela dáta|Beží testovací zápas) z mapy (\S*), hráčov: (\d+)(\. Vidno iba teba – prepni sa na diváka\.)?$/,
    (m, what, map, n, solo) => `${what.startsWith('CS2') ? 'CS2 is sending data' : 'Test match running'} from ${map}, players: ${n}${solo ? ". Only you are visible – switch to spectator." : ''}`],
  [/^Tím (.+) je uložený$/, 'Team $1 saved'],
  [/^rating (.+)$/, 'rating $1'], [/^(\d+)× ACE, (\d+)× 4K$/, '$1× ace, $2× 4K'],
  [/^Funguje\. Mapa (\S*), hráčov: (\d+)\.$/, 'Working. Map $1, players: $2.'],
  [/^(.+) postupuje v pavúkovi$/, '$1 advances in the bracket'],
  [/^Prepojený, ale posledná správa neprešla: (.+)$/, 'Connected, but the last message failed: $1'],
  [/^(\d+) b\., K\/D (.+)$/, '$1 pts, K/D $2'], [/^(\d+) % HS$/, '$1 % HS'], [/^(\d+) z (\d+)$/, '$1 of $2'],
  [/^(\d+) (prvých killov|prvé killy)$/, '$1 opening kills'], [/^1 prvý kill$/, '1 opening kill'],
  [/^(\d+) (killov|killy)$/, '$1 kills'], [/^1 kill$/, '1 kill'], [/^(\d+) ADR$/, '$1 ADR'], [/^(.+) postupuje$/, '$1 advances'],
  [/^Nahraných ikon: (\d+)$/, 'Uploaded icons: $1'], [/^Nahraných (.+): (\d+)$/, 'Uploaded: $2'], [/^Mapy: (.+)$/, 'Maps: $1'],
  [/^Overlay ukazuje: (.+)$/, (m, x) => 'The overlay shows: ' + trText(x)],
  [/^Nový zápas na mape (.+)$/, 'New match on $1'],
  [/^Kolo pre (CT|T) – (.+) \((.+)\)$/, (m, side, reason, sc) => `Round to ${side} – ${trText(reason)} (${sc})`],
  [/^🏁 Koniec zápasu (.+) – uložené do tabuľky$/, '🏁 Match over $1 – saved to standings'],
  [/^(\d+:\d+:\d+) – (.+)$/, (m, time, rest) => `${time} – ${trText(rest)}`],
];

let I18N_LANG = 'sk';

// Preloží jeden text; ak ho nepozná, vráti ho bez zmeny
function trText(text) {
  if (I18N_LANG !== 'en' || !text) return text;
  const key = text.trim().replace(/\s+/g, ' ');
  if (!key) return text;
  let en = I18N_EN[key];
  if (en === undefined) {
    for (const [re, rep] of I18N_EN_PATTERNS) {
      if (re.test(key)) { en = key.replace(re, rep); break; }
    }
  }
  if (en === undefined || en === key) return text;
  // zachováme medzery okolo textu
  const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
  return lead + en + trail;
}

function translateNode(node) {
  if (node.nodeType === 3) {
    const p = node.parentNode;
    if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.nodeName === 'TEXTAREA')) return;
    const t = trText(node.data);
    if (t !== node.data) node.data = t;
    return;
  }
  if (node.nodeType !== 1) return;
  for (const attr of ['placeholder', 'title', 'aria-label']) {
    if (node.hasAttribute(attr)) {
      const t = trText(node.getAttribute(attr));
      if (t !== node.getAttribute(attr)) node.setAttribute(attr, t);
    }
  }
  node.childNodes.forEach(translateNode);
}

// Zapne preklad pre celú stránku (aj pre texty, ktoré pribudnú neskôr)
function startI18n(lang) {
  I18N_LANG = lang === 'en' ? 'en' : 'sk';
  document.documentElement.lang = I18N_LANG;
  if (I18N_LANG !== 'en') return;
  translateNode(document.body);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
  // aj okná confirm/prompt
  const c = window.confirm.bind(window), p = window.prompt.bind(window);
  window.confirm = (msg) => c(trText(msg));
  window.prompt = (msg, def) => p(trText(msg), def);
}
