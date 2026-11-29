// =============================================================
//  CS2 Kamarátsky turnaj – server pre Game State Integration (GSI)
// =============================================================
//  Ako to funguje (v skratke):
//  1. CS2 u každého hráča posiela každých pár stotín sekundy JSON
//     so stavom hry na adresu z .cfg súboru (POST /gsi).
//  2. Tento server dáta spojí dokopy (podľa steamid hráča),
//     drží "živý" stav zápasu a keď zápas skončí (phase = gameover),
//     uloží výsledok do data/turnaj.json.
//  3. Prehliadač (public/index.html) sa pripojí na /events a server
//     mu posiela nový stav vždy, keď sa niečo zmení (Server-Sent Events).
//
//  Spustenie:  node server.js
//  Nepotrebuje žiadne npm balíčky – iba Node.js 18+.
// =============================================================

// Program potrebuje Node.js 18 alebo novší
if (Number(process.versions.node.split('.')[0]) < 18) {
  console.log(`\n  Máš starý Node.js (${process.versions.node}). Nainštaluj novší (LTS) z nodejs.org.\n  Node.js is too old – install the LTS version from nodejs.org.\n`);
  process.exit(1);
}

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');

// ---- Nastavenia -------------------------------------------------
const CONFIG = {
  port: Number(process.env.PORT) || 3000,
  // Musí byť rovnaký ako "token" v gamestate_integration_turnaj.cfg
  token: 'turnaj-tajne-heslo',
  // Body za zápas do tabuľky
  points: { win: 3, draw: 1, loss: 0 },
};

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'turnaj.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---- Predvolené nastavenia overlayu --------------------------------
const OVERLAY_DEFAULTS = {
  title: '', ctName: '', tName: '', ctTeam: '', tTeam: '',
  lang: 'sk',             // jazyk overlayu: sk | en
  sound: true,            // zvuky v overlayi
  soundProfile: 'pro',    // pro = ako na turnajoch, epic = filmové
  autopilot: true,        // scény sa prepínajú samé
  volume: 0.6,
  opacity: 0.92,          // priehľadnosť panelov
  useTeamColors: false,   // farby tímov namiesto modrej/oranžovej
  autoSwap: true,         // po 12. kole vymeniť strany
  show: { players: true, observed: true, feed: true, economy: true, history: true, roundEnd: true, final: true, title: true,
          radar: true, duel: true, clutch: true, spotlight: true, seriesDots: true, halftimeStats: true, winprob: true },
};

function swapSides() {
  const o = { ...OVERLAY_DEFAULTS, ...(db.overlay || {}) };
  db.overlay = { ...o, ctName: o.tName, tName: o.ctName, ctTeam: o.tTeam, tTeam: o.ctTeam };
}

// ---- Trvalé dáta (ukladajú sa na disk) ---------------------------
//  players: { steamid: { name, nick } }   – kto už hral
//  matches: [ { id, date, map, ct, t, players:[...] } ]
//  bracket: pavúk turnaja (alebo null)
let db = loadDb();

function loadDb() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { players: {}, matches: [], bracket: null };
  }
}

function saveDb() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

// ---- Živý stav aktuálneho zápasu (iba v pamäti) -------------------
let live = newLive();

function newLive(map) {
  return {
    map: map ? readMap(map) : null, // názov mapy, skóre, kolo, fáza
    players: {},                    // steamid -> posledné známe dáta
    feed: [],                       // udalosti (kill, kolo, bomba)
    bomb: null,
    countdown: null,                // fáza kola + zostávajúci čas
    roundPhase: null,               // freezetime | live | over
    history: [],                    // [{winner:'CT', reason:'Eliminácia'}] – priebeh kôl
    lastRound: null,
    observed: null,                 // steamid hráča, ktorého divák sleduje
    clutch: null,                   // {id, name, side, vs, result} – jeden proti viacerým
    roundFirstKill: null,           // 'A' alebo 'B' – kto dal v kole prvý kill
    sideA: 'CT',                    // na ktorej strane je teraz tím A
    pendingKills: [],               // killy, ku ktorým ešte neprišla obeť
    pstats: {},                     // steamid -> {hs, firstKills, clutches, clutchWins, dmg} – pre ocenenia
    // Štatistiky tímov. 'A' = tím, ktorý začal na CT, 'B' = tím, ktorý začal na T
    // (strany sa po polčase vymenia, tímy nie).
    teamStats: { A: newTeamStats(), B: newTeamStats() },
    econ: [],                       // [{round, A:{money, equip}, B:{...}}] – graf ekonomiky
    finalized: false,               // už sme zápas uložili?
    lastUpdate: 0,
  };
}

function newTeamStats() {
  return { rounds: 0, kills: 0, hs: 0, firstKills: 0, firstKillWins: 0, pistolWins: 0, clutchesWon: 0, clutches: 0 };
}

// Ktorý tím (A/B) je na danej strane v danom kole. Prvých 12 kôl je A na CT.
// (roundIndex už netreba – stranu tímu A sledujeme podľa toho, kam hráči naozaj prešli)
function pstat(id) {
  // k[n] = v koľkých kolách mal hráč n killov (k[4] = 4K, k[5] = ACE) – pre rating
  return (live.pstats[id] ||= { hs: 0, firstKills: 0, clutches: 0, clutchWins: 0, dmg: 0, k: [0, 0, 0, 0, 0, 0] });
}

function slotOf(side) {
  return side === live.sideA ? 'A' : 'B';
}

// Polčas aj predĺženie: hráči prejdú na druhú stranu. Keď to spravila väčšina
// hráčov naraz, strany sa vymenili – prehodíme tím A a mená v overlayi.
function detectSideSwap(prev, now) {
  let both = 0, switched = 0;
  for (const [id, p] of Object.entries(now)) {
    if (!prev[id]) continue;
    both++;
    if (prev[id].team !== p.team) switched++;
  }
  if (both >= 2 && switched / both >= 0.6) {
    live.sideA = live.sideA === 'CT' ? 'T' : 'CT';
    if ((db.overlay || {}).autoSwap !== false) { swapSides(); saveDb(); }
    addFeed('Polčas – strany vymenené', 'start');
  }
}

function readMap(map) {
  return {
    name: map.name,
    mode: map.mode,
    phase: map.phase,          // warmup | live | intermission | gameover
    round: map.round,
    ct: map.team_ct ? map.team_ct.score : 0,
    t: map.team_t ? map.team_t.score : 0,
    ctName: map.team_ct && map.team_ct.name,
    tName: map.team_t && map.team_t.name,
  };
}

function addFeed(text, type = 'info') {
  live.feed.unshift({ time: Date.now(), text, type });
  live.feed = live.feed.slice(0, 40); // držíme len posledných 40
}

function displayName(steamid, fallback) {
  const p = db.players[steamid];
  return (p && p.nick) || (p && p.name) || fallback || steamid;
}

// =============================================================
//  Spracovanie jedného GSI balíka
// =============================================================
function handleGSI(data) {
  // 1) Overenie – bez správneho tokenu dáta ignorujeme
  if (!data.auth || data.auth.token !== CONFIG.token) return false;

  const map = data.map;
  if (!map) return true; // hráč je v menu, nič nerobíme

  const prevMapPhase = live.map ? live.map.phase : null;

  // 2) Začal sa nový zápas?
  const isNew =
    !live.map ||
    live.map.name !== map.name ||
    (live.finalized && map.phase !== 'gameover') ||
    (map.phase === 'warmup' && live.map.phase === 'live') ||  // späť do rozcvičky
    (map.phase === 'live' && live.map.phase === 'warmup') ||  // koniec rozcvičky – štatistiky od nuly
    ((map.team_ct || {}).score || 0) + ((map.team_t || {}).score || 0) < live.map.ct + live.map.t; // mp_restartgame
  if (isNew) {
    live = newLive(map);
    addFeed(`Nový zápas na mape ${map.name}`, 'start');
  }

  const before = live.map;
  const now = readMap(map);
  live.map = now;
  const prevPhase = live.roundPhase;
  live.roundPhase = (data.round && data.round.phase) || live.roundPhase; // freezetime | live | over
  if (live.roundPhase === 'freezetime' && prevPhase !== 'freezetime') {
    live.clutch = null;           // nové kolo – nový clutch
    live.roundFirstKill = null;
  }

  // 3) Bomba
  const bomb = data.round && data.round.bomb;
  if (bomb && bomb !== live.bomb) {
    if (bomb === 'planted') addFeed('Bomba položená!', 't');
    if (bomb === 'defused') addFeed('Bomba zneškodnená!', 'ct');
    if (bomb === 'exploded') addFeed('Bomba vybuchla!', 't');
  }
  if (bomb || live.roundPhase === 'freezetime') live.bomb = bomb || null;

  // 4) Časovač kola – prehliadač si zvyšok dopočíta sám
  if (data.phase_countdowns) {
    live.countdown = {
      phase: data.phase_countdowns.phase,
      ends_in: parseFloat(data.phase_countdowns.phase_ends_in),
      at: Date.now(),
    };
  }

  // 5) Hráči. Najprv si odložíme starý stav, potom zapíšeme nový
  //    a z rozdielu vyčítame, kto koho zabil.
  const prevPlayers = live.players;
  live.players = { ...live.players };
  if (data.player && data.player.steamid) upsertPlayer(data.player.steamid, data.player);
  if (data.allplayers) {
    // Divák dostáva allplayers; jeho "player" = koho práve sleduje kamera
    if (data.player && data.player.steamid) live.observed = data.player.steamid;
    for (const [steamid, p] of Object.entries(data.allplayers)) upsertPlayer(steamid, p);
    // kto v allplayers chýba, odišiel zo zápasu
    for (const id of Object.keys(live.players)) if (!data.allplayers[id]) delete live.players[id];
  }
  if (!isNew) detectKills(prevPlayers, live.players);
  if (!isNew && data.allplayers) detectSideSwap(prevPlayers, live.players);

  // 5b) Na začiatku kola (koniec nákupu) si zapíšeme peniaze tímov – pre graf ekonomiky
  if (live.roundPhase === 'live' && prevPhase === 'freezetime') snapshotEconomy();

  // 5c) Clutch: jeden hráč zostal sám proti jednému alebo viacerým
  if (now.phase === 'live' && live.roundPhase === 'live' && !live.clutch) {
    for (const side of ['CT', 'T']) {
      const mine = aliveOf(side);
      const theirs = aliveOf(side === 'CT' ? 'T' : 'CT');
      if (mine.length === 1 && theirs.length >= 1 && Object.keys(live.players).length >= 4) {
        const [id, p] = mine[0];
        live.clutch = { id, name: displayName(id, p.name), side, vs: theirs.length, result: null, at: Date.now() };
        live.teamStats[slotOf(side)].clutches++;
        if (now.phase === 'live') pstat(id).clutches++;
        addFeed(`${live.clutch.name} je v clutchi 1v${theirs.length}`, side.toLowerCase());
        break;
      }
    }
  }

  // 6) Skóre sa zvýšilo -> niekto vyhral kolo
  if (!isNew && (now.ct > before.ct || now.t > before.t)) {
    const winner = now.ct > before.ct ? 'CT' : 'T';
    const loser = winner === 'CT' ? 'T' : 'CT';
    const loserAlive = Object.values(live.players).some((p) => p.team === loser && p.state.health > 0);
    let reason = 'Čas vypršal';
    if (live.bomb === 'exploded' || bomb === 'exploded') reason = 'Bomba vybuchla';
    else if (live.bomb === 'defused' || bomb === 'defused') reason = 'Bomba zneškodnená';
    else if (!loserAlive) reason = 'Eliminácia';
    // Štatistiky tímov za kolo
    const roundIndex = live.history.length;
    const ws = slotOf(winner);
    if (now.phase !== 'live' && now.phase !== 'gameover') { /* rozcvička – nepočítame */ } else {
    live.teamStats[ws].rounds++;
    if (roundIndex === 0 || roundIndex === 12) live.teamStats[ws].pistolWins++;
    if (live.roundFirstKill === ws) live.teamStats[ws].firstKillWins++;
    if (live.clutch && !live.clutch.result) {
      live.clutch.result = live.clutch.side === winner ? 'won' : 'lost';
      if (live.clutch.result === 'won') { live.teamStats[slotOf(live.clutch.side)].clutchesWon++; pstat(live.clutch.id).clutchWins++; }
    }
    }

    // damage za kolo (CS2 ho po kole vynuluje, preto ho pripočítame teraz) – pre ADR
    if (now.phase === 'live' || now.phase === 'gameover') {
      for (const [id, p] of Object.entries(live.players)) {
        pstat(id).dmg += p.state.round_totaldmg || 0;
        pstat(id).k[Math.min(5, p.state.round_kills || 0)]++;
      }
    }
    live.history.push({ winner, reason });
    live.lastRound = { winner, reason, at: Date.now(), clutch: live.clutch };
    addFeed(`Kolo pre ${winner} – ${reason} (${now.ct}:${now.t})`, winner.toLowerCase());


  }

  live.lastUpdate = Date.now();

  // 6b) Autopilot: scény sa prepínajú samé podľa toho, čo sa deje v hre
  autopilot(prevMapPhase, now.phase);

  // 7) Koniec zápasu -> uložiť výsledok (iba raz!)
  if (map.phase === 'gameover' && !live.finalized) finalizeMatch();

  return true;
}

// Porovná starý a nový stav hráčov: komu pribudol kill (vrah)
// a komu smrť (obeť). Vrahov spárujeme s obeťami z druhého tímu.
function detectKills(prev, now) {
  const counting = live.map && live.map.phase === 'live'; // rozcvička sa nepočíta
  const killers = [];
  const victims = live.pendingVictims || [];
  for (const [id, p] of Object.entries(now)) {
    const old = prev[id];
    if (!old) continue;
    for (let i = old.stats.kills; i < p.stats.kills; i++) {
      const hs = (p.state.round_killhs || 0) > (old.state.round_killhs || 0);
      killers.push({ id, p, hs, weapon: activeWeapon(p.weapons), at: Date.now() });
    }
    for (let i = old.stats.deaths; i < p.stats.deaths; i++) victims.push({ id, p, at: Date.now() });
  }
  // Killy bez obete z minulej správy skúsime spárovať teraz
  const all = [...live.pendingKills, ...killers];
  live.pendingKills = [];
  for (const k of all) {
    if (killers.includes(k) && counting) {
      const slot = slotOf(k.p.team);
      live.teamStats[slot].kills++;
      if (k.hs) { live.teamStats[slot].hs++; pstat(k.id).hs++; }
      if (!live.roundFirstKill) { live.roundFirstKill = slot; live.teamStats[slot].firstKills++; pstat(k.id).firstKills++; }
    }
    // 4 alebo 5 killov v jednom kole = 4K / ACE – overlay to oznámi
    if (killers.includes(k) && counting && (k.p.state.round_kills || 0) >= 4) {
      const n = Math.min(5, k.p.state.round_kills);
      live.multikill = { id: k.id, name: displayName(k.id, k.p.name), team: k.p.team, n, at: Date.now() };
      addFeed(`${live.multikill.name} – ${n === 5 ? 'ACE!' : n + 'K'}`, k.p.team.toLowerCase());
    }
    const vi = victims.findIndex((v) => v.p.team !== k.p.team);
    if (vi < 0 && Date.now() - k.at < 1500) { live.pendingKills.push(k); continue; } // počkáme na ďalšiu správu
    const victim = vi >= 0 ? victims.splice(vi, 1)[0] : null;
    const kName = displayName(k.id, k.p.name);
    const vName = victim ? displayName(victim.id, victim.p.name) : '?';
    live.feed.unshift({
      time: Date.now(), type: 'kill', team: k.p.team, killer: kName, victim: vName,
      victimTeam: victim ? victim.p.team : null, weapon: k.weapon ? k.weapon.name : '', hs: k.hs,
      text: `${kName} ▸ ${vName}${k.hs ? ' (HS)' : ''}`,
    });
  }
  // smrti bez vraha (bomba, pád, samovražda) chvíľu podržíme pre kill z ďalšej správy
  live.pendingVictims = victims.filter((v) => Date.now() - v.at < 1500);
  live.feed = live.feed.slice(0, 40);
}

function aliveOf(side) {
  return Object.entries(live.players).filter(([, p]) => p.team === side && p.state.health > 0);
}

function snapshotEconomy() {
  const round = live.history.length;
  if (live.econ.some((e) => e.round === round)) return;
  const entry = { round };
  for (const side of ['CT', 'T']) {
    const team = Object.values(live.players).filter((p) => p.team === side);
    entry[slotOf(side)] = {
      money: team.reduce((a, p) => a + (p.state.money || 0), 0),
      equip: team.reduce((a, p) => a + (p.state.equip_value || 0), 0),
    };
  }
  live.econ.push(entry);
}

function activeWeapon(weapons = []) {
  return weapons.find((w) => w.state === 'active') || null;
}

function upsertPlayer(steamid, p) {
  if (!p.match_stats || !p.team) return; // napr. divák bez tímu

  // Zapamätáme si hráča natrvalo (kvôli prezývkam a tabuľke)
  if (!db.players[steamid]) {
    db.players[steamid] = { name: p.name, nick: '' };
    saveDb();
  } else if (db.players[steamid].name !== p.name) {
    db.players[steamid].name = p.name;
    saveDb();
  }

  const prev = live.players[steamid];
  const stats = p.match_stats;
  live.players[steamid] = {
    name: p.name,
    team: p.team, // "CT" alebo "T"
    slot: p.observer_slot ?? (prev && prev.slot), // kláves 1–0 pre kameramana
    state: p.state || (prev && prev.state) || {},
    weapons: p.weapons ? Object.values(p.weapons) : (prev && prev.weapons) || [],
    // pozícia na mape: "x, y, z" -> [x, y] (pre radar)
    pos: p.position ? p.position.split(',').slice(0, 2).map(Number) : (prev && prev.pos) || null,
    stats: {
      kills: stats.kills || 0,
      assists: stats.assists || 0,
      deaths: stats.deaths || 0,
      mvps: stats.mvps || 0,
      score: stats.score || 0,
    },
  };
}

function finalizeMatch() {
  live.finalized = true;
  const { ct, t, name } = live.map;
  if (ct + t === 0) return; // prázdny zápas neukladáme

  const winSide = ct > t ? 'CT' : t > ct ? 'T' : null;
  const players = Object.entries(live.players).map(([steamid, p]) => ({
    steamid,
    name: p.name,
    team: p.team,
    ...p.stats,
    ...(live.pstats[steamid] || { hs: 0, firstKills: 0, clutches: 0, clutchWins: 0, dmg: 0, k: [0, 0, 0, 0, 0, 0] }),
    rounds: ct + t,
    result: winSide === null ? 'draw' : p.team === winSide ? 'win' : 'loss',
  }));
  if (players.length === 0) return;

  db.matches.push({
    id: Date.now().toString(36),
    date: new Date().toISOString(),
    map: name,
    ct,
    t,
    players,
    teamStats: live.teamStats,
    history: live.history,                     // priebeh kôl (kto a ako vyhral)
    teams: { CT: sideTeamName('CT'), T: sideTeamName('T') },
  });
  recordSeriesResult(name, winSide, ct, t);
  const advanced = advanceBracket(winSide);
  saveDb();
  sendDiscord(matchSummary(name, ct, t, winSide, players, advanced));
  addFeed(`🏁 Koniec zápasu ${ct}:${t} – uložené do tabuľky`, 'start');
  console.log(`[turnaj] Uložený zápas ${name} ${ct}:${t}`);
}

// =============================================================
//  Séria (Best of 1/3/5) – výber a bany máp, kto vyhral ktorú mapu
// =============================================================
// Poradie krokov veta. A = prvý tím, B = druhý tím.
const VETO_ORDER = {
  1: ['ban A', 'ban B', 'ban A', 'ban B', 'ban A', 'ban B'],
  3: ['ban A', 'ban B', 'pick A', 'pick B', 'ban A', 'ban B'],
  5: ['ban A', 'ban B', 'pick A', 'pick B', 'pick A', 'pick B'],
};

function newSeries(b) {
  return {
    bestOf: [1, 3, 5].includes(+b.bestOf) ? +b.bestOf : 3,
    teamA: String(b.teamA || ''), teamB: String(b.teamB || ''),
    pool: (Array.isArray(b.pool) ? b.pool : []).map((m) => String(m).trim()).filter(Boolean).slice(0, 10),
    veto: [],   // [{map, action:'ban'|'pick'|'decider', team:'A'|'B'|null}]
    results: {}, // map -> {winner:'A'|'B', score:'13:9'}
  };
}

// Kliknutie na mapu = ďalší krok veta podľa poradia
function vetoStep(series, map) {
  if (!series.pool.includes(map) || series.veto.some((v) => v.map === map)) return;
  const order = VETO_ORDER[series.bestOf];
  const step = order[series.veto.length];
  if (!step) return;
  const [action, team] = step.split(' ');
  series.veto.push({ map, action, team });
  // keď ostane jedna mapa, je to "decider"
  const left = series.pool.filter((m) => !series.veto.some((v) => v.map === m));
  if (left.length === 1 && series.veto.length === order.length) series.veto.push({ map: left[0], action: 'decider', team: null });
}

function seriesMaps(series) {
  return series.veto.filter((v) => v.action !== 'ban').map((v) => v.map);
}

function seriesScore(series) {
  const sc = { A: 0, B: 0 };
  for (const r of Object.values(series.results)) if (r.winner) sc[r.winner]++;
  return sc;
}

// Po zápase: ak hraná mapa patrí do série, zapíšeme víťaza
function recordSeriesResult(mapName, winSide, ct, t) {
  const s = db.series;
  if (!s || !winSide) return;
  const short = mapName.replace(/^de_/, '').toLowerCase();
  const map = seriesMaps(s).find((m) => m.toLowerCase().replace(/^de_/, '').replace(/\s+/g, '') === short) || null;
  const o = db.overlay || {};
  const winnerTeam = winSide === 'CT' ? o.ctTeam : o.tTeam;
  const winner = winnerTeam === s.teamA ? 'A' : winnerTeam === s.teamB ? 'B' : null;
  if (map && winner) s.results[map] = { winner, score: winSide === 'CT' ? `${ct}:${t}` : `${t}:${ct}` };
}

// =============================================================
//  Tabuľka hráčov – spočítame zo všetkých uložených zápasov
// =============================================================
// Rating podľa vzorca HLTV 1.0: 1,00 = priemerný hráč.
//  - killy za kolo (priemer 0,679)
//  - prežité kolá (priemer 0,317)
//  - multikilly: 2K má váhu 4, 3K 9, 4K 16, ACE 25 (priemer 1,277)
function rating(r) {
  if (!r.rounds) return 0;
  const killRating = r.kills / r.rounds / 0.679;
  const survivalRating = (r.rounds - r.deaths) / r.rounds / 0.317;
  const k = r.k || [];
  const multi = ((k[1] || 0) + 4 * (k[2] || 0) + 9 * (k[3] || 0) + 16 * (k[4] || 0) + 25 * (k[5] || 0)) / r.rounds / 1.277;
  return +((killRating + 0.7 * survivalRating + multi) / 2.7).toFixed(2);
}

function computeLeaderboard() {
  const rows = {};
  for (const m of db.matches) {
    for (const p of m.players) {
      const r = (rows[p.steamid] ||= {
        steamid: p.steamid, name: displayName(p.steamid, p.name),
        matches: 0, wins: 0, draws: 0, losses: 0,
        kills: 0, deaths: 0, assists: 0, mvps: 0, points: 0,
        hs: 0, firstKills: 0, clutches: 0, clutchWins: 0, dmg: 0, rounds: 0, bestKills: 0, k: [0, 0, 0, 0, 0, 0],
      });
      r.matches++;
      if (p.result === 'win') r.wins++;
      if (p.result === 'draw') r.draws++;
      if (p.result === 'loss') r.losses++;
      r.points += CONFIG.points[p.result];
      r.kills += p.kills; r.deaths += p.deaths;
      r.assists += p.assists; r.mvps += p.mvps;
      r.hs += p.hs || 0; r.firstKills += p.firstKills || 0; r.clutches += p.clutches || 0;
      r.clutchWins += p.clutchWins || 0; r.dmg += p.dmg || 0; r.rounds += p.rounds || 0;
      r.bestKills = Math.max(r.bestKills, p.kills);
      (p.k || []).forEach((v, i) => (r.k[i] += v || 0));
    }
  }
  return Object.values(rows)
    .map((r) => ({ ...r, kd: r.deaths ? +(r.kills / r.deaths).toFixed(2) : r.kills,
      hsPct: r.kills ? Math.round(r.hs / r.kills * 100) : 0,           // % killov headshotom
      adr: r.rounds ? Math.round(r.dmg / r.rounds) : 0,                // priemerný damage za kolo
      rating: rating(r) }))
    .sort((a, b) => b.points - a.points || b.rating - a.rating || b.kills - a.kills);
}

// =============================================================
//  Export: výsledky turnaja ako samostatná HTML stránka
// =============================================================
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function exportHtml() {
  const lb = computeLeaderboard();
  const aw = computeAwards(lb);
  const title = (db.overlay || {}).title || 'CS2 turnaj';
  const b = db.bracket;
  const ICON = { 'Eliminácia': '✖', 'Bomba vybuchla': '💥', 'Bomba zneškodnená': '✂', 'Čas vypršal': '⏱' };
  const rows = lb.map((r, i) => `<tr><td>${i + 1}</td><td><b>${escHtml(r.name)}</b></td><td>${r.matches}</td><td>${r.wins}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.kd}</td><td>${r.hsPct} %</td><td>${r.adr}</td><td><b>${r.rating.toFixed(2)}</b></td><td>${r.points}</td></tr>`).join('');
  const matches = [...db.matches].reverse().map((m) => `<div class="m"><h3>${escHtml((m.teams || {}).CT || 'CT')} <span class="ct">${m.ct}</span> : <span class="t">${m.t}</span> ${escHtml((m.teams || {}).T || 'T')}
      <small>${escHtml(m.map)}, ${new Date(m.date).toLocaleDateString('sk')}</small></h3>
    ${m.history ? `<div class="hist">${m.history.map((h) => `<i class="${h.winner.toLowerCase()}" title="${escHtml(h.reason)}">${ICON[h.reason] || ''}</i>`).join('')}</div>` : ''}
    <p>${['CT', 'T'].map((side) => m.players.filter((p) => p.team === side).sort((a, c) => c.kills - a.kills)
      .map((p) => `<span class="${side.toLowerCase()}">${escHtml(displayName(p.steamid, p.name))}</span> ${p.kills}/${p.deaths}`).join(', ')).join('<br>')}</p></div>`).join('');
  return `<!DOCTYPE html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)} – výsledky</title><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#14171b;color:#ebe7de}main{max-width:1000px;margin:0 auto;padding:32px 20px}
h1{margin:0 0 4px}h2{margin:36px 0 12px;color:#d9c7a3}.sub{color:#8b929b}table{width:100%;border-collapse:collapse;font-size:15px}
th,td{padding:8px;border-bottom:1px solid #2c323b;text-align:left}th{color:#8b929b;font-weight:500}
.aw{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.aw div{background:#1b1f24;border:1px solid #2c323b;padding:12px 14px;border-radius:6px}
.aw small{color:#d9c7a3;display:block}.aw b{font-size:19px}.ct{color:#5b9ef0}.t{color:#f0a73a}.m{background:#1b1f24;border:1px solid #2c323b;border-radius:6px;padding:12px 16px;margin-bottom:10px}
.m h3{margin:0 0 8px}.m small{color:#8b929b;font-weight:400;font-size:14px;margin-left:8px}.m p{margin:8px 0 0;color:#c5c9cf;font-size:14px}
.hist{display:flex;gap:3px;flex-wrap:wrap}.hist i{width:22px;height:22px;display:grid;place-items:center;font-style:normal;font-size:12px;border-radius:3px}
.hist .ct{background:#1d3557}.hist .t{background:#4a3212}.br{display:flex;gap:24px;overflow-x:auto}.br div.r{display:flex;flex-direction:column;justify-content:space-around;gap:12px;min-width:170px}
.br .x{background:#1b1f24;border:1px solid #2c323b;border-radius:4px}.br .x div{padding:6px 10px}.br .w{color:#d9c7a3;font-weight:700}
</style></head><body><main><h1>${escHtml(title)}</h1><div class="sub">Výsledky k ${new Date().toLocaleString('sk')}</div>
${aw.length ? `<h2>Ocenenia</h2><div class="aw">${aw.map((a) => `<div><small>${escHtml(a.title)}</small><b>${escHtml(a.name)}</b><br>${escHtml(a.value)}</div>`).join('')}</div>` : ''}
<h2>Tabuľka hráčov</h2><table><tr><th>#</th><th>Hráč</th><th>Zápasy</th><th>Výhry</th><th>Killy</th><th>Smrti</th><th>K/D</th><th>HS</th><th>ADR</th><th>Rating</th><th>Body</th></tr>${rows}</table>
${b ? `<h2>Pavúk</h2><div class="br">${b.rounds.map((round) => `<div class="r">${round.map((x) => `<div class="x">${['a', 'b'].map((k) => `<div class="${x.winner && x.winner === x[k] ? 'w' : ''}">${escHtml(x[k] || '–')}</div>`).join('')}</div>`).join('')}</div>`).join('')}</div>` : ''}
${db.matches.length ? `<h2>Zápasy</h2>${matches}` : ''}
</main></body></html>`;
}

// =============================================================
//  Autopilot réžie
// =============================================================
//  Rozcvička -> úvod, začiatok zápasu -> hra, 20 s po konci -> tabuľka.
//  Scény, ktoré si zapol ručne, autopilot neprepisuje (iba tie, čo zapol sám).
let autopilotTimer = null;
function setScene(name, auto = true) {
  db.scene = { name, until: null, text: '', auto };
  saveDb();
  broadcast();
}
function autopilot(before, now) {
  if ((db.overlay || {}).autopilot === false || before === now) return;
  const sc = db.scene || { name: 'none' };
  const mine = sc.name === 'none' || sc.auto; // smiem prepnúť?
  if (now === 'warmup' && mine) setScene('intro');
  if (now === 'live' && sc.auto && sc.name !== 'none') setScene('none');
  if (now === 'gameover') {
    clearTimeout(autopilotTimer);
    autopilotTimer = setTimeout(() => {
      const cur = db.scene || { name: 'none' };
      if (cur.name === 'none' || cur.auto) setScene('leaderboard');
    }, Number(process.env.AUTOPILOT_DELAY) || 20000);
  }
}

function sideTeamName(side) {
  const o = db.overlay || {};
  const t = (db.teams || []).find((x) => x.id === (side === 'CT' ? o.ctTeam : o.tTeam));
  return (t && t.name) || (side === 'CT' ? o.ctName : o.tName) || side;
}

// =============================================================
//  Ocenenia turnaja – kto v čom vyhral
// =============================================================
// Slovenčina má tri tvary: 1 kill, 2–4 killy, 5+ killov
function plural(n, one, few, many) {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

function computeAwards(lb) {
  const pick = (rows, val, min = () => true) => {
    const ok = rows.filter(min);
    if (!ok.length) return null;
    const best = ok.reduce((a, b) => (val(b) > val(a) ? b : a));
    return val(best) > 0 ? best : null;
  };
  const enough = (r) => r.kills >= 5; // pri percentách nech nevyhrá niekto s 1 killom
  const list = [
    ['mvp', 'MVP turnaja', pick(lb, (r) => r.rating * 100 + r.points), (r) => `rating ${r.rating.toFixed(2)}`],
    ['ace', 'Najviac ACE', pick(lb, (r) => r.k[5] * 10 + r.k[4]), (r) => `${r.k[5]}× ACE, ${r.k[4]}× 4K`],
    ['hs', 'Kráľ headshotov', pick(lb, (r) => r.hsPct, enough), (r) => `${r.hsPct} % HS`],
    ['clutch', 'Majster clutchov', pick(lb, (r) => r.clutchWins), (r) => `${r.clutchWins} z ${r.clutches}`],
    ['entry', 'Kráľ prvých killov', pick(lb, (r) => r.firstKills), (r) => plural(r.firstKills, 'prvý kill', 'prvé killy', 'prvých killov')],
    ['adr', 'Najvyššie ADR', pick(lb, (r) => r.adr, (r) => r.rounds >= 5), (r) => `${r.adr} ADR`],
    ['frag', 'Najviac killov v zápase', pick(lb, (r) => r.bestKills), (r) => plural(r.bestKills, 'kill', 'killy', 'killov')],
  ];
  return list.filter(([, , r]) => r).map(([key, title, r, val]) => ({ key, title, name: r.name, steamid: r.steamid, value: val(r) }));
}

// =============================================================
//  Pavúk sa posúva sám: po zápase (alebo po celej sérii) víťaz postúpi
// =============================================================
function advanceBracket(winSide) {
  const b = db.bracket, o = db.overlay || {};
  if (!b || !winSide) return null;
  const team = (id) => (db.teams || []).find((t) => t.id === id);
  const ct = team(o.ctTeam), t = team(o.tTeam);
  if (!ct || !t) return null;
  let winner = (winSide === 'CT' ? ct : t).name;
  // pri sérii postúpi až ten, kto vyhral dosť máp
  const s = db.series;
  if (s && [s.teamA, s.teamB].includes(ct.id) && [s.teamA, s.teamB].includes(t.id) && s.bestOf > 1) {
    const sc = seriesScore(s), need = Math.ceil(s.bestOf / 2);
    if (sc.A < need && sc.B < need) return null;
    winner = team(sc.A >= need ? s.teamA : s.teamB).name;
  }
  const same = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase();
  for (let r = 0; r < b.rounds.length; r++) {
    for (let i = 0; i < b.rounds[r].length; i++) {
      const m = b.rounds[r][i];
      const pair = (same(m.a, ct.name) && same(m.b, t.name)) || (same(m.a, t.name) && same(m.b, ct.name));
      if (pair && !m.winner) {
        setWinner(b, r, i, same(m.a, winner) ? m.a : m.b);
        addFeed(`${winner} postupuje v pavúkovi`, 'start');
        return winner;
      }
    }
  }
  return null;
}

// =============================================================
//  Discord: výsledok zápasu do kanála (cez webhook)
// =============================================================
//  Webhook = tajná adresa, na ktorú keď pošleš správu, objaví sa v kanáli.
//  Vytvoríš ho v Discorde: nastavenia kanála -> Integrácie -> Webhooky.
function validWebhook(url) {
  return /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(url)
    || (process.env.DISCORD_TEST === '1' && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)); // iba pre test-gsi.js
}

function matchSummary(map, ct, t, winSide, players, advanced) {
  const o = db.overlay || {};
  const name = (side) => {
    const tm = (db.teams || []).find((x) => x.id === (side === 'CT' ? o.ctTeam : o.tTeam));
    return (tm && tm.name) || (side === 'CT' ? o.ctName : o.tName) || side;
  };
  const mvp = [...players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)[0];
  const lines = ['CT', 'T'].map((side) => `**${name(side)}**: ` + players.filter((p) => p.team === side)
    .sort((a, b) => b.kills - a.kills).map((p) => `${displayName(p.steamid, p.name)} ${p.kills}/${p.deaths}`).join(', '));
  return {
    title: winSide ? `🏆 ${name(winSide)} vyhrali ${Math.max(ct, t)}:${Math.min(ct, t)}` : `Remíza ${ct}:${t}`,
    description: `${name('CT')} vs ${name('T')} na **${map.replace(/^de_/, '')}**` +
      (mvp ? `\nMVP: **${displayName(mvp.steamid, mvp.name)}** (${mvp.kills} killov)` : '') +
      (advanced ? `\n➡️ ${advanced} postupuje v pavúkovi` : '') + '\n\n' + lines.join('\n'),
    color: winSide === 'CT' ? 0x5b9ef0 : winSide === 'T' ? 0xf0a73a : 0x888888,
  };
}

let lastDiscord = { ok: null, at: 0, error: '' };
async function sendDiscord(embed) {
  const url = (db.settings || {}).discordWebhook;
  if (!url || !validWebhook(url)) return false;
  try {
    const title = (db.overlay || {}).title;
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: title || 'CS2 turnaj', embeds: [embed] }) });
    lastDiscord = { ok: res.ok, at: Date.now(), error: res.ok ? '' : `Discord odpovedal ${res.status}` };
  } catch (e) {
    lastDiscord = { ok: false, at: Date.now(), error: 'Discord sa nedá zastihnúť (internet?)' };
  }
  broadcast();
  return lastDiscord.ok;
}

// =============================================================
//  Pavúk (single elimination)
// =============================================================
function createBracket(names) {
  // zamiešame mená (Fisher–Yates)
  const list = [...names];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // veľkosť pavúka = najbližšia mocnina 2 (2, 4, 8, 16…)
  let size = 2;
  while (size < list.length) size *= 2;
  const byes = size - list.length; // koľko hráčov dostane voľný postup

  // Prví "byes" hráči hrajú proti BYE, zvyšok proti sebe.
  // Tak nikdy nebude BYE proti BYE.
  const first = [];
  let k = 0;
  for (let m = 0; m < size / 2; m++) {
    if (m < byes) first.push({ a: list[k++], b: 'BYE', winner: null });
    else first.push({ a: list[k++], b: list[k++], winner: null });
  }
  // BYE zápasy rozhodíme medzi ostatné, nech nie sú všetky hore
  for (let i = first.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [first[i], first[j]] = [first[j], first[i]];
  }

  const rounds = [first];
  for (let n = size / 4; n >= 1; n /= 2) {
    rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null })));
  }
  const bracket = { rounds };
  autoAdvanceByes(bracket);
  return bracket;
}

function setWinner(bracket, r, i, winner) {
  const match = bracket.rounds[r] && bracket.rounds[r][i];
  if (!match || (winner !== match.a && winner !== match.b) || !winner) return;
  match.winner = winner;
  const next = bracket.rounds[r + 1];
  if (next) {
    const slot = next[Math.floor(i / 2)];
    if (i % 2 === 0) slot.a = winner; else slot.b = winner;
    slot.winner = null; // zmena výsledku resetne ďalší zápas
  }
  autoAdvanceByes(bracket);
}

function autoAdvanceByes(bracket) {
  bracket.rounds.forEach((round, r) =>
    round.forEach((m, i) => {
      if (m.winner) return;
      if (m.a && m.b === 'BYE') setWinner(bracket, r, i, m.a);
      else if (m.b && m.a === 'BYE') setWinner(bracket, r, i, m.b);
    })
  );
}


// =============================================================
//  Pomocníci pre jednoduché spustenie (záložka "Návod")
// =============================================================

// Obsah .cfg súboru pre CS2 – adresa a token sa doplnia samé
function cfgText(host = '127.0.0.1') {
  const parts = ['provider', 'map', 'round', 'phase_countdowns', 'bomb',
    'player_id', 'player_state', 'player_match_stats', 'player_weapons',
    'allplayers_id', 'allplayers_state', 'allplayers_match_stats', 'allplayers_weapons', 'allplayers_position'];
  return `"CS2 Kamaratsky Turnaj"
{
    "uri"       "http://${host}:${CONFIG.port}/gsi"
    "timeout"   "5.0"
    "buffer"    "0.1"
    "throttle"  "0.1"
    "heartbeat" "5.0"
    "auth"
    {
        "token" "${CONFIG.token}"
    }
    "data"
    {
${parts.map((k) => `        "${k}" "1"`).join('\n')}
    }
}
`;
}

// Nájde priečinok cfg v CS2. Steam si cestu pamätá vo Windows registroch
// a ďalšie knižnice (iné disky) má v súbore libraryfolders.vdf.
function findCs2CfgFolder() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], (err, out) => {
      const candidates = [];
      const m = !err && out.match(/SteamPath\s+REG_SZ\s+(.+)/);
      const steam = m ? m[1].trim() : 'C:/Program Files (x86)/Steam';
      candidates.push(steam);
      try {
        const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
        for (const mm of vdf.matchAll(/"path"\s+"([^"]+)"/g)) candidates.push(mm[1].replace(/\\\\/g, '\\'));
      } catch {}
      for (const lib of candidates) {
        const cfg = path.join(lib, 'steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'csgo', 'cfg');
        if (fs.existsSync(cfg)) return resolve(cfg);
      }
      resolve(null);
    });
  });
}

// Pri štarte programu: ak nájdeme CS2, vložíme (alebo aktualizujeme) .cfg sami.
// Používateľ tak nemusí nič klikať. Výsledok ukážeme na webe.
let cfgStatus = { checked: false, installed: false, file: '' };
async function autoInstallCfg() {
  const folder = await findCs2CfgFolder();
  cfgStatus.checked = true;
  if (!folder) return;
  const file = path.join(folder, 'gamestate_integration_turnaj.cfg');
  try {
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (old !== cfgText()) fs.writeFileSync(file, cfgText());
    cfgStatus = { checked: true, installed: true, file, changed: old !== cfgText() };
    console.log(`  CS2 prepojene automaticky: ${file}`);
  } catch (e) {
    console.log(`  CS2 sa nepodarilo prepojit: ${e.message}`);
  }
  broadcast();
}

// Testovací zápas – spustí simulate.js ako samostatný proces
let simProcess = null;
function startSimulation() {
  if (simProcess) return false;
  simProcess = spawn(process.execPath, [path.join(__dirname, 'simulate.js'), '5'], { stdio: 'ignore' });
  simProcess.on('exit', () => (simProcess = null));
  return true;
}

// Vlastné ikony zbraní: súbory v public/ikony (napr. ak47.png, awp.svg).
// Zoznam si zapamätáme na 5 s, nech nečítame disk pri každej správe.
let iconCache = { at: 0, files: [] };
function iconFiles() {
  if (Date.now() - iconCache.at > 5000) {
    let files = [];
    try { files = fs.readdirSync(path.join(PUBLIC_DIR, 'ikony')).filter((f) => /\.(svg|png|webp)$/i.test(f)); } catch {}
    iconCache = { at: Date.now(), files };
  }
  return iconCache.files;
}

// Obrázky máp pre radar: public/mapy/de_mirage.png (+ voliteľne de_mirage.json s kalibráciou)
let mapCache = { at: 0, files: [], calib: {} };
function radarFiles() {
  if (Date.now() - mapCache.at > 5000) {
    let files = [];
    const calib = {};
    try {
      const dir = path.join(PUBLIC_DIR, 'mapy');
      files = fs.readdirSync(dir).filter((f) => /\.(png|jpg|jpeg|webp|svg)$/i.test(f));
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
        try { calib[f.replace('.json', '')] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch {}
      }
    } catch {}
    mapCache = { at: Date.now(), files, calib };
  }
  return mapCache;
}

// Vlastné zvuky: public/zvuky/bomb.mp3 atď.
let soundCache = { at: 0, files: [] };
function soundFiles() {
  if (Date.now() - soundCache.at > 5000) {
    let files = [];
    try { files = fs.readdirSync(path.join(PUBLIC_DIR, 'zvuky')).filter((f) => /\.(mp3|ogg|wav)$/i.test(f)); } catch {}
    soundCache = { at: Date.now(), files };
  }
  return soundCache.files;
}

function localIps() {
  const ips = [];
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const n of nets || []) if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
  }
  return ips;
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  execFile(cmd[0], cmd[1], () => {});
}

// =============================================================
//  Posielanie stavu do prehliadača (Server-Sent Events)
// =============================================================
const sseClients = new Set();
let overlayClients = 0;
let broadcastTimer = null;

function fullState() {
  return {
    live,
    leaderboard: computeLeaderboard(),
    awards: computeAwards(computeLeaderboard()),
    // webhook je tajný – prehliadaču povieme iba, či je nastavený
    discord: { set: !!((db.settings || {}).discordWebhook), ...lastDiscord },
    matches: [...db.matches].reverse(),
    // obrázky neposielame v každej správe – iba odkaz, prehliadač si ich stiahne raz
    players: Object.fromEntries(Object.entries(db.players).map(([id, p]) =>
      [id, { ...p, photo: p.photo ? `/img/player/${id}?v=${p.photo.length}` : '' }])),
    bracket: db.bracket,
    overlay: { ...OVERLAY_DEFAULTS, ...(db.overlay || {}), show: { ...OVERLAY_DEFAULTS.show, ...((db.overlay || {}).show || {}) } },
    teams: (db.teams || []).map((t) => ({ ...t, logo: t.logo ? `/img/team/${t.id}?v=${t.logo.length}` : '' })),
    icons: iconFiles(),
    sounds: soundFiles(),
    radar: radarFiles(),
    scene: db.scene || { name: 'none' },
    series: db.series ? { ...db.series, score: seriesScore(db.series), maps: seriesMaps(db.series),
      next: (VETO_ORDER[db.series.bestOf] || [])[db.series.veto.length] || null } : null,
    simulating: !!simProcess,
    cfg: cfgStatus,
    overlays: overlayClients,
  };
}

// Nechceme posielať 20× za sekundu – zoskupíme zmeny do 250 ms
function broadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    const msg = `data: ${JSON.stringify(fullState())}\n\n`;
    for (const res of sseClients) res.write(msg);
  }, 250);
}

// =============================================================
//  Admin heslo pre ovládanie z iného zariadenia
// =============================================================
//  Z tohto počítača (localhost) môžeš všetko bez hesla.
//  Z iného zariadenia v sieti treba heslo – inak by ktokoľvek
//  na tej istej Wi-Fi mohol mazať zápasy.
//
//  Heslo neukladáme ako text, ale ako "hash": scrypt z hesla + náhodnej soli.
//  Z hashu sa heslo nedá spätne zistiť; pri prihlásení len porovnáme hashe.

function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(password), salt, 32).toString('hex') };
}

function checkPassword(password) {
  if (!db.admin || !password) return false;
  const { hash } = hashPassword(password, db.admin.salt);
  // timingSafeEqual porovnáva vždy rovnako dlho – útočník podľa času nezistí, koľko znakov trafil
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(db.admin.hash, 'hex'));
}

function isAdmin(req) {
  return isLocal(req) || checkPassword(req.headers['x-admin-password']);
}

// =============================================================
//  HTTP server
// =============================================================
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 6e6) reject(new Error('too big'));
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); }
    });
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const MIME = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

function serveStatic(req, res) {
  const url = req.url.split('?')[0];
  const file = path.normalize(path.join(PUBLIC_DIR, url === '/' ? 'index.html' : url));
  if (!file.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, content) => {
    if (err) return sendJson(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(content);
  });
}

// API pre admin akcie z webu
const api = {
  'POST /api/nick': (b) => {
    if (db.players[b.steamid]) db.players[b.steamid].nick = String(b.nick || '').slice(0, 32);
  },
  'POST /api/match/delete': (b) => {
    db.matches = db.matches.filter((m) => m.id !== b.id);
  },
  'POST /api/bracket/create': (b) => {
    const names = (b.participants || []).map((s) => String(s).trim()).filter(Boolean);
    if (names.length >= 2) db.bracket = createBracket(names);
  },
  'POST /api/bracket/winner': (b) => {
    if (db.bracket) setWinner(db.bracket, b.round, b.index, b.winner);
  },
  // Nastavenia overlayu – ukladáme iba známe kľúče (whitelist),
  // aby nám niekto nepodstrčil do databázy hocičo.
  'POST /api/overlay': (b) => {
    const o = { ...OVERLAY_DEFAULTS, ...(db.overlay || {}) };
    if ('title' in b) o.title = String(b.title || '').slice(0, 60);
    if ('ctName' in b) o.ctName = String(b.ctName || '').slice(0, 30);
    if ('tName' in b) o.tName = String(b.tName || '').slice(0, 30);
    if ('ctTeam' in b) o.ctTeam = b.ctTeam ? String(b.ctTeam) : '';
    if ('tTeam' in b) o.tTeam = b.tTeam ? String(b.tTeam) : '';
    if ('opacity' in b) o.opacity = Math.min(1, Math.max(0.4, Number(b.opacity) || 0.92));
    if ('useTeamColors' in b) o.useTeamColors = !!b.useTeamColors;
    if ('autoSwap' in b) o.autoSwap = !!b.autoSwap;
    if ('lang' in b) o.lang = b.lang === 'en' ? 'en' : 'sk';
    if ('sound' in b) o.sound = !!b.sound;
    if ('autopilot' in b) o.autopilot = !!b.autopilot;
    if ('soundProfile' in b) o.soundProfile = b.soundProfile === 'epic' ? 'epic' : 'pro';
    if ('volume' in b) o.volume = Math.min(1, Math.max(0, Number(b.volume) || 0));
    if (b.show && typeof b.show === 'object') {
      o.show = { ...o.show };
      for (const k of Object.keys(OVERLAY_DEFAULTS.show)) if (k in b.show) o.show[k] = !!b.show[k];
    }
    db.overlay = o;
  },
  'POST /api/overlay/swap': () => swapSides(),

  // ---- Tímy ----
  'POST /api/teams/save': (b) => {
    db.teams = db.teams || [];
    const team = {
      id: b.id || Date.now().toString(36),
      name: String(b.name || 'Nový tím').slice(0, 30),
      short: String(b.short || '').slice(0, 4).toUpperCase(),
      color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#5b9ef0',
      // logo je malý obrázok zakódovaný ako text (data URL), max ~300 kB
      logo: typeof b.logo === 'string' && b.logo.startsWith('data:image/') && b.logo.length < 300000 ? b.logo
        : typeof b.logo === 'string' && b.logo.startsWith('/img/team/') ? ((db.teams || []).find((t) => t.id === b.id) || {}).logo || '' : '',
      players: String(b.players || '').slice(0, 300),
    };
    const i = db.teams.findIndex((t) => t.id === team.id);
    if (i >= 0) db.teams[i] = team; else db.teams.push(team);
  },
  'POST /api/teams/delete': (b) => {
    db.teams = (db.teams || []).filter((t) => t.id !== b.id);
  },
  // ---- Réžia: čo práve ukazuje overlay cez celú obrazovku ----
  'POST /api/scene': (b) => {
    const names = ['none', 'intro', 'break', 'stats', 'bracket', 'leaderboard', 'veto', 'awards'];
    db.scene = {
      name: names.includes(b.name) ? b.name : 'none',
      // odpočet: o koľko minút sa začína (pre úvod a prestávku)
      until: b.minutes ? Date.now() + Math.min(180, Math.max(0, +b.minutes)) * 60000 : null,
      text: String(b.text || '').slice(0, 80),
      auto: false, // zapol to človek – autopilot to neprepíše
    };
  },

  // ---- Séria ----
  'POST /api/series/create': (b) => { db.series = newSeries(b); },
  'POST /api/series/delete': () => { db.series = null; },
  'POST /api/series/veto': (b) => { if (db.series) vetoStep(db.series, String(b.map)); },
  'POST /api/series/undo': () => { if (db.series) { db.series.veto.pop(); if ((db.series.veto.at(-1) || {}).action === 'decider') db.series.veto.pop(); } },
  'POST /api/series/result': (b) => {
    if (!db.series) return;
    const map = String(b.map);
    if (['A', 'B'].includes(b.winner)) db.series.results[map] = { winner: b.winner, score: String(b.score || '') };
    else delete db.series.results[map];
  },

  // ---- Discord ----
  'POST /api/discord': (b) => {
    db.settings = db.settings || {};
    const url = String(b.url || '').trim();
    if (!url) delete db.settings.discordWebhook;
    else if (validWebhook(url)) db.settings.discordWebhook = url;
  },

  // ---- Fotka hráča (pre ukážku hráča v overlayi) ----
  'POST /api/player/photo': (b) => {
    const p = db.players[b.steamid];
    if (!p) return;
    p.photo = typeof b.photo === 'string' && b.photo.startsWith('data:image/') && b.photo.length < 200000 ? b.photo : '';
  },

  // ---- Nahranie vlastných ikon zbraní z webu ----
  'POST /api/icons/upload': (b) => {
    const name = String(b.name || '').toLowerCase();
    const m = String(b.data || '').match(/^data:image\/(png|svg\+xml|webp);base64,(.+)$/);
    // iba bezpečné mená súborov (žiadne ../ ani lomky) a max 500 kB
    if (!/^[a-z0-9_]+\.(png|svg|webp)$/.test(name) || !m || m[2].length > 700000) return;
    const dir = path.join(PUBLIC_DIR, 'ikony');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
    iconCache.at = 0; // nech sa zoznam hneď obnoví
  },
  'POST /api/icons/clear': () => {
    const dir = path.join(PUBLIC_DIR, 'ikony');
    try { for (const f of fs.readdirSync(dir)) if (/\.(png|svg|webp)$/i.test(f)) fs.unlinkSync(path.join(dir, f)); } catch {}
    iconCache.at = 0;
  },
  'POST /api/maps/upload': (b) => {
    const name = String(b.name || '').toLowerCase();
    const m = String(b.data || '').match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (!/^[a-z0-9_]+\.(png|jpg|jpeg|webp)$/.test(name) || !m || m[2].length > 4000000) return;
    const dir = path.join(PUBLIC_DIR, 'mapy');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
    mapCache.at = 0;
  },

  'POST /api/bracket/delete': () => { db.bracket = null; },
  'POST /api/reset': (b) => {
    if (b.confirm === 'RESET') db = { players: db.players, matches: [], bracket: null, overlay: db.overlay, teams: db.teams, admin: db.admin, settings: db.settings };
  },
};

const server = http.createServer(async (req, res) => {
  const route = `${req.method} ${req.url.split('?')[0]}`;
  try {
    // --- dáta z CS2 ---
    if (route === 'POST /gsi') {
      const data = await readBody(req);
      const ok = handleGSI(data);
      if (ok) broadcast();
      res.writeHead(ok ? 200 : 401);
      return res.end();
    }

    // --- živý stream pre prehliadač ---
    if (route === 'GET /events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify(fullState())}\n\n`);
      sseClients.add(res);
      // overlay v OBS sa ohlási cez ?overlay=1 – vďaka tomu web vie, že OBS je pripravené
      const isOverlay = req.url.includes('overlay=1');
      if (isOverlay) { overlayClients++; broadcast(); }
      req.on('close', () => { sseClients.delete(res); if (isOverlay) { overlayClients--; broadcast(); } });
      return;
    }

    if (route === 'GET /api/state') return sendJson(res, 200, fullState());

    // --- admin: kto smie meniť veci ---
    if (route === 'GET /api/admin') {
      return sendJson(res, 200, { local: isLocal(req), hasPassword: !!db.admin, ok: isAdmin(req) });
    }
    if (route === 'POST /api/admin/password') {
      if (!isLocal(req)) return sendJson(res, 403, { error: 'Heslo sa dá nastaviť iba na počítači, kde beží program.' });
      const b = await readBody(req);
      db.admin = b.password ? hashPassword(String(b.password).slice(0, 100)) : null; // prázdne = zrušiť heslo
      saveDb();
      return sendJson(res, 200, { ok: true });
    }
    // všetky ostatné zmeny cez /api/ iba pre admina
    if (req.method === 'POST' && route.startsWith('POST /api/') && !isAdmin(req)) {
      return sendJson(res, 401, { error: 'admin password required' });
    }

    // --- Návod: stiahnuť .cfg ---
    if (route === 'GET /api/cfg') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="gamestate_integration_turnaj.cfg"',
      });
      return res.end(cfgText());
    }

    // --- Návod: nainštalovať .cfg priamo do CS2 ---
    if (route === 'POST /api/install-cfg') {
      const folder = await findCs2CfgFolder();
      if (!folder) return sendJson(res, 200, { ok: false });
      const file = path.join(folder, 'gamestate_integration_turnaj.cfg');
      fs.writeFileSync(file, cfgText());
      cfgStatus = { checked: true, installed: true, file };
      broadcast();
      return sendJson(res, 200, { ok: true, file });
    }

    if (route === 'POST /api/simulate') {
      const started = startSimulation();
      broadcast();
      return sendJson(res, 200, { ok: started });
    }

    // --- obrázky (logá tímov, fotky hráčov) uložené ako data URL ---
    const img = req.method === 'GET' && req.url.match(/^\/img\/(team|player)\/([^/?]+)/);
    if (img) {
      const id = decodeURIComponent(img[2]);
      const src = img[1] === 'team' ? ((db.teams || []).find((t) => t.id === id) || {}).logo : (db.players[id] || {}).photo;
      const m = src && src.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
      if (!m) return sendJson(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': m[1], 'Cache-Control': 'max-age=86400' });
      return res.end(Buffer.from(m[2], 'base64'));
    }

    if (route === 'POST /api/discord/test') {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'admin password required' });
      const ok = await sendDiscord({ title: '✅ Test', description: 'CS2 turnaj je prepojený s týmto kanálom. Výsledky zápasov sa sem budú posielať samé.', color: 0xd9c7a3 });
      return sendJson(res, 200, { ok, error: lastDiscord.error });
    }

    // --- výsledky turnaja ako jedna HTML stránka na stiahnutie ---
    if (route === 'GET /export') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': 'attachment; filename="turnaj-vysledky.html"' });
      return res.end(exportHtml());
    }

    if (route === 'GET /api/info') return sendJson(res, 200, { ips: localIps(), port: CONFIG.port, platform: process.platform });

    if (api[route]) {
      api[route](await readBody(req));
      saveDb();
      broadcast();
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET') return serveStatic(req, res);
    sendJson(res, 404, { error: 'not found' });
  } catch (e) {
    sendJson(res, 400, { error: e.message });
  }
});

server.listen(CONFIG.port, () => {
  const url = `http://localhost:${CONFIG.port}`;
  console.log('');
  console.log('  ==============================================');
  console.log('   CS2 TURNAJ BEZI!  Toto okno NEZATVARAJ.');
  console.log(`   Web: ${url}`);
  console.log('  ==============================================');
  console.log('');
  if (process.argv.includes('--open')) openBrowser(url);
  autoInstallCfg();
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`\n  Port ${CONFIG.port} je obsadeny – program uz asi bezi v inom okne.`);
    if (process.argv.includes('--open')) openBrowser(`http://localhost:${CONFIG.port}`);
  } else console.log(e);
});
