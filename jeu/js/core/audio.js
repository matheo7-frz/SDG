// ============================================================
//  Audio : tous les sons sont synthétisés avec Web Audio
// ============================================================
(function () {
  const A = {
    ctx: null, master: null, musicBus: null, sfxBus: null, ready: false,
    listener: { x: 0, y: 0, z: 0, yaw: 0 },
    volumes: { master: 0.8, music: 0.5, sfx: 0.8 },
    loops: {},
    music: null,
    lastPlay: {},
  };
  G.Audio = A;

  A.init = function () {
    if (A.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    A.ctx = new AC();
    const c = A.ctx;
    A.master = c.createGain();
    // chaîne de sortie : coupe-bas → compresseur « colle » → léger relief → limiteur (pas de saturation)
    const hpf = c.createBiquadFilter(); hpf.type = 'highpass'; hpf.frequency.value = 25; hpf.Q.value = 0.7;
    A.comp = c.createDynamicsCompressor();
    A.comp.threshold.value = -22; A.comp.knee.value = 14; A.comp.ratio.value = 3;
    A.comp.attack.value = 0.004; A.comp.release.value = 0.18;
    const lowShelf = c.createBiquadFilter(); lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 110; lowShelf.gain.value = 3;
    const presence = c.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 3200; presence.Q.value = 0.8; presence.gain.value = 1.5;
    const harsh = c.createBiquadFilter(); harsh.type = 'peaking'; harsh.frequency.value = 6500; harsh.Q.value = 0.9; harsh.gain.value = -4;
    A.limiter = c.createDynamicsCompressor();
    A.limiter.threshold.value = -6; A.limiter.knee.value = 0; A.limiter.ratio.value = 20;
    A.limiter.attack.value = 0.0008; A.limiter.release.value = 0.09;
    A.master.connect(hpf); hpf.connect(A.comp); A.comp.connect(lowShelf); lowShelf.connect(presence); presence.connect(harsh); harsh.connect(A.limiter); A.limiter.connect(c.destination);
    A.musicBus = c.createGain(); A.musicBus.connect(A.master);
    A.sfxBus = c.createGain(); A.sfxBus.connect(A.master);
    // Réverbe simple (convolution générée)
    A.reverb = c.createConvolver();
    A.reverb.buffer = makeImpulse(2.6, 3);
    A.reverbSend = c.createGain(); A.reverbSend.gain.value = 0.35;
    A.reverbSend.connect(A.reverb); A.reverb.connect(A.sfxBus);
    // Buffers de bruit
    const len = c.sampleRate * 2;
    A.noise = c.createBuffer(1, len, c.sampleRate);
    const d = A.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    A.brown = c.createBuffer(1, len, c.sampleRate);
    const b = A.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; b[i] = last * 3.5; }
    A.applyVolumes();
    A.ready = true;
    setTimeout(() => A.buildBank(), 50);
    A.loadCustom();
  };

  // réverbe « extérieure » : réflexions précoces (bâtiments, relief) + queue diffuse qui s'assombrit
  function makeImpulse(dur, decay) {
    const c = A.ctx, rate = c.sampleRate, len = Math.floor(rate * dur);
    const buf = c.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        const k = 0.55 + 0.42 * x; // le filtre se ferme avec le temps (les aigus meurent en premier)
        lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
        d[i] = lp * 2.2 * Math.pow(1 - x, decay) * Math.min(1, i / (rate * 0.012));
      }
      // réflexions discrètes
      const taps = ch ? [0.019, 0.037, 0.061, 0.089, 0.13] : [0.023, 0.043, 0.071, 0.103, 0.15];
      taps.forEach((tm, j) => { const p = Math.floor(tm * rate); for (let q = 0; q < 40 && p + q < len; q++) d[p + q] += (Math.random() * 2 - 1) * 0.5 * Math.pow(0.72, j) * (1 - q / 40); });
    }
    return buf;
  }

  A.resume = function () {
    if (!A.ctx) A.init();
    if (A.ctx && A.ctx.state !== 'running') A.ctx.resume();
  };

  A.setVolumes = function (m, mu, s) {
    A.volumes.master = m; A.volumes.music = mu; A.volumes.sfx = s;
    A.applyVolumes();
  };
  A.applyVolumes = function () {
    if (!A.ctx) return;
    A.master.gain.value = A.volumes.master;
    A.musicBus.gain.value = A.volumes.music * 0.55;
    A.sfxBus.gain.value = A.volumes.sfx;
  };

  A.setListener = function (x, y, z, yaw) {
    A.listener.x = x; A.listener.y = y; A.listener.z = z; A.listener.yaw = yaw;
  };

  // Calcule gain / pan / filtre pour une position 3D
  function spatial(pos, ref, maxD) {
    if (!pos) return { g: 1, pan: 0, lp: 20000, d: 0 };
    const L = A.listener;
    const dx = pos[0] - L.x, dy = pos[1] - L.y, dz = pos[2] - L.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > maxD) return null;
    let g = ref / (ref + Math.max(0, d - ref) * 1.0);
    g *= 1 - Math.pow(d / maxD, 2);
    // repère de l'auditeur : yaw = rotation autour de Y, avant = -Z
    const sin = Math.sin(L.yaw), cos = Math.cos(L.yaw);
    const rx = dx * cos - dz * sin; // droite
    const pan = d > 0.5 ? Math.max(-0.85, Math.min(0.85, rx / Math.max(d, 1))) : 0;
    const lp = Math.max(900, 20000 - d * 70);
    return { g, pan, lp, d };
  }

  // Chaîne de sortie : [filtre] -> panoramique -> gain -> bus
  function out(opts, ref, maxD) {
    const c = A.ctx;
    const sp = spatial(opts.pos, ref || 12, maxD || 200);
    if (!sp) return null;
    const g = c.createGain();
    g.gain.value = (opts.vol == null ? 1 : opts.vol) * sp.g;
    let node = g;
    if (sp.pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner(); p.pan.value = sp.pan; g.connect(p); node = p;
    }
    if (sp.lp < 19000) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.lp; node.connect(f); node = f;
    }
    node.connect(A.sfxBus);
    if (opts.reverb) { const s = c.createGain(); s.gain.value = opts.reverb; node.connect(s); s.connect(A.reverbSend); }
    return { input: g, sp };
  }

  // ---------- primitives ----------
  function noiseSrc(t, dur, brown) {
    const c = A.ctx, s = c.createBufferSource();
    s.buffer = brown ? A.brown : A.noise;
    s.loop = true;
    s.loopStart = Math.random() * 1.5;
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return s;
  }
  function env(t, a, hold, rel, peak) {
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (hold > 0) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    return g;
  }
  function filt(type, f, q) {
    const n = A.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; return n;
  }
  function osc(type, f, t, dur) {
    const o = A.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }

  // bruit filtré avec enveloppe
  function burst(dest, t, o) {
    const n = noiseSrc(t, o.a + o.h + o.r, o.brown);
    const f = filt(o.type || 'bandpass', o.f || 1000, o.q == null ? 1 : o.q);
    if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, t + o.a + o.h + o.r);
    const e = env(t, o.a, o.h, o.r, o.v);
    chain(n, f, e, dest);
  }
  // oscillateur avec glissando et enveloppe
  function tone(dest, t, o) {
    const dur = o.a + o.h + o.r;
    const s = osc(o.type || 'sine', o.f, t, dur);
    if (o.fEnd) s.frequency.exponentialRampToValueAtTime(o.fEnd, t + (o.glide || dur));
    if (o.detune) s.detune.value = o.detune;
    const e = env(t, o.a, o.h, o.r, o.v);
    if (o.lp) { const f = filt('lowpass', o.lp, o.q || 0.7); chain(s, f, e, dest); }
    else chain(s, e, dest);
  }

  // ---------- catalogue des sons ----------
  const S = {};
  // Armes
  S.ar = (d, t, o) => {
    burst(d, t, { f: 2200, q: 0.7, a: 0.001, h: 0.02, r: 0.13, v: 1.0, fEnd: 700 });
    burst(d, t, { type: 'lowpass', f: 900, a: 0.001, h: 0.01, r: 0.2, v: 0.8, brown: true });
    tone(d, t, { f: 140, fEnd: 45, a: 0.001, h: 0.01, r: 0.12, v: 0.9 });
    burst(d, t, { type: 'highpass', f: 5000, a: 0.0005, h: 0, r: 0.03, v: 0.5 });
  };
  S.burst = (d, t, o) => S.ar(d, t, o);
  S.smg = (d, t, o) => {
    burst(d, t, { f: 2800, q: 0.9, a: 0.001, h: 0.01, r: 0.07, v: 0.8, fEnd: 1200 });
    tone(d, t, { f: 180, fEnd: 70, a: 0.001, h: 0, r: 0.06, v: 0.6 });
    burst(d, t, { type: 'highpass', f: 6000, a: 0.0005, h: 0, r: 0.02, v: 0.4 });
  };
  S.silenced = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 900, q: 1.2, a: 0.001, h: 0.005, r: 0.06, v: 0.5, fEnd: 400 });
    burst(d, t, { type: 'highpass', f: 5000, a: 0.0005, h: 0, r: 0.02, v: 0.25 });
    tone(d, t + 0.02, { f: 2200, fEnd: 1500, a: 0.001, h: 0, r: 0.03, v: 0.06, type: 'square' });
  };
  S.pistol = (d, t, o) => {
    burst(d, t, { f: 1700, q: 0.8, a: 0.001, h: 0.01, r: 0.12, v: 0.9, fEnd: 600 });
    tone(d, t, { f: 220, fEnd: 60, a: 0.001, h: 0, r: 0.09, v: 0.7 });
    burst(d, t, { type: 'highpass', f: 4000, a: 0.0005, h: 0, r: 0.025, v: 0.5 });
  };
  S.revolver = (d, t, o) => {
    burst(d, t, { f: 1200, q: 0.6, a: 0.001, h: 0.03, r: 0.3, v: 1.1, fEnd: 400 });
    tone(d, t, { f: 110, fEnd: 40, a: 0.001, h: 0.02, r: 0.2, v: 1 });
  };
  S.pump = (d, t, o) => {
    burst(d, t, { type: 'lowpass', f: 2600, a: 0.001, h: 0.04, r: 0.35, v: 1.2, fEnd: 300 });
    burst(d, t, { f: 900, q: 0.6, a: 0.001, h: 0.02, r: 0.25, v: 0.8, brown: true });
    tone(d, t, { f: 95, fEnd: 35, a: 0.001, h: 0.03, r: 0.3, v: 1.1 });
    if (!o.noRack) {
      burst(d, t + 0.42, { type: 'bandpass', f: 1800, q: 3, a: 0.002, h: 0.01, r: 0.05, v: 0.45 });
      burst(d, t + 0.58, { type: 'bandpass', f: 1400, q: 3, a: 0.002, h: 0.01, r: 0.06, v: 0.5 });
    }
  };
  S.tactical = (d, t, o) => {
    burst(d, t, { type: 'lowpass', f: 3000, a: 0.001, h: 0.03, r: 0.22, v: 1.0, fEnd: 400 });
    tone(d, t, { f: 110, fEnd: 45, a: 0.001, h: 0.02, r: 0.2, v: 0.9 });
  };
  S.sniper = (d, t, o) => {
    burst(d, t, { type: 'highpass', f: 1500, a: 0.0005, h: 0.01, r: 0.08, v: 1.2 });
    burst(d, t, { type: 'lowpass', f: 3000, a: 0.001, h: 0.05, r: 0.9, v: 1.3, fEnd: 200 });
    tone(d, t, { f: 80, fEnd: 30, a: 0.001, h: 0.05, r: 0.5, v: 1.2 });
    burst(d, t + 0.25, { type: 'lowpass', f: 800, a: 0.05, h: 0.1, r: 1.2, v: 0.35, brown: true });
    if (!o.noRack) {
      burst(d, t + 0.7, { type: 'bandpass', f: 2200, q: 4, a: 0.002, h: 0.01, r: 0.04, v: 0.35 });
      burst(d, t + 0.9, { type: 'bandpass', f: 1600, q: 4, a: 0.002, h: 0.01, r: 0.05, v: 0.35 });
    }
  };
  S.minigun = (d, t, o) => {
    burst(d, t, { f: 2000, q: 0.8, a: 0.001, h: 0.005, r: 0.05, v: 0.7, fEnd: 900 });
    tone(d, t, { f: 150, fEnd: 60, a: 0.001, h: 0, r: 0.04, v: 0.5 });
  };
  S.rocket = (d, t, o) => {
    burst(d, t, { type: 'bandpass', f: 400, q: 0.8, a: 0.01, h: 0.1, r: 0.8, v: 1.0, fEnd: 2500 });
    tone(d, t, { f: 90, fEnd: 40, a: 0.001, h: 0.05, r: 0.3, v: 1 });
  };
  S.grenade_launcher = (d, t) => {
    tone(d, t, { f: 180, fEnd: 60, a: 0.001, h: 0.02, r: 0.2, v: 1 });
    burst(d, t, { type: 'lowpass', f: 1200, a: 0.001, h: 0.02, r: 0.2, v: 0.7 });
  };
  S.explosion = (d, t, o) => {
    burst(d, t, { type: 'lowpass', f: 3000, a: 0.002, h: 0.08, r: 1.8, v: 1.6, fEnd: 120, brown: true });
    burst(d, t, { type: 'lowpass', f: 6000, a: 0.001, h: 0.02, r: 0.4, v: 1.0, fEnd: 500 });
    tone(d, t, { f: 70, fEnd: 22, a: 0.002, h: 0.1, r: 1.2, v: 1.6 });
    for (let i = 0; i < 6; i++) burst(d, t + 0.1 + Math.random() * 0.6, { type: 'highpass', f: 3000, a: 0.001, h: 0, r: 0.03, v: 0.25 });
  };
  S.empty = (d, t) => burst(d, t, { type: 'bandpass', f: 3000, q: 5, a: 0.001, h: 0, r: 0.04, v: 0.5 });
  S.reload = (d, t, o) => {
    burst(d, t, { type: 'bandpass', f: 1200, q: 4, a: 0.002, h: 0.01, r: 0.05, v: 0.4 });
    burst(d, t + 0.25, { type: 'bandpass', f: 2400, q: 5, a: 0.002, h: 0.01, r: 0.04, v: 0.45 });
  };
  S.reload_end = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 1800, q: 5, a: 0.002, h: 0.005, r: 0.04, v: 0.5 });
    burst(d, t + 0.08, { type: 'bandpass', f: 1300, q: 5, a: 0.002, h: 0.005, r: 0.05, v: 0.5 });
  };
  S.shell = (d, t) => burst(d, t, { type: 'bandpass', f: 1500, q: 3, a: 0.002, h: 0.01, r: 0.06, v: 0.45 });
  S.equip = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 1000, q: 2, a: 0.005, h: 0.02, r: 0.08, v: 0.35 });
    burst(d, t + 0.07, { type: 'bandpass', f: 2600, q: 5, a: 0.002, h: 0.005, r: 0.04, v: 0.35 });
  };
  S.whiz = (d, t) => burst(d, t, { type: 'bandpass', f: 3500, q: 2, a: 0.02, h: 0.02, r: 0.08, v: 0.35, fEnd: 1500 });
  S.impact = (d, t, o) => {
    const f = o.mat === 'metal' ? 3500 : o.mat === 'stone' ? 2200 : o.mat === 'wood' ? 900 : 1400;
    burst(d, t, { type: 'bandpass', f, q: 2, a: 0.001, h: 0, r: 0.07, v: 0.5 });
    if (o.mat === 'metal') tone(d, t, { f: 1900 + Math.random() * 600, a: 0.001, h: 0, r: 0.15, v: 0.15 });
  };

  // Joueur / mouvement
  S.step = (d, t, o) => {
    const m = o.surface || 'grass';
    if (m === 'wood') { burst(d, t, { type: 'bandpass', f: 500, q: 1.5, a: 0.002, h: 0.01, r: 0.08, v: 0.5 }); tone(d, t, { f: 160, fEnd: 90, a: 0.001, h: 0, r: 0.06, v: 0.25 }); }
    else if (m === 'metal') { burst(d, t, { type: 'bandpass', f: 2500, q: 3, a: 0.001, h: 0, r: 0.08, v: 0.35 }); tone(d, t, { f: 700 + Math.random() * 200, a: 0.001, h: 0, r: 0.1, v: 0.06 }); }
    else if (m === 'stone') burst(d, t, { type: 'bandpass', f: 1800, q: 1.2, a: 0.001, h: 0, r: 0.05, v: 0.45 });
    else if (m === 'water') burst(d, t, { type: 'bandpass', f: 900, q: 0.8, a: 0.01, h: 0.03, r: 0.15, v: 0.5, fEnd: 400 });
    else if (m === 'sand') burst(d, t, { type: 'highpass', f: 2500, a: 0.01, h: 0.02, r: 0.08, v: 0.3 });
    else if (m === 'snow') burst(d, t, { type: 'bandpass', f: 1200, q: 0.6, a: 0.01, h: 0.03, r: 0.1, v: 0.35 });
    else burst(d, t, { type: 'bandpass', f: 1100 + Math.random() * 300, q: 0.9, a: 0.004, h: 0.01, r: 0.07, v: 0.35 });
  };
  S.jump = (d, t) => burst(d, t, { type: 'bandpass', f: 700, q: 0.7, a: 0.005, h: 0.02, r: 0.1, v: 0.3 });
  S.land = (d, t, o) => {
    burst(d, t, { type: 'lowpass', f: 600, a: 0.002, h: 0.02, r: 0.15, v: 0.6 * (o.v || 1) });
    tone(d, t, { f: 90, fEnd: 50, a: 0.001, h: 0, r: 0.1, v: 0.4 * (o.v || 1) });
  };
  S.splash = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 1200, q: 0.5, a: 0.01, h: 0.1, r: 0.6, v: 0.8, fEnd: 300 });
    burst(d, t + 0.05, { type: 'highpass', f: 3000, a: 0.02, h: 0.05, r: 0.4, v: 0.3 });
  };
  S.glider_open = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 600, q: 0.8, a: 0.01, h: 0.05, r: 0.25, v: 0.8, fEnd: 1500 });
    burst(d, t + 0.1, { type: 'lowpass', f: 400, a: 0.005, h: 0.02, r: 0.2, v: 0.6 });
  };
  S.hurt = (d, t) => {
    tone(d, t, { f: 120, fEnd: 60, a: 0.002, h: 0.02, r: 0.15, v: 0.7 });
    burst(d, t, { type: 'lowpass', f: 700, a: 0.002, h: 0.02, r: 0.12, v: 0.5 });
  };
  S.fall_damage = (d, t) => { S.hurt(d, t); S.land(d, t, { v: 1.2 }); };
  S.heartbeat = (d, t) => {
    tone(d, t, { f: 62, fEnd: 40, a: 0.005, h: 0.02, r: 0.12, v: 0.55 });
    tone(d, t + 0.2, { f: 58, fEnd: 38, a: 0.005, h: 0.02, r: 0.14, v: 0.4 });
  };

  // Récolte / construction
  S.swing = (d, t) => burst(d, t, { type: 'bandpass', f: 800, q: 1.2, a: 0.03, h: 0.02, r: 0.1, v: 0.35, fEnd: 2200 });
  S.hit_wood = (d, t, o) => {
    tone(d, t, { f: 240, fEnd: 110, a: 0.001, h: 0.01, r: 0.12, v: 0.8, type: 'triangle' });
    burst(d, t, { type: 'bandpass', f: 700, q: 1.5, a: 0.001, h: 0.01, r: 0.1, v: 0.7 });
  };
  S.hit_stone = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 2600, q: 1.5, a: 0.001, h: 0, r: 0.09, v: 0.8 });
    tone(d, t, { f: 820, fEnd: 600, a: 0.001, h: 0, r: 0.08, v: 0.3, type: 'triangle' });
    burst(d, t, { type: 'lowpass', f: 500, a: 0.001, h: 0, r: 0.08, v: 0.5 });
  };
  S.hit_metal = (d, t) => {
    const base = 480 + Math.random() * 80;
    [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(d, t, { f: base * m, a: 0.001, h: 0, r: 0.5 / (i + 1), v: 0.28 / (i + 1) }));
    burst(d, t, { type: 'highpass', f: 3000, a: 0.001, h: 0, r: 0.05, v: 0.4 });
  };
  S.weakspot = (d, t) => {
    tone(d, t, { f: 1760, a: 0.001, h: 0.02, r: 0.25, v: 0.35 });
    tone(d, t + 0.03, { f: 2637, a: 0.001, h: 0.02, r: 0.3, v: 0.3 });
  };
  S.build = (d, t, o) => {
    const m = o.mat || 'wood';
    if (m === 'wood') { tone(d, t, { f: 200, fEnd: 120, a: 0.002, h: 0.01, r: 0.12, v: 0.6, type: 'triangle' }); burst(d, t, { type: 'bandpass', f: 900, q: 1.2, a: 0.002, h: 0.02, r: 0.12, v: 0.5 }); }
    else if (m === 'stone') { burst(d, t, { type: 'lowpass', f: 1400, a: 0.002, h: 0.03, r: 0.18, v: 0.8 }); tone(d, t, { f: 110, fEnd: 70, a: 0.002, h: 0.02, r: 0.12, v: 0.6 }); }
    else { S.hit_metal(d, t); burst(d, t, { type: 'lowpass', f: 900, a: 0.002, h: 0.02, r: 0.12, v: 0.5 }); }
    burst(d, t, { type: 'highpass', f: 5000, a: 0.005, h: 0.02, r: 0.2, v: 0.12 });
  };
  S.build_fail = (d, t) => tone(d, t, { f: 180, a: 0.005, h: 0.05, r: 0.08, v: 0.3, type: 'square', lp: 800 });
  S.edit = (d, t) => { tone(d, t, { f: 900, a: 0.002, h: 0.01, r: 0.06, v: 0.2, type: 'triangle' }); };
  S.edit_confirm = (d, t) => { S.build(d, t, { mat: 'wood' }); tone(d, t, { f: 1200, a: 0.002, h: 0.02, r: 0.1, v: 0.2 }); };
  S.destroy = (d, t, o) => {
    const m = o.mat || 'wood';
    burst(d, t, { type: 'lowpass', f: m === 'metal' ? 3000 : m === 'stone' ? 1800 : 1200, a: 0.002, h: 0.08, r: 0.6, v: 1.0, fEnd: 200 });
    for (let i = 0; i < 5; i++) burst(d, t + Math.random() * 0.3, { type: 'bandpass', f: m === 'wood' ? 600 + Math.random() * 500 : 1500 + Math.random() * 1500, q: 2, a: 0.001, h: 0, r: 0.06, v: 0.4 });
    if (m === 'metal') S.hit_metal(d, t);
  };
  S.glass = (d, t) => {
    for (let i = 0; i < 9; i++) tone(d, t + Math.random() * 0.25, { f: 2500 + Math.random() * 4000, a: 0.001, h: 0, r: 0.15 + Math.random() * 0.2, v: 0.12 });
    burst(d, t, { type: 'highpass', f: 4000, a: 0.001, h: 0.03, r: 0.3, v: 0.6 });
  };

  // Loot
  S.chest_open = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 500, q: 1, a: 0.02, h: 0.05, r: 0.3, v: 0.6, fEnd: 1400 });
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(d, t + 0.05 + i * 0.045, { f: 880 * Math.pow(2, n / 12), a: 0.002, h: 0.02, r: 0.35, v: 0.18, type: 'triangle' }));
    burst(d, t + 0.1, { type: 'highpass', f: 6000, a: 0.05, h: 0.2, r: 0.6, v: 0.25 });
  };
  S.ammo_open = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 900, q: 2, a: 0.005, h: 0.02, r: 0.1, v: 0.6 });
    burst(d, t + 0.12, { type: 'bandpass', f: 1600, q: 3, a: 0.003, h: 0.01, r: 0.08, v: 0.5 });
  };
  S.pickup = (d, t) => {
    tone(d, t, { f: 660, a: 0.002, h: 0.02, r: 0.08, v: 0.25, type: 'triangle' });
    tone(d, t + 0.06, { f: 990, a: 0.002, h: 0.02, r: 0.12, v: 0.25, type: 'triangle' });
    burst(d, t, { type: 'bandpass', f: 1200, q: 2, a: 0.005, h: 0.02, r: 0.08, v: 0.3 });
  };
  S.pickup_ammo = (d, t) => { burst(d, t, { type: 'bandpass', f: 2200, q: 4, a: 0.002, h: 0.01, r: 0.05, v: 0.4 }); burst(d, t + 0.05, { type: 'bandpass', f: 2800, q: 4, a: 0.002, h: 0.01, r: 0.05, v: 0.3 }); };
  S.pickup_mats = (d, t) => { tone(d, t, { f: 520, a: 0.002, h: 0.01, r: 0.08, v: 0.2, type: 'triangle' }); tone(d, t + 0.05, { f: 780, a: 0.002, h: 0.01, r: 0.1, v: 0.2, type: 'triangle' }); };
  S.drop = (d, t) => burst(d, t, { type: 'bandpass', f: 700, q: 1, a: 0.005, h: 0.02, r: 0.1, v: 0.4 });

  // Soins
  S.bandage = (d, t) => { for (let i = 0; i < 6; i++) burst(d, t + i * 0.45, { type: 'bandpass', f: 2500, q: 0.8, a: 0.05, h: 0.1, r: 0.15, v: 0.25 }); };
  S.medkit = (d, t) => { for (let i = 0; i < 10; i++) burst(d, t + i * 0.8, { type: 'bandpass', f: 1800 + (i % 2) * 800, q: 0.8, a: 0.05, h: 0.15, r: 0.2, v: 0.22 }); };
  S.drink = (d, t, o) => {
    const n = o.n || 4;
    for (let i = 0; i < n; i++) tone(d, t + i * 0.42, { f: 300, fEnd: 180, a: 0.02, h: 0.05, r: 0.12, v: 0.35, type: 'sine' });
  };
  S.heal_done = (d, t) => { tone(d, t, { f: 880, a: 0.005, h: 0.05, r: 0.3, v: 0.25 }); tone(d, t + 0.08, { f: 1320, a: 0.005, h: 0.05, r: 0.4, v: 0.22 }); };
  S.shield_done = (d, t) => { [0, 7, 12].forEach((n, i) => tone(d, t + i * 0.06, { f: 660 * Math.pow(2, n / 12), a: 0.005, h: 0.05, r: 0.4, v: 0.2, type: 'triangle' })); };

  // Retour de dégâts
  S.hitmarker = (d, t) => burst(d, t, { type: 'bandpass', f: 3200, q: 6, a: 0.001, h: 0, r: 0.05, v: 0.6 });
  S.headshot = (d, t) => { tone(d, t, { f: 2093, a: 0.001, h: 0.02, r: 0.3, v: 0.3 }); tone(d, t, { f: 3136, a: 0.001, h: 0.01, r: 0.2, v: 0.2 }); burst(d, t, { type: 'bandpass', f: 4000, q: 5, a: 0.001, h: 0, r: 0.05, v: 0.5 }); };
  S.shield_hit = (d, t) => { tone(d, t, { f: 1500 + Math.random() * 300, fEnd: 900, a: 0.001, h: 0, r: 0.12, v: 0.25, type: 'triangle' }); burst(d, t, { type: 'highpass', f: 5000, a: 0.001, h: 0, r: 0.06, v: 0.3 }); };
  S.shield_break = (d, t) => { S.glass(d, t); tone(d, t, { f: 1200, fEnd: 300, a: 0.002, h: 0.05, r: 0.4, v: 0.3, type: 'sawtooth', lp: 3000 }); };
  S.elim = (d, t) => {
    tone(d, t, { f: 523, a: 0.003, h: 0.05, r: 0.2, v: 0.3, type: 'square', lp: 2500 });
    tone(d, t + 0.09, { f: 784, a: 0.003, h: 0.05, r: 0.3, v: 0.3, type: 'square', lp: 2500 });
    tone(d, t + 0.18, { f: 1047, a: 0.003, h: 0.1, r: 0.5, v: 0.3, type: 'square', lp: 3000 });
  };
  S.eliminated_fx = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 800, q: 0.7, a: 0.02, h: 0.2, r: 0.8, v: 0.6, fEnd: 4000 });
    for (let i = 0; i < 10; i++) tone(d, t + i * 0.05, { f: 400 + i * 150, a: 0.002, h: 0, r: 0.1, v: 0.1, type: 'square', lp: 3000 });
  };

  // Interface
  S.ui_hover = (d, t) => tone(d, t, { f: 1400, a: 0.002, h: 0, r: 0.04, v: 0.12, type: 'triangle' });
  S.ui_click = (d, t) => { tone(d, t, { f: 900, a: 0.002, h: 0.01, r: 0.06, v: 0.25, type: 'triangle' }); tone(d, t + 0.04, { f: 1350, a: 0.002, h: 0.01, r: 0.08, v: 0.2, type: 'triangle' }); };
  S.ui_back = (d, t) => { tone(d, t, { f: 900, a: 0.002, h: 0.01, r: 0.06, v: 0.22, type: 'triangle' }); tone(d, t + 0.05, { f: 600, a: 0.002, h: 0.01, r: 0.08, v: 0.2, type: 'triangle' }); };
  S.ui_play = (d, t) => { [0, 4, 7, 12].forEach((n, i) => tone(d, t + i * 0.07, { f: 523 * Math.pow(2, n / 12), a: 0.003, h: 0.05, r: 0.3, v: 0.2, type: 'sawtooth', lp: 3000 })); };
  S.levelup = (d, t) => {
    [0, 4, 7, 12, 16].forEach((n, i) => tone(d, t + i * 0.08, { f: 523 * Math.pow(2, n / 12), a: 0.003, h: 0.08, r: 0.5, v: 0.22, type: 'square', lp: 3500 }));
    burst(d, t + 0.35, { type: 'highpass', f: 6000, a: 0.02, h: 0.2, r: 0.8, v: 0.25 });
  };
  S.gnome = (d, t) => { [0, 0.12, 0.24, 0.33].forEach((o, i) => tone(d, t + o, { f: 1250 - i * 110, fEnd: 980 - i * 90, a: 0.004, h: 0.03, r: 0.07, v: 0.15, type: 'triangle' })); };
  S.unlock = (d, t) => { [0, 7, 12, 19].forEach((n, i) => tone(d, t + i * 0.1, { f: 440 * Math.pow(2, n / 12), a: 0.003, h: 0.1, r: 0.6, v: 0.2, type: 'triangle' })); };
  S.countdown = (d, t) => tone(d, t, { f: 880, a: 0.002, h: 0.08, r: 0.1, v: 0.3, type: 'square', lp: 2500 });
  S.go = (d, t) => tone(d, t, { f: 1320, a: 0.002, h: 0.25, r: 0.2, v: 0.3, type: 'square', lp: 3000 });
  S.storm_warning = (d, t) => {
    for (let i = 0; i < 3; i++) { tone(d, t + i * 0.5, { f: 330, fEnd: 440, a: 0.02, h: 0.2, r: 0.2, v: 0.25, type: 'sawtooth', lp: 1500 }); }
    burst(d, t, { type: 'lowpass', f: 300, a: 0.3, h: 1, r: 1.5, v: 0.6, brown: true });
  };
  S.thunder = (d, t) => {
    burst(d, t, { type: 'lowpass', f: 2500, a: 0.005, h: 0.05, r: 0.3, v: 0.8, fEnd: 400 });
    burst(d, t + 0.1, { type: 'lowpass', f: 400, a: 0.1, h: 0.5, r: 2.5, v: 1.0, brown: true });
  };
  S.bus_horn = (d, t) => {
    tone(d, t, { f: 349, a: 0.02, h: 0.35, r: 0.1, v: 0.25, type: 'sawtooth', lp: 1800 });
    tone(d, t, { f: 440, a: 0.02, h: 0.35, r: 0.1, v: 0.25, type: 'sawtooth', lp: 1800 });
    tone(d, t + 0.55, { f: 349, a: 0.02, h: 0.6, r: 0.15, v: 0.25, type: 'sawtooth', lp: 1800 });
    tone(d, t + 0.55, { f: 440, a: 0.02, h: 0.6, r: 0.15, v: 0.25, type: 'sawtooth', lp: 1800 });
  };
  S.bus_jump = (d, t) => { burst(d, t, { type: 'bandpass', f: 500, q: 0.7, a: 0.05, h: 0.2, r: 0.5, v: 0.6, fEnd: 2000 }); };
  S.door = (d, t) => { tone(d, t, { f: 300, fEnd: 200, a: 0.02, h: 0.15, r: 0.1, v: 0.12, type: 'sawtooth', lp: 900 }); burst(d, t + 0.25, { type: 'lowpass', f: 600, a: 0.002, h: 0.02, r: 0.1, v: 0.5 }); };
  S.throw = (d, t) => burst(d, t, { type: 'bandpass', f: 900, q: 1, a: 0.02, h: 0.02, r: 0.12, v: 0.4, fEnd: 2000 });
  S.bounce = (d, t) => { burst(d, t, { type: 'bandpass', f: 1600, q: 3, a: 0.001, h: 0, r: 0.05, v: 0.4 }); };
  S.pin = (d, t) => burst(d, t, { type: 'bandpass', f: 4000, q: 6, a: 0.001, h: 0, r: 0.05, v: 0.4 });
  S.launchpad = (d, t) => { tone(d, t, { f: 150, fEnd: 900, a: 0.01, h: 0.1, r: 0.3, v: 0.5, type: 'square', lp: 2000 }); burst(d, t, { type: 'bandpass', f: 400, fEnd: 3000, q: 1, a: 0.01, h: 0.1, r: 0.4, v: 0.6 }); };
  // Établi d'amélioration : coups d'enclume puis arpège brillant
  S.upgrade = (d, t) => {
    for (let i = 0; i < 3; i++) { S.hit_metal(d, t + i * 0.16); }
    [0, 4, 7, 12, 16, 19].forEach((n, i) => tone(d, t + 0.5 + i * 0.06, { f: 660 * Math.pow(2, n / 12), a: 0.003, h: 0.06, r: 0.45, v: 0.18, type: 'triangle' }));
    burst(d, t + 0.5, { type: 'highpass', f: 5000, a: 0.02, h: 0.15, r: 0.6, v: 0.2 });
  };
  // Cachette : froissement + couvercle métallique
  S.hide = (d, t) => { burst(d, t, { type: 'bandpass', f: 1200, q: 0.8, a: 0.01, h: 0.12, r: 0.2, v: 0.5 }); burst(d, t + 0.22, { type: 'lowpass', f: 500, a: 0.002, h: 0.03, r: 0.2, v: 0.7 }); tone(d, t + 0.22, { f: 180, fEnd: 120, a: 0.002, h: 0.05, r: 0.25, v: 0.2, type: 'triangle' }); };
  // Tyrolienne : accroche métallique
  S.zip_on = (d, t) => { S.hit_metal(d, t); tone(d, t + 0.02, { f: 1400, fEnd: 900, a: 0.002, h: 0.05, r: 0.3, v: 0.12, type: 'triangle' }); };
  // Camionnette de renfort
  S.reboot_start = (d, t) => { tone(d, t, { f: 220, fEnd: 880, a: 0.05, h: 0.3, r: 0.3, v: 0.2, type: 'sawtooth', lp: 1800 }); };
  S.reboot = (d, t) => {
    tone(d, t, { f: 110, fEnd: 1760, a: 0.02, h: 0.4, r: 0.4, v: 0.3, type: 'sawtooth', lp: 3000, glide: 0.5 });
    burst(d, t + 0.45, { type: 'bandpass', f: 300, fEnd: 4000, q: 0.8, a: 0.01, h: 0.2, r: 0.8, v: 0.8 });
    [0, 7, 12, 19].forEach((n, i) => tone(d, t + 0.5 + i * 0.09, { f: 523 * Math.pow(2, n / 12), a: 0.003, h: 0.1, r: 0.6, v: 0.18, type: 'square', lp: 3000 }));
  };
  S.flame = (d, t) => { burst(d, t, { type: 'bandpass', f: 600, q: 0.6, a: 0.02, h: 0.18, r: 0.12, v: 0.4 }); burst(d, t, { type: 'lowpass', f: 300, a: 0.02, h: 0.15, r: 0.1, v: 0.35, brown: true }); };
  S.raptor = (d, t) => { tone(d, t, { f: 900, fEnd: 380, a: 0.01, h: 0.12, r: 0.25, v: 0.25, type: 'sawtooth', lp: 2600 }); tone(d, t + 0.02, { f: 1350, fEnd: 520, a: 0.01, h: 0.1, r: 0.2, v: 0.12, type: 'square', lp: 2200 }); burst(d, t, { type: 'bandpass', f: 1800, q: 1.5, a: 0.01, h: 0.15, r: 0.2, v: 0.25 }); };
  S.jaws = (d, t) => { tone(d, t, { f: 82.4, a: 0.01, h: 0.12, r: 0.12, v: 0.55, type: 'sawtooth', lp: 380 }); tone(d, t + 0.28, { f: 87.3, a: 0.01, h: 0.12, r: 0.14, v: 0.55, type: 'sawtooth', lp: 380 }); };
  S.boar = (d, t) => { for (let i = 0; i < 3; i++) tone(d, t + i * 0.11, { f: 110 + Math.random() * 30, fEnd: 80, a: 0.01, h: 0.04, r: 0.05, v: 0.3, type: 'sawtooth', lp: 700 }); burst(d, t, { type: 'bandpass', f: 400, q: 2, a: 0.01, h: 0.2, r: 0.1, v: 0.2 }); };
  S.stink = (d, t) => { burst(d, t, { type: 'lowpass', f: 700, a: 0.01, h: 0.3, r: 0.8, v: 0.5, brown: true }); tone(d, t, { f: 90, fEnd: 60, a: 0.05, h: 0.3, r: 0.4, v: 0.15, type: 'sawtooth', lp: 400 }); };
  S.smoke = (d, t) => { burst(d, t, { type: 'highpass', f: 1500, a: 0.02, h: 0.6, r: 1.2, v: 0.35 }); burst(d, t, { type: 'lowpass', f: 500, a: 0.01, h: 0.2, r: 0.4, v: 0.3, brown: true }); };
  S.ufo = (d, t) => {
    tone(d, t, { f: 150, fEnd: 190, a: 0.2, h: 0.6, r: 0.4, v: 0.16, type: 'sawtooth', lp: 500, glide: 1.1 });
    tone(d, t, { f: 820, fEnd: 1180, a: 0.1, h: 0.4, r: 0.3, v: 0.05, type: 'sine', glide: 0.5 });
    tone(d, t + 0.5, { f: 1180, fEnd: 820, a: 0.05, h: 0.3, r: 0.3, v: 0.05, type: 'sine', glide: 0.5 });
  };
  S.balloon = (d, t) => { tone(d, t, { f: 300, fEnd: 700, a: 0.05, h: 0.2, r: 0.05, v: 0.12, type: 'sine', glide: 0.25 }); burst(d, t, { type: 'bandpass', f: 1500, q: 1, a: 0.05, h: 0.2, r: 0.05, v: 0.12 }); };
  S.pop = (d, t) => { burst(d, t, { type: 'highpass', f: 1200, a: 0.001, h: 0.01, r: 0.06, v: 0.7 }); tone(d, t, { f: 400, fEnd: 120, a: 0.001, h: 0.01, r: 0.08, v: 0.3, type: 'triangle' }); };
  S.firework_up = (d, t) => { tone(d, t, { f: 600, fEnd: 2400, a: 0.05, h: 0.6, r: 0.1, v: 0.08, type: 'sine', glide: 0.7 }); burst(d, t, { type: 'highpass', f: 4000, a: 0.05, h: 0.5, r: 0.1, v: 0.06 }); };
  S.firework_boom = (d, t) => {
    burst(d, t, { type: 'lowpass', f: 400, a: 0.002, h: 0.05, r: 0.6, v: 0.9, brown: true });
    tone(d, t, { f: 90, fEnd: 40, a: 0.002, h: 0.02, r: 0.4, v: 0.5 });
    for (let i = 0; i < 10; i++) burst(d, t + 0.25 + Math.random() * 0.9, { type: 'highpass', f: 5000, a: 0.001, h: 0.005, r: 0.03, v: 0.18 });
  };
  S.car_alarm = (d, t) => {
    tone(d, t, { f: 880, fEnd: 1320, a: 0.01, h: 0.2, r: 0.03, v: 0.22, type: 'square', lp: 3000, glide: 0.22 });
    tone(d, t + 0.25, { f: 1320, fEnd: 880, a: 0.01, h: 0.2, r: 0.03, v: 0.22, type: 'square', lp: 3000, glide: 0.22 });
  };
  S.saber = (d, t) => {
    tone(d, t, { f: 110, fEnd: 70, a: 0.01, h: 0.12, r: 0.2, v: 0.35, type: 'sawtooth', lp: 900 });
    tone(d, t, { f: 220, fEnd: 330, a: 0.01, h: 0.1, r: 0.18, v: 0.18, type: 'square', lp: 1600 });
    burst(d, t, { type: 'bandpass', f: 1800, fEnd: 700, q: 1.5, a: 0.01, h: 0.12, r: 0.12, v: 0.35 });
  };
  S.bow = (d, t) => {
    tone(d, t, { f: 180, fEnd: 90, a: 0.002, h: 0.02, r: 0.18, v: 0.45, type: 'triangle' });
    burst(d, t, { type: 'bandpass', f: 900, q: 2, a: 0.001, h: 0.01, r: 0.08, v: 0.35 });
    burst(d, t + 0.02, { type: 'highpass', f: 3000, a: 0.01, h: 0.05, r: 0.15, v: 0.2 });
  };
  S.bow_draw = (d, t) => { burst(d, t, { type: 'bandpass', f: 500, fEnd: 1400, q: 6, a: 0.05, h: 0.4, r: 0.15, v: 0.18 }); tone(d, t, { f: 90, fEnd: 140, a: 0.05, h: 0.4, r: 0.1, v: 0.06, type: 'sawtooth', lp: 600 }); };
  S.arrow_hit = (d, t) => { burst(d, t, { type: 'bandpass', f: 1500, q: 2, a: 0.001, h: 0.01, r: 0.06, v: 0.5 }); tone(d, t, { f: 220, fEnd: 160, a: 0.001, h: 0.02, r: 0.2, v: 0.25, type: 'triangle' }); };
  S.coin = (d, t) => { tone(d, t, { f: 1318, a: 0.002, h: 0.03, r: 0.12, v: 0.2, type: 'square', lp: 5000 }); tone(d, t + 0.07, { f: 1976, a: 0.002, h: 0.05, r: 0.3, v: 0.18, type: 'square', lp: 6000 }); };
  S.buy = (d, t) => {
    burst(d, t, { type: 'bandpass', f: 3000, q: 3, a: 0.002, h: 0.02, r: 0.08, v: 0.4 });
    [0, 4, 7, 12].forEach((n, i) => tone(d, t + 0.05 + i * 0.07, { f: 988 * Math.pow(2, n / 12), a: 0.003, h: 0.04, r: 0.3, v: 0.16, type: 'triangle' }));
    tone(d, t + 0.35, { f: 2637, a: 0.002, h: 0.1, r: 0.8, v: 0.12, type: 'sine' });
  };
  S.talk = (d, t) => { for (let i = 0; i < 5; i++) tone(d, t + i * 0.07, { f: 300 + Math.random() * 260, a: 0.005, h: 0.03, r: 0.03, v: 0.12, type: 'square', lp: 1800 }); };
  S.card = (d, t) => { [0, 5, 9].forEach((n, i) => tone(d, t + i * 0.07, { f: 880 * Math.pow(2, n / 12), a: 0.003, h: 0.05, r: 0.35, v: 0.2, type: 'sine' })); };
  S.spray = (d, t) => { for (let i = 0; i < 3; i++) burst(d, t + i * 0.13, { type: 'highpass', f: 3500, a: 0.01, h: 0.08, r: 0.05, v: 0.35 }); tone(d, t, { f: 2200, a: 0.002, h: 0.01, r: 0.05, v: 0.08, type: 'square' }); };
  S.ping = (d, t) => { tone(d, t, { f: 1175, a: 0.004, h: 0.05, r: 0.2, v: 0.2, type: 'sine' }); tone(d, t + 0.09, { f: 1568, a: 0.004, h: 0.06, r: 0.35, v: 0.2, type: 'sine' }); };
  S.slide = (d, t) => burst(d, t, { type: 'bandpass', f: 700, fEnd: 300, q: 0.7, a: 0.02, h: 0.35, r: 0.3, v: 0.35 });
  S.mantle = (d, t) => { burst(d, t, { type: 'lowpass', f: 900, a: 0.01, h: 0.05, r: 0.15, v: 0.4 }); };
  S.trap = (d, t) => { burst(d, t, { type: 'bandpass', f: 2500, q: 2, a: 0.001, h: 0.01, r: 0.1, v: 0.8 }); S.hit_metal(d, t); };
  S.car_horn = (d, t) => { tone(d, t, { f: 415, a: 0.01, h: 0.3, r: 0.05, v: 0.25, type: 'square', lp: 1600 }); tone(d, t, { f: 520, a: 0.01, h: 0.3, r: 0.05, v: 0.25, type: 'square', lp: 1600 }); };
  S.bird = (d, t) => {
    const f = 2500 + Math.random() * 2000, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) tone(d, t + i * 0.12, { f, fEnd: f * (Math.random() < 0.5 ? 1.4 : 0.7), glide: 0.08, a: 0.005, h: 0.02, r: 0.06, v: 0.06 });
  };
  S.cricket = (d, t) => { for (let i = 0; i < 4; i++) tone(d, t + i * 0.06, { f: 4200, a: 0.002, h: 0.02, r: 0.02, v: 0.03, type: 'square', lp: 6000 }); };
  S.wave = (d, t) => burst(d, t, { type: 'lowpass', f: 900, a: 0.8, h: 0.5, r: 1.8, v: 0.25, brown: true });
  S.airdrop = (d, t) => { S.thunder(d, t); tone(d, t, { f: 220, fEnd: 440, a: 0.1, h: 0.5, r: 0.5, v: 0.2, type: 'sawtooth', lp: 1200 }); };
  S.xp = (d, t) => tone(d, t, { f: 1568, a: 0.002, h: 0.02, r: 0.12, v: 0.12, type: 'triangle' });

  // Paramètres de spatialisation par son : [distance de référence, distance max]
  const RANGES = {
    ar: [15, 380], smg: [12, 320], pistol: [12, 300], silenced: [5, 60], revolver: [15, 350], pump: [15, 350], tactical: [15, 330], sniper: [25, 700], minigun: [15, 350],
    rocket: [15, 350], grenade_launcher: [15, 300], explosion: [30, 650], step: [3, 35], impact: [4, 60], hit_wood: [6, 80], hit_stone: [6, 80], hit_metal: [6, 90],
    build: [6, 90], upgrade: [6, 60], hide: [4, 40], zip_on: [4, 50], reboot: [10, 150], reboot_start: [6, 60], slide: [3, 30], mantle: [3, 30], destroy: [8, 140], glass: [6, 80], chest_open: [6, 60], swing: [4, 30], land: [4, 50], splash: [6, 80], door: [4, 40], bounce: [4, 40],
    thunder: [100, 2000], airdrop: [80, 1500], trap: [6, 60], launchpad: [8, 80], reload: [4, 30], reload_end: [4, 30], shell: [4, 30], jump: [3, 25], glider_open: [5, 60],
    empty: [3, 20], wave: [10, 60], bird: [8, 60], cricket: [6, 30], whiz: [2, 10], car_horn: [10, 150], throw: [4, 30], pin: [3, 20], ammo_open: [5, 40],
  };

  // catégories pour la visualisation des effets sonores
  const VIZ = { ar: 'gun', burst: 'gun', smg: 'gun', pistol: 'gun', revolver: 'gun', pump: 'gun', tactical: 'gun', sniper: 'gun', minigun: 'gun', rocket: 'gun', grenade_launcher: 'gun',
    step: 'step', explosion: 'boom', build: 'build', glider_open: 'glider', chest_open: 'chest', land: 'step', splash: 'step' };
  A.play = function (name, opts) {
    opts = opts || {};
    if (opts.pos && VIZ[name] && G.HUD && G.HUD.soundViz) G.HUD.soundViz(VIZ[name], opts.pos);
    if (!A.ready || !A.ctx || A.ctx.state !== 'running') return;
    const fn = S[name];
    if (!fn && !BANK[bankKey(name, opts)]) return;
    // anti-spam : limite le nombre de sons identiques par frame
    const now = A.ctx.currentTime;
    const key = name + (opts.pos ? '' : '_2d');
    const lp = A.lastPlay[key];
    if (lp && lp.t === now && lp.n > 3) return;
    if (lp && lp.t === now) lp.n++; else A.lastPlay[key] = { t: now, n: 1 };
    const r = RANGES[name] || [8, 120];
    if (A.custom['o:' + name]) {
      // un seul son perso à la fois pour un même bruit, coupé au bout de 5 s maximum
      const prev = A.ovrPlaying && A.ovrPlaying[name];
      if (prev && !opts.pos && A.ctx.currentTime - prev.t < 0.08) return;
      const h = A.playCustom('o:' + name, { pos: opts.pos, vol: opts.vol, range: r, delay: opts.delay, maxDur: opts.maxDur || 5 });
      if (h && !opts.pos) { if (prev && prev.h) prev.h.stop(); (A.ovrPlaying = A.ovrPlaying || {})[name] = { h, t: A.ctx.currentTime }; }
      return h;
    }
    if (name === 'pump' && A.hasCustom('pump')) { A.playCustom('pump', { pos: opts.pos, vol: opts.vol, range: r }); return; }
    if (bankPlay(name, opts, r)) return;
    const o = out(opts, r[0], r[1]);
    if (!o) return;
    const t = now + (opts.delay || 0);
    if (opts.pitch) { /* pas de pitch global : les générateurs sont déjà variés */ }
    try { fn(o.input, t, opts); } catch (e) { console.warn('son', name, e); }
  };

  // ============================================================
  //  BANQUE DE SONS SDG
  //  Chaque son important est « fabriqué » une seule fois au lancement
  //  (rendu hors-ligne, beaucoup de couches : claquement, coup sourd,
  //  saturation, échos dans la nature), puis rejoué avec de petites
  //  variations de hauteur pour qu'aucun son ne soit identique.
  //  Tant que la banque n'est pas prête, les anciens sons servent de secours.
  // ============================================================
  const BANK = {};
  A.bank = BANK;
  A.bankReady = false;

  function kit(c) {
    const k = { c };
    k.env = (t, a, h, r, v) => {
      const g = c.createGain();
      g.gain.setValueAtTime(0.00001, t);
      g.gain.linearRampToValueAtTime(v, t + a);
      if (h > 0) g.gain.setValueAtTime(v, t + a + h);
      g.gain.exponentialRampToValueAtTime(0.00001, t + a + h + r);
      return g;
    };
    k.filt = (type, f, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; return n; };
    // bruit filtré : { type, f, fEnd, q, f2, type2, a, h, r, v, brown, pan }
    k.noise = (dest, t, o) => {
      const s = c.createBufferSource();
      s.buffer = o.brown ? A.brown : A.noise; s.loop = true;
      const dur = o.a + (o.h || 0) + o.r;
      s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
      const f = k.filt(o.type || 'bandpass', o.f || 1000, o.q == null ? 0.8 : o.q);
      if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, t + (o.glide || dur));
      s.connect(f);
      let node = f;
      if (o.f2) { const f2 = k.filt(o.type2 || 'lowpass', o.f2, o.q2 == null ? 0.7 : o.q2); node.connect(f2); node = f2; }
      const e = k.env(t, o.a, o.h || 0, o.r, o.v);
      node.connect(e);
      if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; e.connect(p); p.connect(dest); } else e.connect(dest);
    };
    // oscillateur : { type, f, fEnd, glide, lp, a, h, r, v, pan }
    k.tone = (dest, t, o) => {
      const dur = o.a + (o.h || 0) + o.r;
      const s = c.createOscillator(); s.type = o.type || 'sine';
      const ny = c.sampleRate / 2 - 200;
      s.frequency.setValueAtTime(Math.min(o.f, ny), t);
      if (o.fEnd) s.frequency.exponentialRampToValueAtTime(Math.min(o.fEnd, ny), t + (o.glide || dur));
      if (o.detune) s.detune.value = o.detune;
      s.start(t); s.stop(t + dur + 0.05);
      let node = s;
      if (o.lp) { const f = k.filt('lowpass', o.lp, o.q || 0.7); node.connect(f); node = f; }
      const e = k.env(t, o.a, o.h || 0, o.r, o.v);
      node.connect(e);
      if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; e.connect(p); p.connect(dest); } else e.connect(dest);
    };
    // saturation douce (donne du « mordant »)
    k.drive = (dest, amt) => {
      const ws = c.createWaveShaper(), n = 2048, cur = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cur[i] = Math.tanh(x * amt) / Math.tanh(amt); }
      ws.curve = cur; ws.oversample = '4x'; ws.connect(dest); return ws;
    };
    // échos (réflexions sur le relief) : renvoie l'entrée
    k.echo = (dest, taps, lp) => {
      const inp = c.createGain();
      for (const [time, gain, pan] of taps) {
        const d = c.createDelay(3); d.delayTime.value = time;
        const f = k.filt('lowpass', lp, 0.5); const g = c.createGain(); g.gain.value = gain;
        inp.connect(d); d.connect(f); f.connect(g);
        if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dest); } else g.connect(dest);
      }
      return inp;
    };
    // pièces métalliques : partiels inharmoniques
    k.ring = (dest, t, base, dec, v, parts) => {
      (parts || [1, 2.76, 5.4, 8.93]).forEach((m, i) => k.tone(dest, t, { f: base * m * (1 + (Math.random() - 0.5) * 0.01), a: 0.0008, r: dec / (1 + i * 0.6), v: v / (1 + i * 0.7) }));
    };
    return k;
  }

  // rendu hors-ligne → AudioBuffer normalisé
  function render(dur, build, peak) {
    const sr = A.ctx.sampleRate;
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OC(2, Math.ceil(sr * dur), sr);
    const k = kit(oc);
    const outG = oc.createGain();
    const hp = k.filt('highpass', 30, 0.7);
    outG.connect(hp); hp.connect(oc.destination);
    build(k, outG, 0.004);
    return oc.startRendering().then((buf) => {
      let m = 0;
      for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } }
      const g = m > 0 ? (peak || 0.9) / m : 1;
      const fade = Math.floor(sr * 0.012);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < d.length; i++) d[i] *= g;
        for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
      }
      return buf;
    });
  }

  // ---------- recettes ----------
  // Arme à feu, proche : claquement + souffle + coup sourd + saturation + échos
  function gunNear(p) {
    return (k, dest, t) => {
      const sat = k.drive(dest, p.drive || 2.2);
      const dry = k.c.createGain(); dry.connect(sat);
      const echo = k.echo(dest, [[0.09 + Math.random() * 0.03, 0.16, -0.5], [0.2 + Math.random() * 0.05, 0.09, 0.5], [0.38, 0.04, 0]], 1600);
      dry.connect(echo);
      // mécanisme (clic de la culasse)
      k.noise(dry, t, { type: 'bandpass', f: 3800, q: 7, a: 0.0004, r: 0.012, v: p.mech || 0.25 });
      // claquement supersonique
      k.noise(dry, t, { type: 'highpass', f: p.crackF || 3000, q: 0.6, a: 0.0002, r: p.crackR || 0.025, v: p.crackV || 0.8 });
      // souffle de la détonation
      k.noise(dry, t, { type: p.midType || 'bandpass', f: p.midF || 1400, fEnd: (p.midF || 1400) * 0.3, q: 0.7, a: 0.0005, h: p.midH || 0.01, r: p.midR || 0.09, v: p.midV || 1 });
      // coup sourd (poitrine)
      k.tone(dry, t, { f: p.f0 || 150, fEnd: p.f1 || 45, glide: 0.06, a: 0.0006, h: 0.004, r: p.bodyR || 0.12, v: p.bodyV || 1 });
      k.noise(dry, t, { type: 'lowpass', f: 500, a: 0.001, h: 0.01, r: (p.bodyR || 0.12) * 1.5, v: p.lowV || 0.6, brown: true });
      // queue : roulement dans le paysage (stéréo large)
      k.noise(dest, t + 0.01, { type: 'lowpass', f: p.tailF || 900, fEnd: (p.tailF || 900) * 0.35, a: 0.02, h: 0.03, r: p.tailR || 0.6, v: (p.tailV || 0.3) * 0.7, brown: true, pan: -0.6 });
      k.noise(dest, t + 0.015, { type: 'lowpass', f: p.tailF || 900, fEnd: (p.tailF || 900) * 0.35, a: 0.02, h: 0.03, r: p.tailR || 0.6, v: (p.tailV || 0.3) * 0.7, brown: true, pan: 0.6 });
    };
  }
  // Arme à feu, lointaine : plus de grave, plus d'échos, pas de claquement
  function gunFar(p) {
    return (k, dest, t) => {
      const sat = k.drive(dest, 1.6);
      const dry = k.c.createGain(); dry.connect(sat);
      const echo = k.echo(dest, [[0.24, 0.35, -0.6], [0.47, 0.22, 0.6], [0.8, 0.13, -0.3], [1.2, 0.07, 0.3]], 700);
      dry.connect(echo);
      k.noise(dry, t, { type: 'lowpass', f: 1100, fEnd: 250, a: 0.002, h: 0.01, r: (p.midR || 0.09) * 2.2, v: 1 });
      k.tone(dry, t, { f: (p.f0 || 150) * 0.7, fEnd: (p.f1 || 45) * 0.8, glide: 0.08, a: 0.002, r: (p.bodyR || 0.12) * 1.8, v: 0.9 });
      k.noise(dest, t + 0.03, { type: 'lowpass', f: 450, fEnd: 160, a: 0.05, h: 0.05, r: (p.tailR || 0.6) * 1.8, v: 0.5, brown: true, pan: -0.5 });
      k.noise(dest, t + 0.04, { type: 'lowpass', f: 450, fEnd: 160, a: 0.05, h: 0.05, r: (p.tailR || 0.6) * 1.8, v: 0.5, brown: true, pan: 0.5 });
    };
  }
  const GUNS = {
    ar: { crackF: 3000, midF: 1500, midR: 0.09, f0: 150, f1: 48, bodyR: 0.12, tailR: 0.65, tailV: 0.35, drive: 2.3 },
    burst: { crackF: 3400, midF: 1700, midR: 0.08, f0: 160, f1: 52, bodyR: 0.1, tailR: 0.55, tailV: 0.3, drive: 2.2 },
    smg: { crackF: 3800, midF: 2000, midR: 0.055, f0: 200, f1: 75, bodyR: 0.07, tailR: 0.4, tailV: 0.25, drive: 2, mech: 0.35, lowV: 0.4 },
    pistol: { crackF: 3200, midF: 1800, midR: 0.08, f0: 220, f1: 65, bodyR: 0.09, tailR: 0.5, tailV: 0.28, drive: 2.1 },
    revolver: { crackF: 2400, midF: 1100, midR: 0.17, midH: 0.02, f0: 120, f1: 38, bodyR: 0.24, tailR: 1.0, tailV: 0.45, drive: 2.9, lowV: 0.9 },
    pump: { crackF: 2200, crackV: 0.6, midType: 'lowpass', midF: 2800, midR: 0.22, midH: 0.02, f0: 100, f1: 34, bodyR: 0.3, lowV: 1.1, tailR: 1.1, tailV: 0.5, drive: 3.2 },
    tactical: { crackF: 2400, crackV: 0.6, midType: 'lowpass', midF: 3000, midR: 0.17, f0: 110, f1: 40, bodyR: 0.22, lowV: 0.9, tailR: 0.85, tailV: 0.42, drive: 2.9 },
    sniper: { crackF: 1900, crackV: 1.2, crackR: 0.04, midF: 1200, midR: 0.16, midH: 0.02, f0: 85, f1: 28, bodyR: 0.45, lowV: 1.1, tailR: 1.9, tailV: 0.6, tailF: 700, drive: 3.2 },
    minigun: { crackF: 3600, midF: 1900, midR: 0.045, f0: 170, f1: 70, bodyR: 0.055, tailR: 0.3, tailV: 0.2, drive: 1.9, lowV: 0.35 },
  };
  const R = (dur, fn, peak) => ({ dur, fn, peak });
  const RECIPES = {};
  for (const g in GUNS) { RECIPES[g] = R(0.25 + GUNS[g].tailR, gunNear(GUNS[g])); RECIPES[g + '_far'] = R(0.6 + GUNS[g].tailR * 2, gunFar(GUNS[g]), 0.85); }
  RECIPES.silenced = R(0.35, (k, d, t) => {
    const dry = k.drive(d, 1.5);
    k.noise(dry, t, { type: 'bandpass', f: 3800, q: 7, a: 0.0004, r: 0.014, v: 0.45 });
    k.noise(dry, t, { type: 'bandpass', f: 750, fEnd: 300, q: 1.1, a: 0.001, h: 0.004, r: 0.06, v: 0.9 });
    k.tone(dry, t, { f: 180, fEnd: 70, a: 0.001, r: 0.06, v: 0.5 });
    k.noise(dry, t + 0.01, { type: 'highpass', f: 5000, a: 0.001, r: 0.03, v: 0.2 });
    k.noise(dry, t + 0.07, { type: 'bandpass', f: 2600, q: 6, a: 0.001, r: 0.03, v: 0.25 });
  });
  RECIPES.rocket = R(1.4, (k, d, t) => {
    const dry = k.drive(d, 2);
    k.tone(dry, t, { f: 110, fEnd: 38, a: 0.001, h: 0.02, r: 0.3, v: 1 });
    k.noise(dry, t, { type: 'lowpass', f: 2000, fEnd: 300, a: 0.001, h: 0.02, r: 0.25, v: 0.9 });
    k.noise(dry, t + 0.02, { type: 'bandpass', f: 350, fEnd: 2600, glide: 0.9, q: 0.9, a: 0.04, h: 0.3, r: 0.8, v: 0.8 });
    k.noise(d, t + 0.05, { type: 'highpass', f: 3000, a: 0.05, h: 0.2, r: 0.6, v: 0.25, pan: 0.4 });
  });
  RECIPES.rocket_far = R(1.8, gunFar({ midR: 0.15, f0: 110, f1: 38, bodyR: 0.3, tailR: 0.7 }), 0.8);
  RECIPES.grenade_launcher = R(0.6, (k, d, t) => {
    const dry = k.drive(d, 2.2);
    k.tone(dry, t, { f: 200, fEnd: 55, a: 0.001, h: 0.01, r: 0.18, v: 1 });
    k.noise(dry, t, { type: 'lowpass', f: 1400, fEnd: 300, a: 0.001, h: 0.01, r: 0.18, v: 0.8 });
    k.noise(dry, t, { type: 'bandpass', f: 3000, q: 6, a: 0.0005, r: 0.02, v: 0.4 });
  });
  function explosion(far) {
    return (k, d, t) => {
      const dry = k.drive(d, far ? 1.8 : 3);
      const echo = k.echo(d, far ? [[0.3, 0.4, -0.6], [0.65, 0.25, 0.6], [1.1, 0.14, 0]] : [[0.15, 0.25, -0.5], [0.35, 0.15, 0.5], [0.7, 0.08, 0]], far ? 500 : 1200);
      dry.connect(echo);
      k.tone(dry, t, { f: far ? 60 : 95, fEnd: 24, glide: 0.5, a: 0.002, h: 0.08, r: far ? 1.6 : 1.3, v: 1.3 });
      k.noise(dry, t, { type: 'lowpass', f: far ? 700 : 3500, fEnd: 140, a: 0.002, h: 0.08, r: far ? 2.6 : 2.2, v: 1.3, brown: true });
      if (!far) {
        k.noise(dry, t, { type: 'highpass', f: 1500, a: 0.0005, h: 0.01, r: 0.18, v: 0.9 });
        k.noise(dry, t, { type: 'bandpass', f: 900, fEnd: 200, q: 0.6, a: 0.001, h: 0.04, r: 0.5, v: 1 });
        for (let i = 0; i < 16; i++) k.noise(d, t + 0.15 + Math.random() * 1.3, { type: 'bandpass', f: 1200 + Math.random() * 3500, q: 2, a: 0.0005, r: 0.02 + Math.random() * 0.05, v: 0.1 + Math.random() * 0.12, pan: Math.random() * 1.4 - 0.7 });
      }
      k.noise(d, t + 0.05, { type: 'lowpass', f: 400, fEnd: 90, a: 0.1, h: 0.2, r: 2.2, v: 0.6, brown: true, pan: -0.7 });
      k.noise(d, t + 0.06, { type: 'lowpass', f: 400, fEnd: 90, a: 0.1, h: 0.2, r: 2.2, v: 0.6, brown: true, pan: 0.7 });
    };
  }
  RECIPES.explosion = R(3, explosion(false));
  RECIPES.explosion_far = R(3.8, explosion(true), 0.85);
  // culasses / pompe
  RECIPES.pump_rack = R(0.35, (k, d, t) => {
    k.noise(d, t, { type: 'bandpass', f: 1700, q: 4, a: 0.001, r: 0.04, v: 0.7 }); k.tone(d, t, { f: 420, fEnd: 300, a: 0.001, r: 0.05, v: 0.2, type: 'triangle' });
    k.noise(d, t + 0.13, { type: 'bandpass', f: 1300, q: 4, a: 0.001, r: 0.05, v: 0.8 }); k.tone(d, t + 0.13, { f: 300, fEnd: 200, a: 0.001, r: 0.06, v: 0.25, type: 'triangle' });
  });
  RECIPES.bolt = R(0.4, (k, d, t) => {
    k.noise(d, t, { type: 'bandpass', f: 2400, q: 5, a: 0.001, r: 0.035, v: 0.6 }); k.ring(d, t, 1900, 0.08, 0.08);
    k.noise(d, t + 0.18, { type: 'bandpass', f: 1600, q: 5, a: 0.001, r: 0.045, v: 0.7 }); k.ring(d, t + 0.18, 1500, 0.1, 0.08);
  });
  RECIPES.reload = R(0.5, (k, d, t) => {
    k.noise(d, t, { type: 'bandpass', f: 1300, q: 4, a: 0.001, r: 0.05, v: 0.6 }); k.ring(d, t, 2300, 0.06, 0.06);
    k.noise(d, t + 0.25, { type: 'bandpass', f: 2600, q: 5, a: 0.001, r: 0.04, v: 0.7 }); k.noise(d, t + 0.25, { type: 'lowpass', f: 700, a: 0.001, r: 0.06, v: 0.4 });
  });
  RECIPES.reload_end = R(0.3, (k, d, t) => {
    k.noise(d, t, { type: 'bandpass', f: 1900, q: 5, a: 0.001, r: 0.035, v: 0.7 }); k.ring(d, t, 2100, 0.07, 0.07);
    k.noise(d, t + 0.08, { type: 'bandpass', f: 1300, q: 5, a: 0.001, r: 0.045, v: 0.75 }); k.noise(d, t + 0.08, { type: 'lowpass', f: 600, a: 0.001, r: 0.05, v: 0.4 });
  });
  RECIPES.empty = R(0.12, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 3200, q: 8, a: 0.0005, r: 0.03, v: 0.7 }); k.ring(d, t, 2800, 0.04, 0.05); });
  RECIPES.equip = R(0.35, (k, d, t) => {
    k.noise(d, t, { type: 'bandpass', f: 900, fEnd: 1800, q: 1.2, a: 0.02, r: 0.08, v: 0.4 });
    k.noise(d, t + 0.08, { type: 'bandpass', f: 2800, q: 6, a: 0.001, r: 0.03, v: 0.6 }); k.ring(d, t + 0.08, 2400, 0.05, 0.05);
  });
  RECIPES.shell = R(0.4, (k, d, t) => { k.ring(d, t, 3100, 0.12, 0.25, [1, 2.4, 3.9]); k.ring(d, t + 0.09, 3300, 0.08, 0.12, [1, 2.4, 3.9]); });
  RECIPES.whiz = R(0.3, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 5000, fEnd: 1400, q: 3, a: 0.02, h: 0.02, r: 0.12, v: 0.8 }); k.tone(d, t, { f: 2600, fEnd: 1500, a: 0.02, r: 0.1, v: 0.08 }); });

  // impacts de balles
  RECIPES.impact_dirt = R(0.3, (k, d, t) => { k.noise(d, t, { type: 'lowpass', f: 900, a: 0.001, r: 0.09, v: 0.9, brown: true }); k.noise(d, t + 0.005, { type: 'highpass', f: 3000, a: 0.002, r: 0.12, v: 0.3 }); k.tone(d, t, { f: 120, fEnd: 60, a: 0.001, r: 0.05, v: 0.4 }); });
  RECIPES.impact_wood = R(0.3, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 800, q: 1.6, a: 0.0008, r: 0.07, v: 0.9 }); k.tone(d, t, { f: 210, fEnd: 140, a: 0.0008, r: 0.08, v: 0.5, type: 'triangle' }); k.noise(d, t + 0.01, { type: 'highpass', f: 4000, a: 0.001, r: 0.05, v: 0.15 }); });
  RECIPES.impact_stone = R(0.35, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 2600, q: 1.2, a: 0.0005, r: 0.05, v: 1 }); k.noise(d, t, { type: 'lowpass', f: 700, a: 0.001, r: 0.06, v: 0.4 }); for (let i = 0; i < 4; i++) k.noise(d, t + 0.03 + Math.random() * 0.15, { type: 'bandpass', f: 3000 + Math.random() * 2500, q: 3, a: 0.0005, r: 0.015, v: 0.18 }); });
  RECIPES.impact_metal = R(0.6, (k, d, t) => { k.noise(d, t, { type: 'highpass', f: 2500, a: 0.0005, r: 0.025, v: 0.8 }); k.ring(d, t, 1700 + Math.random() * 900, 0.35, 0.35); });
  // pioche
  RECIPES.hit_wood = R(0.35, (k, d, t) => { const s = k.drive(d, 1.6); k.noise(s, t, { type: 'bandpass', f: 650, q: 1.4, a: 0.0008, h: 0.005, r: 0.1, v: 1 }); k.tone(s, t, { f: 180, fEnd: 110, a: 0.0008, r: 0.12, v: 0.7, type: 'triangle' }); k.noise(s, t, { type: 'highpass', f: 3500, a: 0.0005, r: 0.03, v: 0.3 }); });
  RECIPES.hit_stone = R(0.4, (k, d, t) => { const s = k.drive(d, 1.8); k.noise(s, t, { type: 'bandpass', f: 1900, q: 1.1, a: 0.0005, r: 0.07, v: 1 }); k.noise(s, t, { type: 'lowpass', f: 600, a: 0.001, r: 0.1, v: 0.6, brown: true }); for (let i = 0; i < 5; i++) k.noise(d, t + 0.02 + Math.random() * 0.2, { type: 'bandpass', f: 2500 + Math.random() * 3000, q: 3, a: 0.0005, r: 0.02, v: 0.15, pan: Math.random() - 0.5 }); });
  RECIPES.hit_metal = R(0.9, (k, d, t) => { k.noise(d, t, { type: 'highpass', f: 2000, a: 0.0005, r: 0.03, v: 0.7 }); k.ring(d, t, 620 + Math.random() * 120, 0.7, 0.45, [1, 2.32, 4.25, 6.63, 9.4]); });
  RECIPES.weakspot = R(0.7, (k, d, t) => { RECIPES.hit_stone.fn(k, d, t); k.tone(d, t, { f: 1568, a: 0.001, r: 0.35, v: 0.3 }); k.tone(d, t + 0.05, { f: 2349, a: 0.001, r: 0.45, v: 0.25 }); });
  RECIPES.swing = R(0.3, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 500, fEnd: 2600, q: 1.5, a: 0.05, h: 0.02, r: 0.1, v: 0.6 }); });

  // pas
  const STEP = {
    grass: (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 1600 + Math.random() * 800, q: 0.6, a: 0.006, r: 0.08, v: 0.6 }); k.noise(d, t + 0.025, { type: 'highpass', f: 3500, a: 0.005, r: 0.05, v: 0.25 }); k.tone(d, t, { f: 90, fEnd: 55, a: 0.002, r: 0.05, v: 0.35 }); },
    wood: (k, d, t) => { k.tone(d, t, { f: 150 + Math.random() * 30, fEnd: 95, a: 0.001, r: 0.09, v: 0.6, type: 'triangle' }); k.noise(d, t, { type: 'bandpass', f: 480, q: 1.8, a: 0.001, r: 0.07, v: 0.7 }); k.noise(d, t + 0.015, { type: 'bandpass', f: 2200, q: 3, a: 0.001, r: 0.02, v: 0.2 }); },
    stone: (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 2200, q: 1.1, a: 0.0008, r: 0.04, v: 0.7 }); k.noise(d, t, { type: 'lowpass', f: 500, a: 0.001, r: 0.05, v: 0.4 }); k.noise(d, t + 0.02, { type: 'highpass', f: 4500, a: 0.002, r: 0.04, v: 0.2 }); },
    metal: (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 2600, q: 2, a: 0.0008, r: 0.04, v: 0.5 }); k.ring(d, t, 520 + Math.random() * 120, 0.25, 0.18, [1, 2.7, 4.6]); k.tone(d, t, { f: 110, fEnd: 70, a: 0.001, r: 0.06, v: 0.3 }); },
    sand: (k, d, t) => { for (let i = 0; i < 3; i++) k.noise(d, t + i * 0.012, { type: 'highpass', f: 2500 + i * 600, a: 0.004, r: 0.05, v: 0.3 }); k.noise(d, t, { type: 'lowpass', f: 600, a: 0.003, r: 0.06, v: 0.3, brown: true }); },
    snow: (k, d, t) => { for (let i = 0; i < 5; i++) k.noise(d, t + i * 0.014, { type: 'bandpass', f: 900 + Math.random() * 1500, q: 1.5, a: 0.003, r: 0.03, v: 0.35 }); k.tone(d, t, { f: 80, fEnd: 50, a: 0.003, r: 0.06, v: 0.25 }); },
    water: (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 1300, fEnd: 450, q: 0.9, a: 0.01, h: 0.02, r: 0.16, v: 0.7 }); k.noise(d, t + 0.04, { type: 'highpass', f: 3500, a: 0.01, r: 0.12, v: 0.2 }); k.tone(d, t + 0.03, { f: 700, fEnd: 1400, a: 0.004, r: 0.04, v: 0.08 }); },
  };
  for (const s in STEP) RECIPES['step_' + s] = R(0.3, STEP[s], 0.8);
  RECIPES.jump = R(0.25, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 800, fEnd: 1500, q: 0.8, a: 0.01, r: 0.1, v: 0.6 }); k.tone(d, t, { f: 110, fEnd: 70, a: 0.002, r: 0.05, v: 0.3 }); });
  RECIPES.land = R(0.4, (k, d, t) => { k.noise(d, t, { type: 'lowpass', f: 700, a: 0.002, h: 0.01, r: 0.16, v: 1, brown: true }); k.tone(d, t, { f: 95, fEnd: 45, a: 0.001, r: 0.12, v: 0.7 }); k.noise(d, t + 0.01, { type: 'bandpass', f: 1500, q: 0.7, a: 0.003, r: 0.08, v: 0.3 }); });
  RECIPES.splash = R(1.0, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 1400, fEnd: 300, q: 0.6, a: 0.01, h: 0.08, r: 0.6, v: 1 }); k.noise(d, t + 0.04, { type: 'highpass', f: 3000, a: 0.02, h: 0.05, r: 0.4, v: 0.4, pan: -0.4 }); k.noise(d, t + 0.06, { type: 'highpass', f: 3200, a: 0.02, h: 0.05, r: 0.4, v: 0.4, pan: 0.4 }); for (let i = 0; i < 6; i++) k.tone(d, t + 0.1 + Math.random() * 0.4, { f: 600 + Math.random() * 900, fEnd: 1500 + Math.random() * 1000, a: 0.003, r: 0.04, v: 0.06 }); });

  // construction
  RECIPES.build_wood = R(0.5, (k, d, t) => { const s = k.drive(d, 1.5); k.tone(s, t, { f: 170, fEnd: 95, a: 0.001, r: 0.16, v: 0.9, type: 'triangle' }); k.noise(s, t, { type: 'bandpass', f: 700, q: 1.3, a: 0.001, h: 0.01, r: 0.13, v: 0.8 }); k.noise(d, t + 0.04, { type: 'bandpass', f: 2400, q: 4, a: 0.001, r: 0.025, v: 0.3 }); k.noise(d, t + 0.09, { type: 'bandpass', f: 2700, q: 4, a: 0.001, r: 0.025, v: 0.22 }); });
  RECIPES.build_stone = R(0.6, (k, d, t) => { const s = k.drive(d, 1.8); k.noise(s, t, { type: 'lowpass', f: 1300, fEnd: 400, a: 0.001, h: 0.02, r: 0.22, v: 1, brown: true }); k.tone(s, t, { f: 105, fEnd: 55, a: 0.001, r: 0.16, v: 0.8 }); k.noise(d, t + 0.02, { type: 'bandpass', f: 1800, fEnd: 900, q: 1, a: 0.01, r: 0.15, v: 0.3 }); });
  RECIPES.build_metal = R(0.9, (k, d, t) => { k.noise(d, t, { type: 'highpass', f: 1800, a: 0.0008, r: 0.03, v: 0.6 }); k.ring(d, t, 330, 0.6, 0.45, [1, 2.32, 4.25, 6.63]); k.tone(d, t, { f: 90, fEnd: 50, a: 0.001, r: 0.15, v: 0.6 }); });
  RECIPES.destroy_wood = R(1.0, (k, d, t) => { const s = k.drive(d, 2); k.noise(s, t, { type: 'lowpass', f: 1400, fEnd: 200, a: 0.002, h: 0.05, r: 0.5, v: 1, brown: true }); for (let i = 0; i < 9; i++) k.noise(d, t + Math.random() * 0.4, { type: 'bandpass', f: 500 + Math.random() * 700, q: 2, a: 0.0008, r: 0.05, v: 0.35, pan: Math.random() - 0.5 }); });
  RECIPES.destroy_stone = R(1.1, (k, d, t) => { const s = k.drive(d, 2.2); k.noise(s, t, { type: 'lowpass', f: 2000, fEnd: 180, a: 0.002, h: 0.06, r: 0.6, v: 1, brown: true }); for (let i = 0; i < 12; i++) k.noise(d, t + Math.random() * 0.5, { type: 'bandpass', f: 1500 + Math.random() * 2500, q: 2.5, a: 0.0005, r: 0.03, v: 0.25, pan: Math.random() - 0.5 }); });
  RECIPES.destroy_metal = R(1.3, (k, d, t) => { RECIPES.destroy_stone.fn(k, d, t); k.ring(d, t, 280, 0.9, 0.35, [1, 2.32, 4.25, 6.63]); });
  RECIPES.edit = R(0.15, (k, d, t) => { k.tone(d, t, { f: 1100, a: 0.001, r: 0.05, v: 0.35, type: 'triangle' }); k.noise(d, t, { type: 'bandpass', f: 3000, q: 5, a: 0.0005, r: 0.015, v: 0.3 }); });
  RECIPES.edit_confirm = R(0.5, (k, d, t) => { RECIPES.build_wood.fn(k, d, t); k.tone(d, t, { f: 1320, a: 0.002, r: 0.12, v: 0.2 }); k.tone(d, t + 0.05, { f: 1760, a: 0.002, r: 0.15, v: 0.15 }); });
  RECIPES.build_fail = R(0.25, (k, d, t) => { k.tone(d, t, { f: 220, a: 0.003, h: 0.04, r: 0.08, v: 0.4, type: 'square', lp: 900 }); k.tone(d, t + 0.07, { f: 165, a: 0.003, h: 0.04, r: 0.08, v: 0.4, type: 'square', lp: 800 }); });

  // retours de combat
  RECIPES.hitmarker = R(0.15, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 3400, q: 5, a: 0.0005, r: 0.035, v: 0.8 }); k.tone(d, t, { f: 1850, a: 0.0005, r: 0.04, v: 0.25, type: 'triangle' }); });
  RECIPES.headshot = R(0.8, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 4200, q: 5, a: 0.0005, r: 0.035, v: 0.7 }); k.tone(d, t, { f: 2093, a: 0.001, r: 0.5, v: 0.35 }); k.tone(d, t, { f: 3136, a: 0.001, r: 0.35, v: 0.22 }); k.tone(d, t, { f: 4186, a: 0.001, r: 0.2, v: 0.12 }); });
  RECIPES.shield_hit = R(0.3, (k, d, t) => { k.tone(d, t, { f: 1700, fEnd: 950, a: 0.0008, r: 0.13, v: 0.35, type: 'triangle' }); k.noise(d, t, { type: 'highpass', f: 5500, a: 0.0008, r: 0.06, v: 0.45 }); k.tone(d, t, { f: 3400, fEnd: 2600, a: 0.0008, r: 0.08, v: 0.08 }); });
  RECIPES.shield_break = R(1.2, (k, d, t) => { for (let i = 0; i < 14; i++) k.tone(d, t + Math.random() * 0.25, { f: 2500 + Math.random() * 4500, a: 0.0008, r: 0.12 + Math.random() * 0.3, v: 0.1, pan: Math.random() * 1.4 - 0.7 }); k.noise(d, t, { type: 'highpass', f: 3500, a: 0.001, h: 0.03, r: 0.35, v: 0.8 }); k.tone(d, t, { f: 1300, fEnd: 250, a: 0.002, h: 0.04, r: 0.45, v: 0.35, type: 'sawtooth', lp: 3000 }); k.noise(d, t, { type: 'lowpass', f: 600, a: 0.002, r: 0.3, v: 0.5, brown: true }); });
  RECIPES.hurt = R(0.4, (k, d, t) => { const s = k.drive(d, 2); k.tone(s, t, { f: 130, fEnd: 55, a: 0.001, r: 0.16, v: 0.9 }); k.noise(s, t, { type: 'lowpass', f: 900, a: 0.001, r: 0.14, v: 0.7, brown: true }); k.noise(d, t, { type: 'bandpass', f: 2200, q: 1.5, a: 0.001, r: 0.05, v: 0.3 }); });
  RECIPES.elim = R(1.0, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 3600, q: 5, a: 0.0005, r: 0.04, v: 0.6 }); [0, 7, 12].forEach((n, i) => { const f = 784 * Math.pow(2, n / 12); k.tone(d, t + i * 0.055, { f, a: 0.002, r: 0.5, v: 0.22, type: 'triangle' }); k.tone(d, t + i * 0.055, { f: f * 2, a: 0.002, r: 0.25, v: 0.08 }); }); k.tone(d, t, { f: 110, fEnd: 55, a: 0.002, r: 0.25, v: 0.5 }); });
  RECIPES.throw = R(0.3, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 700, fEnd: 2400, q: 1.3, a: 0.04, h: 0.02, r: 0.12, v: 0.6 }); });
  RECIPES.bounce = R(0.25, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 1500, q: 3, a: 0.0005, r: 0.04, v: 0.7 }); k.ring(d, t, 1100, 0.1, 0.12, [1, 2.6]); });
  RECIPES.glider_open = R(0.9, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 400, fEnd: 1300, q: 0.7, a: 0.03, h: 0.1, r: 0.5, v: 0.8 }); k.noise(d, t + 0.05, { type: 'lowpass', f: 300, a: 0.001, r: 0.12, v: 0.6, brown: true }); k.noise(d, t + 0.12, { type: 'bandpass', f: 1800, q: 2, a: 0.002, r: 0.06, v: 0.3 }); });

  // interface
  RECIPES.ui_hover = R(0.08, (k, d, t) => { k.tone(d, t, { f: 2600, a: 0.0008, r: 0.025, v: 0.25 }); k.noise(d, t, { type: 'highpass', f: 6000, a: 0.0005, r: 0.01, v: 0.1 }); }, 0.35);
  RECIPES.ui_click = R(0.2, (k, d, t) => { k.tone(d, t, { f: 1250, a: 0.001, r: 0.06, v: 0.4, type: 'triangle' }); k.tone(d, t + 0.035, { f: 1870, a: 0.001, r: 0.09, v: 0.3 }); k.noise(d, t, { type: 'bandpass', f: 4000, q: 4, a: 0.0005, r: 0.012, v: 0.3 }); }, 0.6);
  RECIPES.ui_back = R(0.22, (k, d, t) => { k.tone(d, t, { f: 1250, a: 0.001, r: 0.06, v: 0.4, type: 'triangle' }); k.tone(d, t + 0.045, { f: 830, a: 0.001, r: 0.1, v: 0.35, type: 'triangle' }); }, 0.6);
  RECIPES.ui_play = R(1.2, (k, d, t) => { [0, 4, 7, 12, 16].forEach((n, i) => { const f = 523.25 * Math.pow(2, n / 12); k.tone(d, t + i * 0.06, { f, a: 0.003, h: 0.05, r: 0.6, v: 0.18, type: 'sawtooth', lp: 3200, pan: (i - 2) * 0.25 }); k.tone(d, t + i * 0.06, { f: f * 2, a: 0.003, r: 0.4, v: 0.07 }); }); k.noise(d, t, { type: 'highpass', f: 6000, a: 0.05, h: 0.1, r: 0.6, v: 0.12 }); }, 0.75);
  RECIPES.pickup = R(0.35, (k, d, t) => { k.noise(d, t, { type: 'bandpass', f: 1200, fEnd: 2400, q: 1.5, a: 0.01, r: 0.06, v: 0.4 }); k.tone(d, t + 0.03, { f: 880, a: 0.002, r: 0.12, v: 0.25, type: 'triangle' }); k.tone(d, t + 0.08, { f: 1320, a: 0.002, r: 0.18, v: 0.22, type: 'triangle' }); }, 0.7);

  // sons rendus en plusieurs versions (variété)
  const VARIANTS = { ar: 3, burst: 3, smg: 3, pistol: 3, revolver: 2, pump: 2, tactical: 2, sniper: 2, minigun: 3, silenced: 3, impact_dirt: 3, impact_wood: 3, impact_stone: 3, impact_metal: 3, hit_wood: 3, hit_stone: 3, hit_metal: 2, step_grass: 4, step_wood: 3, step_stone: 3, step_metal: 3, step_sand: 3, step_snow: 3, step_water: 3, build_wood: 2, build_stone: 2, destroy_wood: 2, destroy_stone: 2, explosion: 2, hitmarker: 2 };
  // variation de hauteur à chaque lecture
  const PITCH = { step: 0.14, impact: 0.12, hit_wood: 0.1, hit_stone: 0.1, hit_metal: 0.08, build: 0.08, destroy: 0.08, hitmarker: 0.05, shell: 0.15, bounce: 0.15, ui_hover: 0.04, swing: 0.12, jump: 0.1, land: 0.1 };
  // niveau relatif de chaque son
  const LEVEL = { step: 0.55, ui_hover: 0.5, ui_click: 0.7, ui_back: 0.7, hitmarker: 0.8, headshot: 0.85, shield_hit: 0.8, edit: 0.6, impact: 0.7, whiz: 0.7, empty: 0.7, reload: 0.8, reload_end: 0.8, equip: 0.7, pickup: 0.8, swing: 0.7, jump: 0.6, land: 0.8, shell: 0.4, silenced: 0.8 };
  const HAS_FAR = { ar: 1, burst: 1, smg: 1, pistol: 1, revolver: 1, pump: 1, tactical: 1, sniper: 1, minigun: 1, rocket: 1, explosion: 1 };

  A.buildBank = async function () {
    if (A.bankBuilding || !A.ctx) return;
    A.bankBuilding = true;
    const t0 = performance.now();
    // les armes d'abord (les sons les plus importants)
    const order = Object.keys(RECIPES).sort((a, b) => (GUNS[b.replace('_far', '')] ? 1 : 0) - (GUNS[a.replace('_far', '')] ? 1 : 0));
    for (const key of order) {
      const r = RECIPES[key], n = VARIANTS[key] || 1;
      const list = [];
      for (let i = 0; i < n; i++) {
        try { list.push(await render(r.dur, r.fn, r.peak)); } catch (e) { console.warn('banque son', key, e); break; }
      }
      if (list.length) BANK[key] = list;
      await new Promise((res) => setTimeout(res, 0)); // laisse respirer le jeu
    }
    A.bankReady = true;
    console.log('Banque de sons SDG prête :', Object.keys(BANK).length, 'sons en', Math.round(performance.now() - t0), 'ms');
  };

  function bankKey(name, opts) {
    if (name === 'step') return 'step_' + (STEP[opts.surface] ? opts.surface : 'grass');
    if (name === 'impact') return 'impact_' + (opts.mat === 'wood' || opts.mat === 'stone' || opts.mat === 'metal' ? opts.mat : 'dirt');
    if (name === 'build' || name === 'destroy') return name + '_' + (opts.mat === 'stone' || opts.mat === 'metal' ? opts.mat : 'wood');
    if (name === 'grenade_launcher') return 'grenade_launcher';
    return name;
  }
  const pickBuf = (l) => l[(Math.random() * l.length) | 0];
  function playBuf(buf, dest, t, rate, gain) {
    const s = A.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    if (gain !== 1) { const g = A.ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(dest); } else s.connect(dest);
    s.start(t);
  }
  // renvoie true si la banque a joué le son
  function bankPlay(name, opts, r) {
    if (!A.bankReady && !BANK[bankKey(name, opts)]) return false;
    const key = bankKey(name, opts);
    const list = BANK[key];
    if (!list) return false;
    const base = key.split('_')[0];
    const gun = !!HAS_FAR[name];
    // la réverbe augmente avec la distance (on entend le paysage)
    if (gun || name === 'explosion') {
      const sp0 = spatial(opts.pos, r[0], r[1]);
      if (!sp0) return true;
      opts = Object.assign({}, opts, { reverb: Math.min(0.75, 0.15 + sp0.d / 220) });
    }
    const o = out(opts, r[0], r[1]);
    if (!o) return true;
    const t = A.ctx.currentTime + (opts.delay || 0);
    const pv = PITCH[key] != null ? PITCH[key] : PITCH[base] != null ? PITCH[base] : 0.06;
    const rate = 1 + (Math.random() - 0.5) * pv;
    const lvl = LEVEL[key] != null ? LEVEL[key] : LEVEL[base] != null ? LEVEL[base] : 1;
    let nearG = 1;
    if (HAS_FAR[name] && opts.pos && BANK[name + '_far']) {
      const k = Math.max(0, Math.min(1, (o.sp.d - 18) / 110));
      nearG = 1 - k * 0.9;
      if (k > 0.02) playBuf(pickBuf(BANK[name + '_far']), o.input, t, rate, k * 1.3 * lvl);
    }
    if (nearG > 0.02) playBuf(pickBuf(list), o.input, t, rate, nearG * lvl);
    // pompe / culasse
    if (!opts.noRack && (name === 'pump' || name === 'sniper') && (!opts.pos || o.sp.d < 40)) {
      const rk = BANK[name === 'pump' ? 'pump_rack' : 'bolt'];
      if (rk) playBuf(pickBuf(rk), o.input, t + (name === 'pump' ? 0.42 : 0.72), 1, 0.6);
    }
    return true;
  }
  A.bankPlay = bankPlay;

  // ============================================================
  //  PACK DE SONS PERSO (fichier sons/pack_perso.js)
  // ============================================================
  A.custom = {};
  // ------------------------------------------------------------
  //  SONS DU JEU EN DOSSIERS (sons/<dossier>/fichier) — mêmes sons pour
  //  tout le monde, changés seulement par le créateur sur GitHub.
  // ------------------------------------------------------------
  // dossier -> son du jeu remplacé
  A.FOLDERS = {
    'tir-fusil-pompe': 'pump', 'tir-fusil-assaut': 'ar', 'tir-mitraillette': 'smg', 'tir-pistolet': 'pistol', 'tir-sniper': 'sniper', 'tir-revolver': 'revolver', 'tir-minigun': 'minigun', 'lance-roquettes': 'rocket', 'explosion': 'explosion',
    'rechargement': 'reload', 'potion-bouclier': 'shield', 'boire': 'drink', 'bandage': 'bandage', 'kit-de-soin': 'medkit',
    'mort': 'death', 'victoire': 'victory', 'elimination': 'elim', 'touche': 'hitmarker', 'tir-dans-la-tete': 'headshot', 'bouclier-casse': 'shield_break',
    'construction': 'build', 'edition': 'edit', 'pioche': 'swing', 'coffre': 'chest_open', 'ramasser': 'pickup', 'pas': 'step', 'saut': 'jump', 'atterrissage': 'land',
    'planeur': 'glider_open', 'bus-klaxon': 'bus_horn', 'saut-du-bus': 'bus_jump', 'tempete-alerte': 'storm_warning', 'clic-menu': 'ui_click', 'jouer': 'ui_play', 'niveau-superieur': 'levelup',
    'musique-danse-house': 'emote_house', 'musique-danse-disco': 'emote_disco', 'musique-danse-balancier': 'emote_floss', 'musique-danse-hype': 'emote_hype', 'musique-danse-chill': 'emote_chill', 'musique-danse-pompes': 'emote_march', 'demande-ami': 'friend_request', 'invitation-groupe': 'party_invite',
  };
  // sons qui ont leur propre branchement dans le jeu (les autres remplacent le son du même nom)
  const HOOKED = { pump: 1, shield: 1, death: 1, victory: 1, emote_house: 1, emote_disco: 1, emote_floss: 1, emote_hype: 1, emote_chill: 1, emote_march: 1, friend_request: 1, party_invite: 1 };
  A.custom = A.custom || {}; A.customGain = {};
  function addCustom(k, buf) {
    // volume confortable : même niveau pour tous les sons, sans pic qui fait mal aux oreilles
    let peak = 0, sum = 0, n = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i += 4) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += a * a; n++; } }
    const rms = Math.sqrt(sum / Math.max(1, n)) || 0.1;
    A.customGain[k] = Math.min(0.85 / Math.max(peak, 0.01), 0.14 / rms, 4);
    A.custom[k] = buf;
  }
  function decodeInto(k, ab) { return A.ctx.decodeAudioData(ab).then((buf) => addCustom(k, buf)).catch((e) => console.warn('son', k, e)); }
  A.loadCustom = function () {
    if (!A.ctx) return;
    // 1) sons du dépôt GitHub (dossier sons/, liste dans sons/sons.json)
    if (location.protocol.startsWith('http')) {
      fetch('sons/sons.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then((list) => {
        if (!list) return;
        for (const e of list) {
          const key = A.FOLDERS[e.dossier]; if (!key || !e.fichier) continue;
          fetch('sons/' + encodeURIComponent(e.dossier) + '/' + encodeURIComponent(e.fichier)).then((r) => r.ok ? r.arrayBuffer() : null).then((ab) => { if (ab) decodeInto(HOOKED[key] ? key : 'o:' + key, ab); });
        }
      }).catch(() => {});
    }
    // 2) pack local (version .zip pour jouer chez soi)
    const P = G.CustomSounds;
    if (!P) return;    for (const k in P) {
      try {
        const b64 = P[k].split(',')[1], bin = atob(b64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        decodeInto(k, u.buffer);
      } catch (e) { console.warn('son perso', k, e); }
    }
  };
  A.hasCustom = (k) => !!A.custom[k];
  // joue un son perso (spatialisé si pos) ; renvoie un objet pour pouvoir l'arrêter
  A.playCustom = function (k, opts) {
    opts = opts || {};
    if (!A.ready || !A.ctx || A.ctx.state !== 'running' || !A.hasCustom(k)) return null;
    const r = opts.range || [12, 250];
    const o = out(opts, r[0], r[1]);
    if (!o) return null;
    const s = A.ctx.createBufferSource(); s.buffer = A.custom[k];
    if (opts.rate) s.playbackRate.value = opts.rate;
    if (opts.loop) s.loop = true;
    const lv = A.customGain[k] || 1;
    const g = A.ctx.createGain(); g.gain.value = lv;
    s.connect(g); g.connect(o.input);
    const t = A.ctx.currentTime + (opts.delay || 0);
    s.start(t);
    if (opts.maxDur) { g.gain.setValueAtTime(lv, t + Math.max(0, opts.maxDur - 0.35)); g.gain.linearRampToValueAtTime(0.0001, t + opts.maxDur); s.stop(t + opts.maxDur + 0.05); }
    return { stop: () => { try { const n = A.ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + 0.12); s.stop(n + 0.15); } catch (e) {} } };
  };

  // ---------- sons en boucle contrôlables ----------
  A.loop = function (name) {
    if (!A.ready) return null;
    if (A.loops[name]) return A.loops[name];
    const c = A.ctx;
    const g = c.createGain(); g.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (pan) { g.connect(pan); pan.connect(A.sfxBus); } else g.connect(A.sfxBus);
    const L = { gain: g, pan, nodes: [], target: 0, name };
    const n = c.createBufferSource(); n.buffer = A.noise; n.loop = true; n.start();
    if (name === 'wind') {
      const f = filt('bandpass', 600, 0.6); n.connect(f); f.connect(g); L.filter = f;
    } else if (name === 'storm') {
      const nb = c.createBufferSource(); nb.buffer = A.brown; nb.loop = true; nb.start();
      const f = filt('lowpass', 380, 0.8); nb.connect(f); f.connect(g);
      const f2 = filt('bandpass', 1800, 0.5); const g2 = c.createGain(); g2.gain.value = 0.12; n.connect(f2); f2.connect(g2); g2.connect(g);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.15; const lg = c.createGain(); lg.gain.value = 150; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      L.nodes.push(nb, lfo);
      L.filter = f;
    } else if (name === 'chest') {
      n.disconnect && 0;
      const base = 523.25;
      [1, 1.26, 1.5, 2].forEach((m, i) => {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = base * m * (i === 3 ? 1.002 : 1);
        const og = c.createGain(); og.gain.value = 0.05;
        const trem = c.createOscillator(); trem.frequency.value = 5 + i * 1.3; const tg = c.createGain(); tg.gain.value = 0.03;
        trem.connect(tg); tg.connect(og.gain); trem.start();
        o.connect(og); og.connect(g); o.start(); L.nodes.push(o, trem);
      });
      const f = filt('highpass', 7000, 0.5); const ng = c.createGain(); ng.gain.value = 0.05; n.connect(f); f.connect(ng); ng.connect(g);
    } else if (name === 'bus') {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 52; const f = filt('lowpass', 260, 1.5);
      o.connect(f); f.connect(g); o.start(); L.nodes.push(o);
      const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 26; const g2 = c.createGain(); g2.gain.value = 0.3; o2.connect(g2); g2.connect(f); o2.start(); L.nodes.push(o2);
      const nf = filt('bandpass', 900, 0.5); const ng = c.createGain(); ng.gain.value = 0.3; n.connect(nf); nf.connect(ng); ng.connect(g);
    } else if (name === 'engine') {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40; const f = filt('lowpass', 500, 2);
      o.connect(f); f.connect(g); o.start(); L.nodes.push(o); L.osc = o; L.filter = f;
      const nf = filt('bandpass', 600, 0.8); const ng = c.createGain(); ng.gain.value = 0.15; n.connect(nf); nf.connect(ng); ng.connect(g);
    } else if (name === 'ocean') {
      const nb = c.createBufferSource(); nb.buffer = A.brown; nb.loop = true; nb.start();
      const f = filt('lowpass', 600, 0.5); nb.connect(f); f.connect(g);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.12; const lg = c.createGain(); lg.gain.value = 0.5;
      const amp = c.createGain(); amp.gain.value = 0.5; f.disconnect(); f.connect(amp); amp.connect(g); lfo.connect(lg); lg.connect(amp.gain); lfo.start();
      L.nodes.push(nb, lfo);
    } else if (name === 'minigun_spin') {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 90; const f = filt('bandpass', 700, 2);
      o.connect(f); f.connect(g); o.start(); L.nodes.push(o); L.osc = o;
    } else if (name === 'rain') {
      const f = filt('highpass', 700, 0.5); const f2 = filt('lowpass', 5200, 0.4); n.connect(f); f.connect(f2); f2.connect(g); L.filter = f2;
      const nb = c.createBufferSource(); nb.buffer = A.brown; nb.loop = true; nb.start(); const lf = filt('lowpass', 300, 0.6); const lg = c.createGain(); lg.gain.value = 0.6; nb.connect(lf); lf.connect(lg); lg.connect(g); L.nodes.push(nb);
    } else if (name === 'zipline') {
      const f = filt('bandpass', 2400, 1.2); n.connect(f); f.connect(g);
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 820; const og = c.createGain(); og.gain.value = 0.05; o.connect(og); og.connect(g); o.start(); L.nodes.push(o); L.osc = o;
    } else if (name === 'tornado') {
      // grondement grave + sifflement du vent qui ondule
      const nb = c.createBufferSource(); nb.buffer = A.brown; nb.loop = true; nb.start();
      const f = filt('lowpass', 260, 0.9); nb.connect(f); f.connect(g);
      const f2 = filt('bandpass', 700, 0.9); const g2 = c.createGain(); g2.gain.value = 0.35; n.connect(f2); f2.connect(g2); g2.connect(g);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.35; const lg = c.createGain(); lg.gain.value = 320; lfo.connect(lg); lg.connect(f2.frequency); lfo.start();
      L.nodes.push(nb, lfo);
    } else if (name === 'fire') {
      const f = filt('lowpass', 900, 0.5); n.connect(f); f.connect(g);
    }
    L.nodes.push(n);
    A.loops[name] = L;
    return L;
  };
  const AMBIENT = { storm: 1, rain: 1, wind: 1, tornado: 1, ocean: 1 };
  A.ambVol = () => (G.Store && G.Store.data && G.Store.data.settings.volAmbience != null ? G.Store.data.settings.volAmbience : 0.6);
  A.setLoop = function (name, vol, pan, param) {
    if (!A.ready || A.ctx.state !== 'running') return;
    const L = A.loop(name);
    if (!L) return;
    const t = A.ctx.currentTime;
    if (AMBIENT[name]) vol *= A.ambVol();
    L.gain.gain.setTargetAtTime(Math.max(0, vol), t, 0.08);
    if (L.pan && pan != null) L.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
    if (param != null) {
      if (name === 'wind' && L.filter) L.filter.frequency.setTargetAtTime(300 + param * 1500, t, 0.1);
      if (name === 'rain' && L.filter) L.filter.frequency.setTargetAtTime(5200 - param * 3800, t, 0.2);
      if (name === 'zipline' && L.osc) L.osc.frequency.setTargetAtTime(600 + param * 500, t, 0.1);
      if ((name === 'engine' || name === 'minigun_spin') && L.osc) L.osc.frequency.setTargetAtTime(name === 'engine' ? 35 + param * 90 : 60 + param * 140, t, 0.05);
      if (name === 'engine' && L.filter) L.filter.frequency.setTargetAtTime(300 + param * 1200, t, 0.05);
    }
  };
  A.stopAllLoops = function () {
    for (const k in A.loops) A.setLoop(k, 0);
  };
  // Pan/gain spatial d'une position pour les boucles
  A.spatialOf = function (pos, ref, maxD) {
    return spatial(pos, ref, maxD);
  };

  // ============================================================
  //  Musique : séquenceur simple (pas = double-croche)
  // ============================================================
  const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function instNote(inst, t, midi, dur, vel, dest) {
    const c = A.ctx;
    const f = NOTE(midi);
    if (inst === 'bass') {
      const o = osc('sawtooth', f, t, dur + 0.1);
      const fl = filt('lowpass', 300 + vel * 900, 3);
      fl.frequency.setValueAtTime(1800 * vel, t); fl.frequency.exponentialRampToValueAtTime(220, t + dur);
      const e = env(t, 0.005, dur * 0.6, dur * 0.5, 0.35 * vel);
      chain(o, fl, e, dest);
    } else if (inst === 'lead') {
      const o1 = osc('square', f, t, dur + 0.2), o2 = osc('sawtooth', f, t, dur + 0.2); o2.detune.value = 8;
      const fl = filt('lowpass', 2600, 1);
      const e = env(t, 0.01, dur * 0.7, 0.2, 0.09 * vel);
      o1.connect(fl); o2.connect(fl); chain(fl, e, dest);
    } else if (inst === 'pluck') {
      const o = osc('triangle', f, t, dur + 0.3);
      const e = env(t, 0.002, 0.02, 0.25 + dur * 0.3, 0.16 * vel);
      chain(o, e, dest);
      const o2 = osc('sine', f * 2, t, 0.3); const e2 = env(t, 0.002, 0, 0.15, 0.05 * vel); chain(o2, e2, dest);
    } else if (inst === 'pad') {
      [-6, 6].forEach((dt) => {
        const o = osc('sawtooth', f, t, dur + 0.6); o.detune.value = dt;
        const fl = filt('lowpass', 1200, 0.5);
        const e = env(t, 0.25, dur, 0.5, 0.035 * vel);
        chain(o, fl, e, dest);
      });
    } else if (inst === 'brass') {
      const o = osc('sawtooth', f, t, dur + 0.3), o2 = osc('sawtooth', f * 1.003, t, dur + 0.3);
      const fl = filt('lowpass', 600, 1.2);
      fl.frequency.setValueAtTime(600, t); fl.frequency.linearRampToValueAtTime(3200 * vel, t + 0.06); fl.frequency.linearRampToValueAtTime(1600, t + dur);
      const e = env(t, 0.03, dur * 0.8, 0.25, 0.1 * vel);
      o.connect(fl); o2.connect(fl); chain(fl, e, dest);
    } else if (inst === 'bell') {
      [1, 2.01, 3.99].forEach((m, i) => { const o = osc('sine', f * m, t, 1.2); const e = env(t, 0.002, 0, 0.9 / (i + 1), 0.08 * vel / (i + 1)); chain(o, e, dest); });
    } else if (inst === 'kick') {
      const o = osc('sine', 150, t, 0.4); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const e = env(t, 0.001, 0.02, 0.25, 0.9 * vel); chain(o, e, dest);
    } else if (inst === 'snare') {
      burst(dest, t, { type: 'highpass', f: 1500, a: 0.001, h: 0.01, r: 0.15, v: 0.35 * vel });
      tone(dest, t, { f: 220, fEnd: 150, a: 0.001, h: 0, r: 0.08, v: 0.3 * vel, type: 'triangle' });
    } else if (inst === 'clap') {
      for (let i = 0; i < 3; i++) burst(dest, t + i * 0.012, { type: 'bandpass', f: 1400, q: 1, a: 0.001, h: 0.005, r: 0.08, v: 0.3 * vel });
    } else if (inst === 'hat') {
      burst(dest, t, { type: 'highpass', f: 7500, a: 0.001, h: 0, r: 0.04 + (dur > 0.2 ? 0.15 : 0), v: 0.15 * vel });
    } else if (inst === 'crash') {
      burst(dest, t, { type: 'highpass', f: 5000, a: 0.001, h: 0.05, r: 1.5, v: 0.3 * vel });
    }
  }

  // Construit un morceau à partir d'accords
  function song(def) {
    return def;
  }

  // Thème du menu : énergique, progression Am-F-C-G
  function buildMenuTheme() {
    const tracks = [];
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
    const bars = chords.length;
    const notes = { bass: [], pad: [], pluck: [], kick: [], snare: [], hat: [], lead: [] };
    for (let b = 0; b < bars; b++) {
      const ch = chords[b];
      const s0 = b * 16;
      notes.pad.push([s0, ch[0] + 12, 16, 0.8], [s0, ch[1] + 12, 16, 0.8], [s0, ch[2] + 12, 16, 0.8]);
      const root = ch[0] - 12;
      [0, 3, 6, 8, 10, 12, 14].forEach((s, i) => notes.bass.push([s0 + s, root + (i === 4 ? 12 : 0), 2, i === 0 ? 1 : 0.8]));
      for (let s = 0; s < 16; s += 2) notes.pluck.push([s0 + s, ch[(s / 2) % 3] + 24, 1, 0.7 + ((s / 2) % 4 === 0 ? 0.3 : 0)]);
      [0, 4, 8, 12].forEach((s) => notes.kick.push([s0 + s, 36, 1, 1]));
      [4, 12].forEach((s) => notes.snare.push([s0 + s, 40, 1, 1]));
      for (let s = 2; s < 16; s += 4) notes.hat.push([s0 + s, 42, 1, 0.9]);
      for (let s = 0; s < 16; s += 1) if (s % 2 === 1) notes.hat.push([s0 + s, 42, 1, 0.4]);
    }
    const mel = [[0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 74, 2], [8, 76, 4], [12, 79, 4],
      [16, 77, 3], [19, 76, 1], [20, 74, 2], [22, 72, 2], [24, 74, 6], [30, 72, 2],
      [32, 72, 3], [35, 74, 1], [36, 76, 2], [38, 79, 2], [40, 81, 4], [44, 79, 4],
      [48, 77, 2], [50, 76, 2], [52, 74, 4], [56, 76, 8]];
    for (let rep = 0; rep < 2; rep++) mel.forEach((m) => notes.lead.push([m[0] + rep * 64, m[1], m[2], 0.9]));
    for (const k in notes) tracks.push({ inst: k, notes: notes[k] });
    return { bpm: 118, steps: bars * 16, tracks, loop: true };
  }

  function buildVictoryTheme() {
    const notes = { brass: [], pad: [], kick: [], snare: [], crash: [], bell: [], bass: [] };
    const mel = [[0, 67, 2], [2, 67, 1], [3, 67, 1], [4, 72, 6], [10, 72, 2], [12, 76, 4],
      [16, 74, 2], [18, 72, 2], [20, 74, 2], [22, 76, 2], [24, 79, 8],
      [32, 81, 4], [36, 79, 4], [40, 76, 4], [44, 77, 4], [48, 79, 12]];
    mel.forEach((m) => { notes.brass.push([m[0], m[1], m[2], 1]); notes.brass.push([m[0], m[1] - 12, m[2], 0.7]); });
    const ch = [[48, 55, 64], [53, 57, 65], [55, 59, 67], [48, 55, 64]];
    ch.forEach((c, i) => { c.forEach((n) => notes.pad.push([i * 16, n + 12, 16, 1])); notes.bass.push([i * 16, c[0] - 12, 8, 1], [i * 16 + 8, c[0] - 12, 8, 0.8]); });
    for (let s = 0; s < 64; s += 4) notes.kick.push([s, 36, 1, 1]);
    for (let s = 4; s < 64; s += 8) notes.snare.push([s, 40, 1, 1]);
    notes.crash.push([0, 49, 1, 1], [32, 49, 1, 1], [48, 49, 1, 1]);
    [79, 84, 88, 91].forEach((n, i) => notes.bell.push([48 + i * 2, n, 4, 1]));
    const tracks = [];
    for (const k in notes) tracks.push({ inst: k, notes: notes[k] });
    return { bpm: 104, steps: 64, tracks, loop: false };
  }

  function buildDefeatTheme() {
    const notes = { pad: [], bell: [], bass: [] };
    [[57, 60, 64], [53, 57, 60], [52, 55, 59], [45, 52, 57]].forEach((c, i) => { c.forEach((n) => notes.pad.push([i * 8, n, 8, 0.8])); notes.bass.push([i * 8, c[0] - 12, 8, 0.6]); });
    [[0, 76], [4, 74], [8, 72], [12, 71], [16, 69], [20, 67], [24, 69]].forEach((m) => notes.bell.push([m[0], m[1], 4, 0.8]));
    const tracks = [];
    for (const k in notes) tracks.push({ inst: k, notes: notes[k] });
    return { bpm: 80, steps: 32, tracks, loop: false };
  }

  // Fin de partie : boucle tendue (ré mineur), basse pulsée et cordes en staccato
  function buildEndgameTheme() {
    const notes = { bass: [], pluck: [], pad: [], kick: [], snare: [], hat: [], lead: [], crash: [] };
    const prog = [[50, 53, 57], [46, 50, 53], [48, 52, 55], [45, 49, 52]]; // Dm - Bb - C - A
    const bars = 8;
    for (let b = 0; b < bars; b++) {
      const ch = prog[b % 4], o = b * 16;
      for (let s = 0; s < 16; s += 2) notes.bass.push([o + s, ch[0] - 12, 1.5, s % 4 === 0 ? 1 : 0.75]);
      for (let s = 0; s < 16; s++) if (s % 4 !== 3) notes.pluck.push([o + s, ch[s % 3] + 12 + (s % 8 === 6 ? 12 : 0), 0.6, s % 4 === 0 ? 0.8 : 0.5]);
      ch.forEach((n) => notes.pad.push([o, n + 12, 16, 0.45]));
      [0, 6, 10].forEach((s) => notes.kick.push([o + s, 36, 1, 1]));
      [4, 12].forEach((s) => notes.snare.push([o + s, 40, 1, b >= 4 ? 1 : 0.7]));
      for (let s = 0; s < 16; s += 2) notes.hat.push([o + s, 42, 1, 0.5]);
      if (b === 7) [8, 10, 12, 13, 14, 15].forEach((s) => notes.snare.push([o + s, 40, 1, 0.6 + s * 0.02]));
    }
    notes.crash.push([0, 49, 1, 0.7], [64, 49, 1, 0.8]);
    [[64, 74, 4], [68, 72, 2], [70, 69, 2], [72, 70, 6], [78, 69, 2], [80, 72, 4], [84, 74, 2], [86, 76, 2], [88, 77, 6], [94, 76, 2],
      [96, 74, 4], [100, 72, 2], [102, 70, 2], [104, 69, 8], [112, 73, 4], [116, 76, 4], [120, 81, 8]].forEach((m) => notes.lead.push([m[0], m[1], m[2], 0.7]));
    const tracks = [];
    for (const k in notes) tracks.push({ inst: k, notes: notes[k] });
    return { bpm: 138, steps: bars * 16, tracks, loop: true };
  }

  // Petites boucles pour les emotes
  A.emoteSongs = {};
  function buildEmoteSong(style) {
    const notes = { kick: [], snare: [], hat: [], bass: [], pluck: [], lead: [], clap: [] };
    let bpm = 120, bars = 2;
    const pat = (arr, inst, midi, len, vel) => arr.forEach((s) => notes[inst].push([s, midi, len || 1, vel || 1]));
    if (style === 'disco') {
      bpm = 124;
      for (let b = 0; b < bars; b++) { const o = b * 16; pat([0, 4, 8, 12].map((s) => s + o), 'kick', 36); pat([2, 6, 10, 14].map((s) => s + o), 'hat', 42, 3); pat([4, 12].map((s) => s + o), 'clap', 39);
        [0, 2, 3, 6, 8, 10, 11, 14].forEach((s, i) => notes.bass.push([o + s, (b ? 41 : 45) + (i % 2 ? 12 : 0), 1, 0.9])); }
      [[0, 69], [3, 72], [6, 76], [8, 74], [11, 72], [14, 69], [16, 65], [19, 69], [22, 72], [24, 74], [28, 72]].forEach((m) => notes.pluck.push([m[0], m[1], 2, 1]));
    } else if (style === 'floss') {
      bpm = 132;
      for (let b = 0; b < bars; b++) { const o = b * 16; pat([0, 6, 8, 14].map((s) => s + o), 'kick', 36); pat([4, 12].map((s) => s + o), 'snare', 40); for (let s = 0; s < 16; s += 2) notes.hat.push([o + s, 42, 1, 0.8]);
        [0, 3, 6, 8, 11, 14].forEach((s) => notes.bass.push([o + s, 38, 1, 1])); }
      [[0, 74], [2, 74], [4, 77], [6, 74], [8, 72], [10, 69], [16, 74], [18, 74], [20, 77], [22, 79], [24, 77], [26, 74]].forEach((m) => notes.lead.push([m[0], m[1], 2, 1]));
    } else if (style === 'chill') {
      bpm = 90;
      for (let b = 0; b < bars; b++) { const o = b * 16; pat([0, 10].map((s) => s + o), 'kick', 36); pat([4, 12].map((s) => s + o), 'snare', 40, 1, 0.6); for (let s = 0; s < 16; s += 2) notes.hat.push([o + s, 42, 1, 0.5]); }
      [[0, 60], [0, 64], [0, 67], [16, 57], [16, 60], [16, 64]].forEach((m) => notes.pluck.push([m[0], m[1] + 12, 8, 0.8]));
      [[0, 48], [8, 48], [16, 45], [24, 45]].forEach((m) => notes.bass.push([m[0], m[1], 6, 0.8]));
    } else if (style === 'march') {
      bpm = 110;
      for (let b = 0; b < bars; b++) { const o = b * 16; pat([0, 8].map((s) => s + o), 'kick', 36); pat([4, 6, 12, 13, 14].map((s) => s + o), 'snare', 40, 1, 0.8); }
      [[0, 67], [4, 67], [6, 69], [8, 71], [12, 67], [16, 72], [20, 71], [24, 69], [28, 67]].forEach((m) => notes.lead.push([m[0], m[1], 3, 1]));
    } else { // 'hype'
      bpm = 140;
      for (let b = 0; b < bars; b++) { const o = b * 16; pat([0, 4, 8, 12].map((s) => s + o), 'kick', 36); pat([4, 12].map((s) => s + o), 'clap', 39); for (let s = 0; s < 16; s++) notes.hat.push([o + s, 42, 1, s % 2 ? 0.4 : 0.8]);
        for (let s = 0; s < 16; s += 2) notes.bass.push([o + s, s % 4 ? 43 : 31, 1, 1]); }
      [[0, 79], [2, 79], [4, 82], [6, 79], [8, 77], [10, 74], [12, 77], [14, 79], [16, 79], [18, 79], [20, 84], [22, 82], [24, 79], [28, 77]].forEach((m) => notes.lead.push([m[0], m[1], 1.5, 1]));
    }
    const tracks = [];
    for (const k in notes) if (notes[k].length) tracks.push({ inst: k, notes: notes[k] });
    return { bpm, steps: bars * 16, tracks, loop: true };
  }

  const SONGS = {};
  function getSong(name) {
    if (SONGS[name]) return SONGS[name];
    if (name === 'menu') SONGS[name] = buildMenuTheme();
    else if (name === 'victory') SONGS[name] = buildVictoryTheme();
    else if (name === 'defeat') SONGS[name] = buildDefeatTheme();
    else if (name === 'endgame') SONGS[name] = buildEndgameTheme();
    else if (name.startsWith('emote_')) SONGS[name] = buildEmoteSong(name.slice(6));
    return SONGS[name];
  }

  A.playMusic = function (name, opts) {
    if (!A.ready) return;
    opts = opts || {};
    if (A.music && A.music.name === name && !A.music.stopped) return;
    A.stopMusic(0.4);
    const def = getSong(name);
    if (!def) return;
    const c = A.ctx;
    const bus = c.createGain(); bus.gain.value = 0;
    bus.gain.setTargetAtTime(opts.vol || 1, c.currentTime, 0.3);
    bus.connect(opts.pos ? A.sfxBus : A.musicBus);
    const m = { name, def, bus, step: 0, nextTime: c.currentTime + 0.1, stopped: false, pos: opts.pos || null };
    const stepDur = 60 / def.bpm / 4;
    // index des notes par pas
    const byStep = {};
    def.tracks.forEach((tr) => tr.notes.forEach((n) => { (byStep[n[0]] = byStep[n[0]] || []).push([tr.inst, n[1], n[2], n[3]]); }));
    m.timer = setInterval(() => {
      if (m.stopped) return;
      while (m.nextTime < c.currentTime + 0.25) {
        const list = byStep[m.step];
        if (list) for (const n of list) instNote(n[0], m.nextTime, n[1], n[2] * stepDur, n[3], bus);
        m.step++;
        m.nextTime += stepDur;
        if (m.step >= def.steps) {
          if (def.loop) m.step = 0;
          else { m.stopped = true; setTimeout(() => A.stopMusicObj(m, 1.5), 2500); break; }
        }
      }
    }, 50);
    A.music = m;
    return m;
  };
  A.stopMusicObj = function (m, fade) {
    if (!m) return;
    m.stopped = true;
    clearInterval(m.timer);
    const c = A.ctx;
    m.bus.gain.setTargetAtTime(0, c.currentTime, fade || 0.3);
    setTimeout(() => { try { m.bus.disconnect(); } catch (e) {} }, 3000);
  };
  A.stopMusic = function (fade) {
    if (A.music) { A.stopMusicObj(A.music, fade); A.music = null; }
  };
  // musique d'emote positionnelle (volume ajusté par l'appelant)
  A.setMusicVolume = function (v) { if (A.music) A.music.bus.gain.setTargetAtTime(v, A.ctx.currentTime, 0.1); };
})();
