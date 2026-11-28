// =============================================================
//  Zvuky overlayu – vyrobené kódom cez Web Audio API
// =============================================================
//  Žiadne zvukové súbory: každý zvuk poskladáme z oscilátorov
//  (tón určitej výšky) a šumu (náhodné čísla = "šššš").
//
//  Základ: oscilátor -> zosilňovač (gain) -> reproduktory.
//  Hlasitosť (gain) meníme v čase – tak vznikne "obálka" zvuku:
//  rýchly nástup (attack) a postupné doznenie (decay), ako pri syntáku.
//
//  Vlastný zvuk: daj do public/zvuky súbor s rovnakým menom ako
//  udalosť (napr. bomb.mp3) a prehrá sa namiesto vyrobeného.
// =============================================================

const Sfx = (() => {
  let ctx = null, master = null, reverb = null;
  let volume = 0.6;
  let customFiles = [];

  // Signálová cesta (ako v štúdiu):
  //   zvuk -> master (kompresor) -> reproduktory
  //   zvuk -> reverb (dozvuk "haly") -> master
  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();      // "zlepí" hlasné vrstvy dokopy
      comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
      master = ctx.createGain();
      // Saturácia: krivka tanh "zaobľuje" vrcholy vlny -> pribudnú harmonické, zvuk je hustejší (ako zosilňovač)
      const sat = ctx.createWaveShaper(), curve = new Float32Array(2048);
      for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
      sat.curve = curve; sat.oversample = '4x';
      const post = ctx.createGain(); post.gain.value = 0.9;
      master.connect(sat).connect(comp).connect(post).connect(ctx.destination);
      // Reverb = konvolúcia s "odtlačkom" miestnosti. Odtlačok vyrobíme
      // z doznievajúceho šumu (2,8 s) – znie ako veľká hala.
      reverb = ctx.createConvolver();
      const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      reverb.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.45;
      reverb.connect(wet).connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    master.gain.value = volume;
    return ctx;
  }

  // výstup zvuku: priamo do mastera + kúsok do reverbu
  function out(node, rev = 0.5) {
    node.connect(master);
    if (rev) { const s = ctx.createGain(); s.gain.value = rev; node.connect(s).connect(reverb); }
  }

  // Jeden tón s obálkou (attack -> decay). detune = rozladenie v centoch
  function tone(type, freq, start, dur, vol = 1, slideTo = null, rev = 0.5, detune = 0, attack = 0.01) {
    const c = ac(), t = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); out(g, rev);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // "Supersaw": 5 rozladených pílovitých vĺn naraz = hrubý, široký zvuk ako v trance/trailroch
  function supersaw(freq, start, dur, vol = 0.1, attack = 0.02, cutoff = 2500) {
    const c = ac(), t = c.currentTime + start;
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(cutoff / 4, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); out(g, 0.6);
    for (const d of [-22, -11, 0, 11, 22]) {
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = d;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
  }

  // Šum cez filter – výbuchy, "whoosh", činely
  function noise(start, dur, vol = 1, from = 1000, to = null, type = 'lowpass', rev = 0.4) {
    const c = ac(), t = c.currentTime + start;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = type;
    f.frequency.setValueAtTime(from, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g); out(g, rev);
    src.start(t);
  }

  // Basový úder (ako kopák v hudbe): sínus, ktorý rýchlo spadne z vysokej na nízku výšku
  const boom = (start, vol = 1, from = 150, to = 35, dur = 0.8) => tone('sine', from, start, dur, vol, to, 0.25, 0, 0.002);

  // Kovový úder cez FM syntézu: modulátor rýchlo "rozkmitá" výšku nosného tónu.
  // Pomer frekvencií, ktorý nie je celé číslo (1.41), dáva neharmonický, kovový zvuk.
  function metal(freq, start, dur, vol = 0.5, ratio = 1.41, index = 900) {
    const c = ac(), t = c.currentTime + start;
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = freq; mod.frequency.value = freq * ratio;
    mg.gain.setValueAtTime(index, t); mg.gain.exponentialRampToValueAtTime(10, t + dur);
    mod.connect(mg).connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g); out(g, 0.7);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  // Riser: šum a tón, ktoré stúpajú – buduje napätie pred "dopadom"
  function riser(start, dur, vol = 0.4) {
    const c = ac(), t = c.currentTime + start;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.95); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g); out(g, 0.5); src.start(t);
    tone('sawtooth', 110, start, dur, vol * 0.25, 880, 0.5, 0, dur * 0.9);
  }

  // "Dopad": basový úder + kovový zvuk + krátky šum naraz = filmový hit
  function impact(start, vol = 1) {
    boom(start, vol, 180, 28, 2.2);
    metal(70, start, 2.2, 0.35 * vol, 1.41, 1200);
    noise(start, 0.35, 0.9 * vol, 6000, 200);
    noise(start, 2.5, 0.25 * vol, 1500, 60, 'lowpass', 1);
  }

  // Noty v Hz (A4 = 440). Každý poltón vyššie = krát 2^(1/12)
  const N = (semitonesFromA4) => 440 * Math.pow(2, semitonesFromA4 / 12);

  // Jemný "swoosh" – vzduch, ktorý prefiltrujeme z hlbokého do výšok a späť
  function swoosh(start, dur = 0.35, vol = 0.35, up = true) {
    const c = ac(), t = c.currentTime + start;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(up ? 400 : 3000, t); f.frequency.exponentialRampToValueAtTime(up ? 3000 : 400, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g); out(g, 0.35); src.start(t);
  }

  // Profil TURNAJ – ako na streamoch ESL/BLAST: zvuky iba ku grafike, nie k hre
  const PRO = {
    // panel vyjde (koniec kola, 1v1, clutch): swoosh + mäkký "tup"
    round: () => { swoosh(0, 0.3, 0.3); boom(0.22, 0.45, 110, 45, 0.35); tone('sine', 1320, 0.24, 0.12, 0.05, null, 0.4); },
    clutch: () => { swoosh(0, 0.3, 0.25); boom(0.25, 0.5, 90, 40, 0.6); tone('sine', N(-33), 0.25, 1.4, 0.12, null, 0.5, 0, 0.15); },
    clutchWin: () => { swoosh(0, 0.25, 0.25); boom(0.2, 0.55, 120, 45, 0.4); tone('sine', N(7), 0.22, 0.5, 0.06, null, 0.7); tone('sine', N(14), 0.26, 0.5, 0.04, null, 0.7); },
    // bomba – iba jemné zvýraznenie, že sa zmenila grafika (časovač)
    bomb: () => { boom(0, 0.4, 100, 45, 0.4); tone('sine', 880, 0, 0.08, 0.04, null, 0.3); },
    defuse: () => { swoosh(0, 0.25, 0.2, false); },
    explode: () => {},
    kill: () => {},
    headshot: () => {},
    // stinger pri prepnutí scény: nádych -> úder -> doznenie
    scene: () => { riser(0, 0.55, 0.22); boom(0.55, 0.8, 150, 32, 1.2); noise(0.55, 1.2, 0.18, 2500, 300, 'lowpass', 1); swoosh(0.6, 0.6, 0.15, false); },
    // koniec zápasu: väčší stinger s mäkkým akordom
    match: () => {
      riser(0, 0.9, 0.3); boom(0.9, 1, 160, 28, 2); noise(0.9, 2, 0.25, 3000, 200, 'lowpass', 1);
      [0, 7, 12, 16].forEach((st) => tone('sine', N(st - 9), 0.9, 2.6, 0.07, null, 0.9, 0, 0.3));
      supersaw(N(-21), 0.9, 2.6, 0.03, 0.4, 1200);
    },
  };

  const SOUNDS = {
    // kill: tvrdý úder + kovové cvaknutie
    kill: () => { boom(0, 1, 260, 50, 0.25); metal(1200, 0, 0.18, 0.35, 2.3, 2500); noise(0, 0.05, 1, 6000, null, 'highpass', 0.1); },
    // headshot: úder + zvonivý kov s dlhým dozvukom
    headshot: () => { boom(0, 1, 280, 50, 0.3); metal(1568, 0, 1.2, 0.5, 3.5, 1800); tone('sine', 3136, 0.01, 0.8, 0.25, null, 1); noise(0, 0.05, 1, 7000, null, 'highpass', 0.2); },
    // bomba: dopad, alarm a temný dron
    bomb: () => {
      impact(0, 0.9);
      supersaw(N(-38), 0.05, 2.6, 0.09, 0.3, 700);
      [0.2, 0.55, 0.9, 1.25].forEach((t) => { tone('square', 1760, t, 0.09, 0.22, null, 0.6); tone('square', 1760 * 1.5, t, 0.09, 0.08, null, 0.6); });
    },
    // zneškodnené: kovové "cvak" a úľava – stúpajúci akord
    defuse: () => {
      metal(900, 0, 0.3, 0.5, 2.1, 2000); boom(0, 0.8, 200, 50, 0.4);
      [0, 7, 12, 16, 19].forEach((s, i) => tone('triangle', N(s - 2), 0.08 + i * 0.07, 0.6, 0.35, null, 0.8));
      supersaw(N(-14), 0.4, 1.6, 0.06, 0.2, 3000);
    },
    // výbuch: obrovský dopad, praskanie a dlhý rachot
    explode: () => {
      impact(0, 1); boom(0.05, 1, 120, 20, 3);
      noise(0, 3.5, 1, 5000, 40, 'lowpass', 1);
      for (let i = 0; i < 12; i++) noise(0.1 + Math.random() * 1.2, 0.04, 0.6, 3000, null, 'bandpass', 0.6); // praskanie
    },
    // výhra kola: úder + široký akord
    round: () => { boom(0, 1, 200, 35, 0.9); metal(220, 0, 0.8, 0.2, 1.41, 600); [0, 4, 7, 12].forEach((s) => supersaw(N(s - 9), 0.02, 1.3, 0.07, 0.01, 4000)); },
    // clutch: riser a potom filmové "BRAAAM"
    clutch: () => {
      riser(0, 0.9, 0.5);
      impact(0.9, 1);
      [-33, -26, -21, -14].forEach((s) => supersaw(N(s), 0.9, 3, 0.1, 0.05, 1600));
      tone('sine', N(-45), 0.9, 3, 0.6, null, 0.3, 0, 0.02);
    },
    // vyhratý clutch: úder a víťazný akord, ktorý vyletí hore
    clutchWin: () => {
      impact(0, 0.8);
      [0, 4, 7, 11, 14, 19].forEach((s, i) => tone('square', N(s + 3), i * 0.05, 0.3, 0.14, null, 0.7));
      [0, 4, 7, 12].forEach((s) => supersaw(N(s - 9), 0.25, 2.2, 0.08, 0.03, 5000));
    },
    // koniec zápasu: riser, tri údery a veľká fanfára s činelom
    match: () => {
      riser(0, 1.2, 0.45);
      [1.2, 1.45, 1.7].forEach((t, i) => { boom(t, 1, 180, 30, 0.8); metal(110 * (i + 1), t, 0.6, 0.25); supersaw(N([-9, -5, -2][i]), t, 0.25, 0.08, 0.005, 5000); });
      impact(1.95, 1);
      [0, 4, 7, 12, 16].forEach((s) => supersaw(N(s - 9), 1.95, 3.5, 0.06, 0.05, 4500));
      noise(1.95, 3, 0.45, 9000, 3000, 'highpass', 1); // činel
    },
    // prepnutie scény: whoosh a jemný dopad
    scene: () => { riser(0, 0.5, 0.35); boom(0.5, 0.9, 160, 35, 0.8); metal(140, 0.5, 0.6, 0.2); },
  };

  let profile = 'pro';
  return {
    setProfile(p) { profile = p === 'epic' ? 'epic' : 'pro'; },
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); },
    setCustom(files) { customFiles = files || []; },
    names: Object.keys(SOUNDS),
    play(name) {
      try {
        // vlastný súbor má prednosť (napr. zvuky/bomb.mp3)
        const own = customFiles.find((f) => f.toLowerCase().replace(/\.\w+$/, '') === name.toLowerCase());
        if (own) {
          const a = new Audio('/zvuky/' + encodeURIComponent(own));
          a.volume = volume;
          a.play().catch(() => {});
          return;
        }
        const set = profile === 'epic' ? SOUNDS : PRO;
        set[name] && set[name]();
      } catch (e) { /* prehliadač zvuk nedovolil – nevadí */ }
    },
  };
})();
