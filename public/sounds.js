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
      comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
      master = ctx.createGain();
      master.connect(comp).connect(ctx.destination);
      // Reverb = konvolúcia s "odtlačkom" miestnosti. Odtlačok vyrobíme
      // z doznievajúceho šumu (2,8 s) – znie ako veľká hala.
      reverb = ctx.createConvolver();
      const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      reverb.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.35;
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
  const boom = (start, vol = 1, from = 150, to = 35, dur = 0.8) => tone('sine', from, start, dur, vol, to, 0.2, 0, 0.003);

  // Noty v Hz (A4 = 440). Každý poltón vyššie = krát 2^(1/12)
  const N = (semitonesFromA4) => 440 * Math.pow(2, semitonesFromA4 / 12);

  const SOUNDS = {
    // kill: úderný "klik" + kovový cink
    kill: () => { boom(0, 1, 200, 60, 0.18); noise(0, 0.07, 0.9, 3000, null, 'highpass', 0.1); tone('triangle', 1760, 0.01, 0.14, 0.45, null, 0.4); },
    // headshot: "ping" so zvonivým dozvukom
    headshot: () => { boom(0, 1, 220, 60, 0.2); tone('sine', 2093, 0, 0.7, 0.6, null, 0.9); tone('sine', 3136, 0.02, 0.55, 0.3, null, 0.9); noise(0, 0.06, 0.8, 5000, null, 'highpass', 0.2); },
    // bomba: hlboký úder, temný dron a pípanie ako v CS
    bomb: () => {
      boom(0, 1, 120, 30, 1.4); noise(0, 0.9, 0.35, 200, 60);
      tone('sawtooth', N(-33), 0, 2.2, 0.12, N(-34), 0.7, 0, 0.2);
      [0.15, 0.45, 0.75].forEach((t) => tone('square', 1760, t, 0.07, 0.12, null, 0.6));
    },
    // zneškodnené: rýchle stúpajúce arpeggio + "zhasnutie" basy
    defuse: () => { [0, 7, 12, 19, 24].forEach((s, i) => tone('triangle', N(s - 2), i * 0.06, 0.4, 0.35, null, 0.7)); noise(0, 0.5, 0.25, 800, 6000, 'bandpass'); },
    // výbuch: tlaková vlna, dlhý šum a rachot
    explode: () => {
      boom(0, 1, 90, 25, 2.2); noise(0, 2.6, 1, 4000, 60, 'lowpass', 0.8);
      noise(0.05, 1.2, 0.5, 900, 120); tone('sawtooth', 55, 0, 1.8, 0.2, 30, 0.6);
    },
    // výhra kola: úder + krátky supersaw akord
    round: () => { boom(0, 0.8); noise(0, 0.6, 0.3, 300, 5000, 'bandpass'); [0, 4, 7, 12].forEach((s) => supersaw(N(s - 9), 0.05, 0.9, 0.05)); },
    // clutch: filmové "BRAAAM" – hlboké rozladené píly s pomalým nástupom
    clutch: () => {
      boom(0, 1, 100, 28, 2); noise(0, 1.8, 0.3, 120, 2000, 'lowpass', 0.7);
      [-33, -26, -21].forEach((s) => supersaw(N(s), 0, 2.4, 0.11, 0.12, 1200));
      tone('sine', N(-45), 0, 2.4, 0.5, null, 0.3, 0, 0.1);
    },
    // vyhratý clutch: víťazný akord, ktorý vyletí hore
    clutchWin: () => {
      boom(0, 1); noise(0, 1, 0.4, 400, 8000, 'bandpass');
      [0, 4, 7, 11, 14].forEach((s, i) => tone('square', N(s + 3), i * 0.05, 0.25, 0.13, null, 0.6));
      [0, 4, 7, 12].forEach((s) => supersaw(N(s - 9), 0.25, 1.6, 0.06, 0.05));
    },
    // koniec zápasu: trojitý úder a veľká fanfára
    match: () => {
      [0, 0.25, 0.5].forEach((t) => { boom(t, 0.75, 160, 30, 0.9); noise(t, 0.25, 0.4, 2000, 300); });
      [[-9, 0], [-5, 0.25], [-2, 0.5]].forEach(([s, t]) => supersaw(N(s), t, 0.3, 0.045, 0.01));
      [0, 4, 7, 12, 16].forEach((s) => supersaw(N(s - 9), 0.75, 3, 0.04, 0.08, 3500));
      noise(0.75, 2.5, 0.35, 8000, 3000, 'highpass', 0.9);        // činel
      boom(0.75, 0.75, 120, 25, 2.5);
    },
    // prepnutie scény: "whoosh" + jemný úder
    scene: () => { noise(0, 0.6, 0.5, 300, 5000, 'bandpass', 0.6); boom(0.45, 0.5, 120, 40, 0.6); },
  };

  return {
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
        SOUNDS[name] && SOUNDS[name]();
      } catch (e) { /* prehliadač zvuk nedovolil – nevadí */ }
    },
  };
})();
