// =============================================================
//  Test servera s realistickými dátami z CS2 (GSI)
//  Spustenie:  node test-gsi.js
//
//  Spustí vlastný server na porte 3999 s dočasnými dátami
//  (tvoje zápasy v data/ sa nezmenia) a pošle mu správy presne
//  v tvare, v akom ich posiela CS2 – aj so zvláštnosťami hry.
// =============================================================
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const assert = require('assert');

const PORT = 3999;
const DATA = path.join(os.tmpdir(), `cs2-test-${Date.now()}.json`);
const URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- výroba hráčov a správ ako z CS2 ----------
const CT_IDS = ['76561198000000001', '76561198000000002', '76561198000000003', '76561198000000004', '76561198000000005'];
const T_IDS = ['76561198000000006', '76561198000000007', '76561198000000008', '76561198000000009', '76561198000000010'];
// Steam ID musia byť v úvodzovkách: ako číslo je väčšie než 2^53 a JavaScript by ho zaokrúhlil!
const NAMES = { '76561198000000001': 'Šimon', '76561198000000002': 'Peťo', '76561198000000003': 'Maťo', '76561198000000004': 'Kubo',
  '76561198000000005': '<b>Tomáš&"', '76561198000000006': 'Adam', '76561198000000007': 'Samo', '76561198000000008': 'BOT Filip',
  '76561198000000009': 'Dávid', '76561198000000010': 'Marek' };

const P = {};
function resetPlayers() {
  [...CT_IDS, ...T_IDS].forEach((id, i) => {
    P[id] = { name: NAMES[id], observer_slot: (i + 1) % 10, team: CT_IDS.includes(id) ? 'CT' : 'T',
      state: { health: 100, armor: 100, helmet: true, flashed: 0, smoked: 0, burning: 0, money: 800, round_kills: 0, round_killhs: 0, round_totaldmg: 0, equip_value: 1000 },
      match_stats: { kills: 0, assists: 0, deaths: 0, mvps: 0, score: 0 },
      weapons: { weapon_0: { name: 'weapon_knife', paintkit: 'default', type: 'Knife', state: 'holstered' },
        weapon_1: { name: 'weapon_ak47', paintkit: 'default', type: 'Rifle', ammo_clip: 30, ammo_clip_max: 30, ammo_reserve: 90, state: 'active' } },
      position: `${-1000 + i * 100}.00, ${-500 + i * 50}.00, 10.00`, forward: '0.71, 0.70, 0.00' };
  });
}
let map = { mode: 'competitive', name: 'de_mirage', phase: 'warmup', round: 0, team_ct: { score: 0, consecutive_round_losses: 0, timeouts_remaining: 1, matches_won_this_series: 0 },
  team_t: { score: 0, consecutive_round_losses: 0, timeouts_remaining: 1, matches_won_this_series: 0 }, num_matches_to_win_series: 0 };
let round = { phase: 'freezetime' };
let observed = CT_IDS[0];
let visible = null; // ak nie null, posielame iba týchto hráčov (odpojenie)

function payload(extra = {}) {
  const ids = visible || Object.keys(P);
  const all = {};
  for (const id of ids) all[id] = JSON.parse(JSON.stringify(P[id]));
  const obs = P[observed];
  return {
    provider: { name: 'Counter-Strike: Global Offensive', appid: 730, version: 14000, steamid: '76561198999999999', timestamp: Math.floor(Date.now() / 1000) },
    map: JSON.parse(JSON.stringify(map)),
    round: { ...round },
    player: obs ? { steamid: observed, clan: '', name: obs.name, observer_slot: obs.observer_slot, team: obs.team, activity: 'playing',
      state: obs.state, match_stats: obs.match_stats, weapons: obs.weapons, position: obs.position, forward: obs.forward }
      : { steamid: '76561198999999999', name: 'Kameraman', activity: 'playing' }, // voľná kamera
    allplayers: all,
    phase_countdowns: { phase: round.phase, phase_ends_in: '20.0' },
    previously: { map: { round: map.round } }, // CS2 posiela aj predošlé hodnoty
    added: {},
    auth: { token: 'turnaj-tajne-heslo' },
    ...extra,
  };
}

async function send(extra) {
  const res = await fetch(URL + '/gsi', { method: 'POST', body: JSON.stringify(payload(extra)) });
  assert.strictEqual(res.status, 200, 'server musí odpovedať 200');
  await sleep(15);
}
const state = async () => (await fetch(URL + '/api/state')).json();
const post = (p, b) => fetch(URL + p, { method: 'POST', body: JSON.stringify(b) });

function kill(killer, victim, hs = false) {
  P[killer].match_stats.kills++; P[killer].state.round_kills++;
  if (hs) P[killer].state.round_killhs++;
  P[victim].match_stats.deaths++; P[victim].state.health = 0;
}
function newRound() {
  round = { phase: 'freezetime' };
  for (const p of Object.values(P)) Object.assign(p.state, { health: 100, round_kills: 0, round_killhs: 0, round_totaldmg: 0 });
}
async function winRound(side, bomb) {
  if (side === 'CT') map.team_ct.score++; else map.team_t.score++;
  map.round++;
  round = { phase: 'over', win_team: side, ...(bomb ? { bomb } : {}) };
  await send();
}

// ---------- testy ----------
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(['OK  ', name]); } catch (e) { results.push(['CHYBA', name + ' – ' + e.message]); }
}

(async () => {
  // falošný Discord: zachytí, čo by program poslal do kanála
  const http = require('http');
  const discordGot = [];
  const fakeDiscord = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { discordGot.push(JSON.parse(b)); res.writeHead(204); res.end(); });
  }).listen(3997);
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { ...process.env, PORT, DATA_FILE: DATA, DISCORD_TEST: '1', AUTOPILOT_DELAY: '300' }, stdio: 'ignore' });
  await sleep(700);
  try {
    await post('/api/teams/save', { id: 'a', name: 'Tím A' });
    await post('/api/teams/save', { id: 'b', name: 'Tím B' });
    await post('/api/overlay', { ctTeam: 'a', tTeam: 'b', autoSwap: true });
    resetPlayers();

    await test('Nesprávny token server odmietne', async () => {
      const res = await fetch(URL + '/gsi', { method: 'POST', body: JSON.stringify({ ...payload(), auth: { token: 'zle' } }) });
      assert.strictEqual(res.status, 401);
    });

    await test('Rozcvička: killy sa nepočítajú do štatistík', async () => {
      round = { phase: 'live' };
      await send();
      kill(CT_IDS[0], T_IDS[0]); await send();
      const s = await state();
      assert.strictEqual(s.live.teamStats.A.kills, 0, 'v rozcvičke nemajú pribúdať killy tímu');
      assert.strictEqual(s.live.clutch, null, 'v rozcvičke nemá byť clutch');
    });

    await test('Autopilot: počas rozcvičky ukáže úvod', async () => {
      const s = await state();
      assert.strictEqual(s.scene.name, 'intro');
    });

    await test('Začiatok zápasu po rozcvičke vynuluje štatistiky', async () => {
      resetPlayers(); map.phase = 'live'; newRound(); await send();
      const s = await state();
      assert.strictEqual(s.live.history.length, 0);
      assert.strictEqual(s.live.teamStats.A.kills, 0);
    });

    await test('Autopilot: keď zápas začne, prepne na hru', async () => {
      assert.strictEqual((await state()).scene.name, 'none');
    });

    await test('Kill a smrť prídu v dvoch rôznych správach – kill feed aj tak vie obeť', async () => {
      round = { phase: 'live' }; await send();
      P[CT_IDS[0]].match_stats.kills++; P[CT_IDS[0]].state.round_kills++; P[CT_IDS[0]].state.round_killhs++;
      await send();                                         // prvá správa: iba kill
      P[T_IDS[1]].match_stats.deaths++; P[T_IDS[1]].state.health = 0;
      await send();                                         // druhá správa: smrť
      const s = await state();
      const k = s.live.feed.find((f) => f.type === 'kill');
      assert.ok(k, 'chýba kill vo feede');
      assert.strictEqual(k.victim, 'Samo', `obeť má byť Samo, je "${k.victim}"`);
      assert.strictEqual(k.hs, true, 'mal to byť headshot');
    });

    await test('Pozícia z textu "x, y, z" sa zmení na čísla pre radar', async () => {
      const s = await state();
      assert.deepStrictEqual(s.live.players[CT_IDS[0]].pos, [-1000, -500]);
    });

    await test('Odpojený hráč zmizne a nepočíta sa ako živý', async () => {
      visible = Object.keys(P).filter((id) => id !== T_IDS[4]); await send();
      const s = await state();
      assert.ok(!s.live.players[T_IDS[4]], 'odpojený hráč ostal v zozname');
      visible = null;
    });

    await test('Odpojený hráč sa vráti (kvôli ďalším testom)', async () => {
      await send();
      assert.ok((await state()).live.players[T_IDS[4]]);
    });

    await test('Clutch: posledný CT proti dvom T sa ukáže', async () => {
      kill(T_IDS[0], CT_IDS[1]); kill(T_IDS[0], CT_IDS[2]); kill(T_IDS[2], CT_IDS[3]); kill(T_IDS[3], CT_IDS[4]);
      kill(CT_IDS[0], T_IDS[2]);
      await send();
      const s = await state();
      assert.ok(s.live.clutch, 'clutch sa neobjavil');
      assert.strictEqual(s.live.clutch.id, CT_IDS[0]);
      assert.strictEqual(s.live.clutch.vs, 3, `má byť 1v3 (Adam, Dávid, Marek), je 1v${s.live.clutch.vs}`);
    });

    await test('Výhra kola bombou: správny dôvod a vyhratý clutch', async () => {
      P[CT_IDS[0]].state.round_totaldmg = 287;
      round = { phase: 'live', bomb: 'defused' }; await send();
      await winRound('CT', 'defused');
      const s = await state();
      assert.strictEqual(s.live.history.length, 1);
      assert.strictEqual(s.live.history[0].reason, 'Bomba zneškodnená');
      assert.strictEqual(s.live.lastRound.clutch.result, 'won');
      assert.strictEqual(s.live.teamStats.A.clutchesWon, 1);
      assert.strictEqual(s.live.teamStats.A.pistolWins, 1, 'prvé kolo je pištoľové');
    });

    await test('Voľná kamera (divák nikoho nesleduje) server nezhodí', async () => {
      observed = 'nikto'; await send(); observed = CT_IDS[0];
      const s = await state();
      assert.ok(s.live.map, 'stav zmizol');
    });

    // dohráme do polčasu: 11 kôl, spolu 12
    for (let r = 0; r < 11; r++) { newRound(); await send(); round = { phase: 'live' }; await send(); await winRound(r % 2 ? 'CT' : 'T'); }

    await test('Polčas: hráči prejdú na druhú stranu a program to spozná', async () => {
      map.phase = 'intermission'; await send();
      for (const p of Object.values(P)) p.team = p.team === 'CT' ? 'T' : 'CT';     // výmena strán
      map.phase = 'live'; newRound(); await send();
      const s = await state();
      assert.strictEqual(s.overlay.ctTeam, 'b', 'po polčase má byť na CT Tím B');
      assert.strictEqual(s.live.sideA, 'T', 'tím A má byť teraz na T');
    });

    await test('Po polčase sa kill tímu A (teraz na T) počíta tímu A', async () => {
      const before = (await state()).live.teamStats.A.kills;
      round = { phase: 'live' }; await send();
      kill(CT_IDS[1], T_IDS[1]); await send();       // CT_IDS sú tím A, teraz hrajú za T
      const s = await state();
      assert.strictEqual(s.live.teamStats.A.kills, before + 1);
    });

    await test('ACE: 5 killov v jednom kole sa oznámi', async () => {
      newRound(); await send(); round = { phase: 'live' }; await send();
      for (const v of CT_IDS) kill(T_IDS[3], v);
      await send();
      const mk = (await state()).live.multikill;
      assert.ok(mk && mk.n === 5, `multikill: ${JSON.stringify(mk)}`);
      assert.strictEqual(mk.id, T_IDS[3]);
    });

    await test('Reštart zápasu (mp_restartgame) začne nový zápas', async () => {
      map.team_ct.score = 0; map.team_t.score = 0; map.round = 0; newRound(); await send();
      const s = await state();
      assert.strictEqual(s.live.history.length, 0, 'história kôl mala začať odznova');
    });

    await test('Discord: neplatnú adresu webhooku server neuloží', async () => {
      await post('/api/discord', { url: 'https://zly-web.sk/api/webhooks/1/x' });
      assert.strictEqual((await state()).discord.set, false);
    });
    await post('/api/discord', { url: 'http://127.0.0.1:3997/hook' });
    await post('/api/bracket/create', { participants: ['Tím A', 'Tím B'] });
    // po reštarte hrá Tím B na CT (po polčase sa vymenili): headshot a damage pre štatistiky hráča
    round = { phase: 'live' }; await send();
    kill(CT_IDS[0], T_IDS[0], true); P[CT_IDS[0]].state.round_totaldmg = 100; await send();

    await test('Koniec zápasu sa uloží iba raz', async () => {
      map.team_ct.score = 13; map.team_t.score = 7; map.round = 20; map.phase = 'gameover';
      for (let i = 0; i < 5; i++) await send();
      const s = await state();
      assert.strictEqual(s.matches.length, 1, `uložené ${s.matches.length}×`);
    });

    // ---------- heslo pre ovládanie z iného zariadenia ----------
    const lan = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal);
    if (lan) {
      const REMOTE = `http://${lan.address}:${PORT}`;
      const rpost = (p, b, pw) => fetch(REMOTE + p, { method: 'POST', body: JSON.stringify(b), headers: pw ? { 'X-Admin-Password': pw } : {} });

      await test('Iné zariadenie bez hesla nemôže nič meniť', async () => {
        assert.strictEqual((await rpost('/api/teams/save', { name: 'Hacker' })).status, 401);
        assert.ok(!(await state()).teams.some((t) => t.name === 'Hacker'));
      });
      await test('Iné zariadenie môže čítať stav (overlay) a posielať GSI', async () => {
        assert.strictEqual((await fetch(REMOTE + '/api/state')).status, 200);
        assert.strictEqual((await fetch(REMOTE + '/gsi', { method: 'POST', body: JSON.stringify(payload()) })).status, 200);
      });
      await test('Iné zariadenie si nemôže nastaviť vlastné heslo', async () => {
        assert.strictEqual((await rpost('/api/admin/password', { password: 'zlo' })).status, 403);
      });
      await test('Po nastavení hesla na tomto PC funguje iba správne heslo', async () => {
        await post('/api/admin/password', { password: 'tajne123' });
        assert.strictEqual((await rpost('/api/teams/save', { name: 'Zle' }, 'zle-heslo')).status, 401);
        assert.strictEqual((await rpost('/api/teams/save', { name: 'Dobre' }, 'tajne123')).status, 200);
      });
      await test('Hash hesla sa neposiela do prehliadača', async () => {
        const txt = await (await fetch(URL + '/api/state')).text();
        assert.ok(!txt.includes('salt') && !txt.includes('tajne123'));
      });
    } else results.push(['--  ', 'Testy hesla preskočené (počítač nemá sieťovú adresu)']);

    await test('Autopilot: po konci zápasu ukáže tabuľku', async () => {
      await sleep(500);
      assert.strictEqual((await state()).scene.name, 'leaderboard');
    });
    await test('Zápas uloží priebeh kôl a názvy tímov', async () => {
      const m = (await state()).matches[0];
      assert.ok(Array.isArray(m.history), 'chýba priebeh kôl');
      assert.strictEqual(m.teams.CT, 'Tím B');
    });
    await test('Rating hráčov sa vypočíta (1,00 = priemer)', async () => {
      const row = (await state()).leaderboard.find((r) => r.steamid === CT_IDS[0]);
      assert.ok(row.rating > 0 && row.rating < 5, `rating ${row.rating}`);
    });
    await test('Export výsledkov: HTML stránka s tímami a bezpečnými menami', async () => {
      const res = await fetch(URL + '/export');
      const html = await res.text();
      assert.ok(res.headers.get('content-disposition').includes('turnaj-vysledky.html'));
      assert.ok(html.includes('Tímy') || html.includes('Tím B'), 'chýbajú tímy');
      assert.ok(html.includes('&lt;b&gt;Tomáš') && !html.includes('<b>Tomáš&'), 'meno s HTML nie je ošetrené');
    });

    await test('Zápas uloží osobné štatistiky (headshoty, damage) pre HS % a ADR', async () => {
      const s = await state();
      const me = s.matches[0].players.find((p) => p.steamid === CT_IDS[0]);
      assert.ok(me.hs >= 1, `headshoty: ${me.hs}`);
      assert.strictEqual(me.rounds, 20);
      const row = s.leaderboard.find((r) => r.steamid === CT_IDS[0]);
      assert.ok(row.hsPct > 0 && row.adr > 0, `HS% ${row.hsPct}, ADR ${row.adr}`);
    });
    await test('Ocenenia turnaja sa vypočítajú', async () => {
      const s = await state();
      assert.ok(s.awards.find((a) => a.key === 'mvp'), 'chýba MVP');
      assert.ok(s.awards.length >= 3, `iba ${s.awards.length} ocenení`);
    });
    await test('Pavúk: víťaz zápasu postúpil sám', async () => {
      const s = await state();
      assert.strictEqual(s.bracket.rounds[0][0].winner, 'Tím B');
    });
    await test('Discord dostal výsledok zápasu (a iba raz)', async () => {
      await sleep(300);
      assert.strictEqual(discordGot.length, 1, `správ: ${discordGot.length}`);
      const e = discordGot[0].embeds[0];
      assert.ok(e.title.includes('Tím B') && e.title.includes('13:7'), e.title);
      assert.ok(e.description.includes('postupuje'), 'chýba info o postupe v pavúkovi');
    });
    await test('Webhook sa neposiela do prehliadača', async () => {
      const txt = await (await fetch(URL + '/api/state')).text();
      assert.ok(!txt.includes('3997/hook'));
    });

    await test('Meno s HTML znakmi sa uloží presne (o bezpečné zobrazenie sa stará web)', async () => {
      const s = await state();
      assert.strictEqual(s.players[CT_IDS[4]].name, '<b>Tomáš&"');
    });
  } finally {
    srv.kill();
    fakeDiscord.close();
    try { fs.unlinkSync(DATA); } catch {}
  }
  console.log('');
  for (const [r, n] of results) console.log(`  ${r}  ${n}`);
  const bad = results.filter(([r]) => r !== 'OK  ').length;
  console.log(`\n  ${results.length - bad}/${results.length} testov prešlo\n`);
  process.exit(bad ? 1 : 0);
})();
