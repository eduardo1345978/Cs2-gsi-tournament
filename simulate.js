// =============================================================
//  Simulátor CS2 – posiela falošné GSI dáta, ako keby hru sledoval
//  divák (observer). Slúži na testovanie bez spusteného CS2.
//
//  Spustenie (server musí bežať):   node simulate.js
//  Voliteľne:  node simulate.js 13      -> hrá sa do 13 výhier
//
//  Časy sú skrátené (kolo ~20 s), aby si test nečakal hodinu.
// =============================================================

const URL = 'http://127.0.0.1:3000/gsi';
const TOKEN = 'turnaj-tajne-heslo';
const WIN_ROUNDS = Number(process.argv[2]) || 5;
const TICK = 0.5; // sekundy medzi správami

const TIMES = { warmup: 6, freezetime: 8, live: 40, bomb: 15, over: 6 };

const NAMES_CT = ['Šimon', 'Peťo', 'Maťo', 'Kubo', 'Tomáš'];
const NAMES_T = ['Adam', 'Samo', 'Filip', 'Dávid', 'Marek'];
const RIFLES = { CT: ['weapon_m4a1_silencer', 'weapon_m4a1', 'weapon_awp', 'weapon_famas'],
                 T: ['weapon_ak47', 'weapon_ak47', 'weapon_awp', 'weapon_galilar'] };
const NADES = ['weapon_smokegrenade', 'weapon_flashbang', 'weapon_hegrenade', 'weapon_molotov'];

const rnd = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rnd(arr.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 10 hráčov ----
const players = {};
[...NAMES_CT.map((n) => [n, 'CT']), ...NAMES_T.map((n) => [n, 'T'])].forEach(([name, team], i) => {
  players['7656119800000000' + i] = {
    name, team, observer_slot: (i + 1) % 10,
    state: { health: 100, armor: 0, helmet: false, flashed: 0, burning: 0, money: 800,
             round_kills: 0, round_killhs: 0, round_totaldmg: 0, equip_value: 200, defusekit: false },
    match_stats: { kills: 0, assists: 0, deaths: 0, mvps: 0, score: 0 },
    weapons: {},
  };
});

// Pozície: CT začínajú vľavo dole, T vpravo hore (súradnice ako na Mirage)
const SPAWN = { CT: [-1700, -2000], T: [1200, 300] };
const SITE = [-600, -1000]; // niekde v strede mapy sa stretnú
function resetPositions() {
  Object.values(players).forEach((p, i) => {
    const [x, y] = SPAWN[p.team];
    p.pos = [x + (i % 5) * 90 - 180, y + (i % 3) * 90];
  });
}
function walk() {
  Object.values(players).forEach((p) => {
    if (p.state.health <= 0) return;
    const [x, y] = p.pos;
    const dx = SITE[0] - x, dy = SITE[1] - y;
    const d = Math.hypot(dx, dy) || 1;
    const step = d > 300 ? 70 : 20;
    p.pos = [x + dx / d * step + (Math.random() - 0.5) * 80, y + dy / d * step + (Math.random() - 0.5) * 80];
  });
}

const game = { ct: 0, t: 0, round: 0, phase: 'warmup', roundPhase: 'freezetime', timer: TIMES.warmup,
               bomb: null, winTeam: null, observed: Object.keys(players)[0] };

function giveWeapons(p) {
  const pistol = p.team === 'CT' ? 'weapon_usp_silencer' : 'weapon_glock';
  const w = [{ name: 'weapon_knife', type: 'Knife', state: 'holstered' },
             { name: pistol, type: 'Pistol', ammo_clip: 12, ammo_clip_max: 12, ammo_reserve: 24, state: 'active' }];
  let value = 200;
  if (game.round > 0 && p.state.money >= 3700) {
    const rifle = pick(RIFLES[p.team]);
    w[1].state = 'holstered';
    w.push({ name: rifle, type: rifle.includes('awp') ? 'SniperRifle' : 'Rifle',
             ammo_clip: rifle.includes('awp') ? 5 : 30, ammo_clip_max: rifle.includes('awp') ? 5 : 30,
             ammo_reserve: 90, state: 'active' });
    p.state.money -= 3700; value += 3700;
    p.state.armor = 100; p.state.helmet = true;
    for (let i = 0; i < 1 + rnd(3); i++) w.push({ name: NADES[i], type: 'Grenade', state: 'holstered' });
  }
  if (p.team === 'CT' && game.round > 0 && p.state.money >= 400) { p.state.defusekit = true; p.state.money -= 400; }
  p.state.equip_value = value;
  p.weapons = Object.fromEntries(w.map((x, i) => [`weapon_${i}`, x]));
}

function startRound() {
  game.phase = 'live'; game.roundPhase = 'freezetime'; game.timer = TIMES.freezetime;
  game.bomb = null; game.winTeam = null;
  Object.values(players).forEach((p) => {
    Object.assign(p.state, { health: 100, flashed: 0, round_kills: 0, round_killhs: 0, round_totaldmg: 0 });
    giveWeapons(p);
  });
  resetPositions();
  const carrier = pick(Object.values(players).filter((p) => p.team === 'T'));
  carrier.weapons.weapon_9 = { name: 'weapon_c4', type: 'C4', state: 'holstered' };
}

const alive = (team) => Object.entries(players).filter(([, p]) => p.team === team && p.state.health > 0);

function endRound(winner) {
  game[winner.toLowerCase()]++;
  game.round++;
  game.roundPhase = 'over'; game.timer = TIMES.over; game.winTeam = winner;
  Object.values(players).forEach((p) => (p.state.money = Math.min(16000, p.state.money + (p.team === winner ? 3250 : 2400))));
  const best = Object.values(players).filter((p) => p.team === winner)
    .sort((a, b) => b.state.round_totaldmg - a.state.round_totaldmg)[0];
  best.match_stats.mvps++;
  console.log(`Kolo ${game.round}: vyhrali ${winner}  (${game.ct}:${game.t})`);
  if (game.ct >= WIN_ROUNDS || game.t >= WIN_ROUNDS) game.phase = 'gameover';
}

function shoot() {
  const ct = alive('CT'), t = alive('T');
  if (!ct.length || !t.length) return;
  const ctWins = Math.random() < 0.5;
  const [killerId, killer] = pick(ctWins ? ct : t);
  const [, victim] = pick(ctWins ? t : ct);
  killer.state.round_totaldmg += victim.state.health;
  victim.state.health = 0; victim.match_stats.deaths++;
  killer.match_stats.kills++; killer.state.round_kills++;
  if (Math.random() < 0.4) killer.state.round_killhs++;
  killer.state.health = Math.max(1, killer.state.health - rnd(70));
  const helpers = (ctWins ? ct : t).filter(([id]) => id !== killerId);
  if (helpers.length && Math.random() < 0.4) pick(helpers)[1].match_stats.assists++;
  const gun = Object.values(killer.weapons).find((w) => w.state === 'active');
  if (gun && gun.ammo_clip) gun.ammo_clip = Math.max(0, gun.ammo_clip - 1 - rnd(6));
  game.observed = killerId; // "kameraman" ide na toho, kto zabil
}

function step() {
  game.timer -= TICK;
  Object.values(players).forEach((p) => (p.state.flashed = Math.max(0, p.state.flashed - 60)));

  if (game.phase === 'warmup') { if (game.timer <= 0) startRound(); return; }
  if (game.roundPhase === 'freezetime' && game.timer <= 0) { game.roundPhase = 'live'; game.timer = TIMES.live; return; }
  if (game.roundPhase === 'over') { if (game.timer <= 0 && game.phase !== 'gameover') startRound(); return; }

  // kolo beží
  walk();
  if (Math.random() < 0.22) shoot();
  if (Math.random() < 0.08) { // niekoho oslepí flash
    const a = [...alive('CT'), ...alive('T')]; if (a.length) pick(a)[1].state.flashed = 255;
  }
  if (game.roundPhase === 'live' && game.bomb !== 'planted' && alive('T').length && Math.random() < 0.04) {
    game.roundPhase = 'bomb'; game.bomb = 'planted'; game.timer = TIMES.bomb;
    console.log('  bomba položená');
  }

  if (game.bomb === 'planted') {
    if (!alive('CT').length) endRound('T');
    else if (!alive('T').length && Math.random() < 0.35) { game.bomb = 'defused'; endRound('CT'); }
    else if (game.timer <= 0) { game.bomb = 'exploded'; endRound('T'); }
  } else {
    if (!alive('T').length) endRound('CT');
    else if (!alive('CT').length) endRound('T');
    else if (game.timer <= 0) endRound('CT');
  }

  if (players[game.observed].state.health <= 0 || Math.random() < 0.05) {
    const a = [...alive('CT'), ...alive('T')];
    if (a.length) game.observed = pick(a)[0];
  }
}

function payload() {
  const obs = players[game.observed];
  const cdPhase = game.phase === 'warmup' ? 'warmup' : game.roundPhase;
  return {
    provider: { name: 'Counter-Strike 2', appid: 730, steamid: '76561198999999999', timestamp: Math.floor(Date.now() / 1000) },
    map: { mode: 'competitive', name: 'de_mirage', phase: game.phase, round: game.round,
           team_ct: { score: game.ct }, team_t: { score: game.t } },
    round: { phase: game.roundPhase === 'bomb' ? 'live' : game.roundPhase,
             ...(game.bomb ? { bomb: game.bomb } : {}), ...(game.winTeam ? { win_team: game.winTeam } : {}) },
    phase_countdowns: { phase: cdPhase, phase_ends_in: Math.max(0, game.timer).toFixed(1) },
    player: { steamid: game.observed, ...obs, pos: undefined },
    // CS2 posiela pozíciu ako text "x, y, z"
    allplayers: Object.fromEntries(Object.entries(players).map(([id, p]) => {
      const { pos, ...rest } = p;
      return [id, { ...rest, position: `${pos[0].toFixed(1)}, ${pos[1].toFixed(1)}, 0.0` }];
    })),
    auth: { token: TOKEN },
  };
}

async function send() {
  try {
    const res = await fetch(URL, { method: 'POST', body: JSON.stringify(payload()), headers: { 'Content-Type': 'application/json' } });
    if (res.status === 401) { console.log('Server odmietol token – skontroluj TOKEN.'); process.exit(1); }
  } catch {
    console.log('Server nebeží? Spusti najprv:  node server.js'); process.exit(1);
  }
}

(async () => {
  resetPositions();
console.log(`Simulujem zápas do ${WIN_ROUNDS} výhier na de_mirage…`);
  while (true) {
    step();
    await send();
    if (game.phase === 'gameover') break;
    await sleep(TICK * 1000);
  }
  // po konci ešte chvíľu posielame "gameover", ako to robí skutočná hra
  for (let i = 0; i < 20; i++) { await send(); await sleep(500); }
  console.log(`Koniec! ${game.ct}:${game.t}`);
})();
