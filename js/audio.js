// Fully synthesized audio: rain bed, speed wind, generative dark-synth score, and every SFX.
import { SETTINGS } from './input.js';

export class Audio {
  constructor() { this.ctx = null; this.started = false; }
  start() {
    if (this.started) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.started = true;
    this.muted = /[?&]mute/.test(location.search);
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : SETTINGS.volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // reverb (generated impulse)
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(3.2, 2.4);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.35; this.verbIn.connect(this.verb); this.verb.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master); this.sfx.connect(this.verbIn);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = SETTINGS.music * 0.5; this.musicBus.connect(this.master);
    const mv = ctx.createGain(); mv.gain.value = 0.6; this.musicBus.connect(mv); mv.connect(this.verbIn);
    this.noise = this.noiseBuffer(4);
    // rain bed
    this.rain = this.loopNoise(0.22, [{ type: 'highpass', f: 400 }, { type: 'lowpass', f: 7000 }]);
    this.rainLow = this.loopNoise(0.12, [{ type: 'lowpass', f: 380 }]);
    // wind (speed)
    this.wind = this.loopNoise(0, [{ type: 'bandpass', f: 600, q: 0.7 }]);
    this.windF = this.wind.filters[0];
    // tether whine (tension)
    this.whine = ctx.createOscillator(); this.whine.type = 'sawtooth'; this.whine.frequency.value = 220;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1400; wf.Q.value = 6;
    this.whineG = ctx.createGain(); this.whineG.gain.value = 0; this.whine.connect(wf); wf.connect(this.whineG); this.whineG.connect(this.sfx); this.whine.start();
    // drone hum
    this.hum = ctx.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 92;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 500;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(this.hum.frequency); lfo.start();
    this.humG = ctx.createGain(); this.humG.gain.value = 0; this.hum.connect(hf); hf.connect(this.humG); this.humG.connect(this.sfx); this.hum.start();
    if (this.sampleTheme) this.useSamples(this.sampleTheme);
    if (!this.musicOff) this.music();
  }
  // ---- recorded samples (platformer). Falls back to the synth versions until they load.
  async useSamples(theme = 'city') {
    this.sampleTheme = theme; if (!this.ctx) return;
    this.rain.g.gain.value = 0; this.rainLow.g.gain.value = 0; this.buf = this.buf || {};
    const names = ['jump', 'dash', 'land', 'death', 'attach', 'moverstart', 'release', 'shard', 'crystal', 'crumble', 'spring', 'goal', 'ui', 'slam', 'launch', 'walljump'];
    await Promise.all(names.map(async n => { try { const r = await fetch(`/tetherfall/assets/sfx/${n}.mp3`); this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { } }));
    // ambience: each place has its own bed. Wind is only heard where the air is actually moving (setWind).
    const loop = async (file, gain) => { try { const r = await fetch(`/tetherfall/assets/sfx/${file}.mp3`); const b = await this.ctx.decodeAudioData(await r.arrayBuffer()); const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true; const g = this.ctx.createGain(); g.gain.value = gain; src.connect(g); g.connect(this.master); src.start(); return g; } catch { return null; } };
    if (theme === 'desert') loop('amb-desert', 0.4); else if (theme === 'temple') loop('amb-temple', 0.4);
    this.windBed = await loop('amb-wind', 0);
    this.ambience(theme);
    // chapter music dropped in by the artist (Downloads/Tetherfall Assets/music/<id>.mp3) replaces the generative score
    if (this.musicUrl) { try { const r = await fetch(this.musicUrl); if (r.ok) { const b = await this.ctx.decodeAudioData(await r.arrayBuffer()); this.musicOff = true; const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true; src.connect(this.musicBus); src.start(); } } catch { } }
  }
  // how hard the wind is blowing where the runner stands, 0..1 (gusts fade in and out)
  setWind(k) { if (this.windBed && this.ctx) this.windBed.gain.setTargetAtTime(Math.min(1, Math.max(0, k)) * 0.28, this.ctx.currentTime, 0.35); }
  // synthesized beds: quiet, place-specific, with occasional small events (drips, bubbles, birds, pings)
  ambience(theme) {
    if (this.ambOn || !this.ctx) return; this.ambOn = true; const ctx = this.ctx;
    const bed = (gain, filters) => this.loopNoise(gain, filters);
    const drone = (f, vol, type = 'sine') => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(this.master); o.start(); return o; };
    const every = (min, max, fn) => { const go = () => { if (ctx.state === 'running' && document.visibilityState === 'visible') fn(); setTimeout(go, (min + Math.random() * (max - min)) * 1000); }; setTimeout(go, min * 1000); };
    const R = (a, b) => a + Math.random() * (b - a);
    if (theme === 'ocean') { // muffled deep water, slow swell, bubbles
      const b = bed(0.2, [{ type: 'lowpass', f: 260 }]); const l = ctx.createOscillator(); l.frequency.value = 0.13; const lg = ctx.createGain(); lg.gain.value = 0.07; l.connect(lg); lg.connect(b.g.gain); l.start();
      drone(46, 0.035);
      every(1.2, 4.5, () => { const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) { const f = R(500, 1100); this.tone('sine', f, f * 1.9, 0.07, 0.035, this.sfx, i * R(0.05, 0.11)); } });
    } else if (theme === 'caves') { // near silence, a low breath of air, water dripping somewhere
      bed(0.05, [{ type: 'lowpass', f: 140 }]);
      every(1.4, 5, () => { const f = R(1300, 2300); this.tone('sine', f, f * 0.8, 0.09, 0.05); if (Math.random() < 0.4) this.tone('sine', f * 0.75, f * 0.6, 0.08, 0.03, this.sfx, 0.16); });
    } else if (theme === 'canopy') { // leaves, insects, birds calling
      bed(0.028, [{ type: 'bandpass', f: 3600, q: 0.6 }]); bed(0.02, [{ type: 'highpass', f: 6500 }]);
      every(1.5, 5, () => { const base = R(2200, 4200), n = 2 + Math.floor(Math.random() * 4), d = R(0.09, 0.16); for (let i = 0; i < n; i++) this.tone('sine', base * R(0.95, 1.05), base * R(1.15, 1.5), 0.07, 0.03, this.sfx, i * d); });
      every(6, 14, () => { const f = R(700, 1100); this.tone('sine', f, f * 0.7, 0.35, 0.03); this.tone('sine', f * 0.9, f * 0.62, 0.4, 0.025, this.sfx, 0.45); });
    } else if (theme === 'sky') { // open, bright air and far-off chimes
      bed(0.03, [{ type: 'bandpass', f: 900, q: 0.4 }]);
      every(3, 8, () => { const notes = [880, 987.8, 1174.7, 1318.5, 1568], n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const f = notes[Math.floor(Math.random() * notes.length)]; this.tone('sine', f, f, 0.9, 0.022, this.sfx, i * R(0.18, 0.4)); } });
    } else if (theme === 'space') { // the station's hull: deep hum, the odd electronic tick
      drone(55, 0.05); drone(82.6, 0.03); drone(110.4, 0.012, 'triangle'); bed(0.012, [{ type: 'highpass', f: 5000 }]);
      every(4, 11, () => { const f = R(1400, 2600); this.tone('square', f, f, 0.03, 0.012); if (Math.random() < 0.5) this.tone('square', f * 1.5, f * 1.5, 0.03, 0.01, this.sfx, 0.09); });
    } else if (theme === 'planet') { // alien stillness: a slow shimmering chord
      drone(98, 0.035); drone(146.8, 0.02); drone(196.5, 0.012);
      every(3, 7, () => { const f = [392, 440, 587.3, 659.3][Math.floor(Math.random() * 4)]; this.tone('sine', f, f * 1.01, 1.6, 0.02); });
    } else if (theme === 'snow') { // cold, thin air (the gusts themselves come from setWind)
      bed(0.02, [{ type: 'bandpass', f: 1400, q: 0.5 }]);
    } else if (theme === 'city' || !theme) { // a dead city at dusk: distant low rumble, metal ticking as it cools
      bed(0.07, [{ type: 'lowpass', f: 110 }]); drone(61, 0.018);
      every(3, 9, () => { const f = R(260, 520); this.tone('triangle', f, f * 0.96, 0.25, 0.02); });
    }
  }
  play(n, vol = 1, rate = 1, jitter = 0.06) {
    const b = this.buf?.[n]; if (!b || !this.ctx) return false;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const g = this.ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(this.sfx); s.start(); return true;
  }
  spring() { if (!this.play('spring', 0.8, 1.2)) this.tone('sine', 300, 900, 0.25, 0.3); this.tone('triangle', 220, 660, 0.18, 0.08); }
  mover(k) { if (k === 'start') { if (!this.play('moverstart', 0.7)) this.zap(1); } else { if (!this.play('slam', 0.55, 0.9)) this.land(0.8); } }
  crumble() { this.play('crumble', 0.35, 1.1, 0.15); }
  grab() { this.play('attach', 0.25, 1.6); }
  setVolume() { if (!this.ctx) return; this.master.gain.value = this.muted ? 0 : SETTINGS.volume; this.musicBus.gain.value = SETTINGS.music * 0.5; }
  impulse(sec, decay) { const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } return b; }
  noiseBuffer(sec) { const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.6 + last * 3; } return b; }
  loopNoise(gain, filters) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    let node = src; const fs = [];
    for (const f of filters) { const b = c.createBiquadFilter(); b.type = f.type; b.frequency.value = f.f; if (f.q) b.Q.value = f.q; node.connect(b); node = b; fs.push(b); }
    const g = c.createGain(); g.gain.value = gain; node.connect(g); g.connect(this.sfx); src.start(0, Math.random() * 3);
    return { src, g, filters: fs };
  }
  env(g, t, a, peak, d, sustain = 0) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d); }
  tone(type, f0, f1, dur, vol, dest = this.sfx, at = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, 0.005, vol, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  burst(dur, vol, type, f0, f1, q = 1, at = 0, dest = this.sfx) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this.env(g, t, 0.004, vol, dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 3); s.stop(t + dur + 0.05);
  }
  // ---- sfx
  fire() { if (this.buf?.release) { this.play('release', 0.35, 1.5); return; } this.burst(0.18, 0.5, 'bandpass', 3000, 600, 2); this.tone('square', 900, 180, 0.16, 0.12); this.tone('sine', 120, 60, 0.12, 0.4); }
  attach(drone) { if (this.play('attach', 0.8)) { this.tone('sine', 90, 50, 0.15, 0.25); return; } this.tone('triangle', drone ? 520 : 1650, drone ? 300 : 1100, 0.12, 0.25); this.burst(0.08, 0.6, 'highpass', 4000, 2000, 1); this.tone('sine', 90, 50, 0.15, 0.5); }
  miss() { if (this.buf?.ui) { this.play('ui', 0.25, 0.6); return; } this.tone('sine', 600, 200, 0.2, 0.1); }
  release() { if (this.play('release', 0.45)) return; this.burst(0.35, 0.25, 'bandpass', 900, 2600, 1.2); }
  jump() { if (this.play('jump', 0.32, 1.1, 0.1)) return; this.burst(0.12, 0.2, 'lowpass', 900, 300, 1); }
  land(k) { if (this.play('land', 0.25 + k * 0.6, 1.1)) return; this.tone('sine', 110, 40, 0.18, 0.3 + k * 0.5); this.burst(0.15, 0.2 + k * 0.4, 'lowpass', 800, 150, 1); }
  dash() { if (this.play('dash', 0.7)) { this.tone('sawtooth', 120, 480, 0.15, 0.04); return; } this.burst(0.3, 0.5, 'bandpass', 500, 3500, 0.8); this.tone('sawtooth', 120, 480, 0.2, 0.08); }
  yank() { if (this.play('launch', 0.5, 1.2)) return; this.tone('sawtooth', 200, 900, 0.14, 0.12); this.burst(0.12, 0.3, 'highpass', 1500, 5000, 1); }
  pylon() { [0, 0.05, 0.1].forEach((d, i) => this.tone('triangle', 440 * (1 + i * 0.5), 1760, 0.4, 0.15, this.sfx, d)); this.burst(0.6, 0.4, 'bandpass', 400, 4000, 0.7); }
  explode() { if (this.play('death', 0.8)) { this.burst(0.3, 0.3, 'highpass', 3000, 800, 1); return; } this.burst(1.4, 1.0, 'lowpass', 2400, 60, 0.8); this.tone('sine', 80, 30, 0.8, 0.8); this.burst(0.3, 0.5, 'highpass', 3000, 800, 1); }
  droneShot() { this.tone('sawtooth', 1400, 300, 0.25, 0.08); this.tone('square', 700, 150, 0.25, 0.05); }
  hit() { this.burst(0.4, 0.9, 'lowpass', 3000, 200, 1); this.tone('square', 180, 60, 0.3, 0.25); }
  alert() { this.tone('square', 880, 880, 0.08, 0.08); this.tone('square', 660, 660, 0.08, 0.08, this.sfx, 0.1); }
  splash() { this.burst(1.2, 0.8, 'lowpass', 3000, 200, 0.6); this.burst(0.5, 0.4, 'highpass', 2000, 6000, 0.6); }
  pickup() { if (this.play('crystal', 0.7)) return; [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.14, this.sfx, i * 0.07)); this.tone('sine', 60, 120, 0.8, 0.3); }
  deliver() { if (this.play('shard', 0.8)) return;
    if (!this.ctx) return; [261.6, 329.6, 392, 523.3, 659.3].forEach((f, i) => { this.tone('sawtooth', f, f, 2.6, 0.07, this.sfx, i * 0.06); this.tone('sine', f / 2, f / 2, 3, 0.1, this.sfx, i * 0.06); });
    this.burst(2.5, 0.5, 'bandpass', 100, 6000, 0.5); this.tone('sine', 40, 80, 2.5, 0.6);
  }
  thunder(delay, power) { this.burst(3.5, 0.9 * power, 'lowpass', 700, 40, 0.5, delay); this.burst(0.5, 0.5 * power, 'lowpass', 2500, 200, 0.5, delay); }
  zap(v = 1) { this.burst(0.12, 0.35 * v, 'highpass', 3000, 6000, 2); this.tone('square', 60, 55, 0.12, 0.08 * v); }
  blip() { this.tone('square', 680 + Math.random() * 120, 680, 0.03, 0.025); }
  ui() { if (this.play('ui', 0.5)) return; this.tone('sine', 1200, 1200, 0.05, 0.08); }
  // ---- continuous
  update(dt, s) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const sp = Math.min(1, Math.max(0, (s.speed - 6) / 50));
    this.wind.g.gain.setTargetAtTime(sp * 0.55, t, 0.1); this.windF.frequency.setTargetAtTime(300 + sp * 1800, t, 0.1);
    this.whineG.gain.setTargetAtTime(s.tension * 0.04, t, 0.05); this.whine.frequency.setTargetAtTime(160 + s.ropeSpeed * 6, t, 0.05);
    this.humG.gain.setTargetAtTime(s.droneNear > 0 ? Math.max(0, 1 - s.droneNear / 45) * 0.12 : 0, t, 0.2);
    this.rain.g.gain.setTargetAtTime(s.indoor ? 0.05 : 0.22, t, 0.5);
    this.intensity = s.intensity;
  }
  // ---- generative score: slow minor chords, sub bass, pulse that builds when carrying a cell
  music() {
    const c = this.ctx; const prog = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]]; // Am9 F C G
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let step = 0; const bar = 6.4; let next = c.currentTime + 0.5;
    const pad = (freqs, t) => {
      for (const f of freqs) for (const det of [-6, 6]) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(f); o.detune.value = det;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(1100, t + bar * 0.5); lp.frequency.linearRampToValueAtTime(500, t + bar);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022, t + 1.6); g.gain.linearRampToValueAtTime(0.0001, t + bar + 1.2);
        o.connect(lp); lp.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + bar + 1.4);
      }
      const b = c.createOscillator(); b.type = 'sine'; b.frequency.value = hz(freqs[0] - 24);
      const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(0.16, t + 0.8); bg.gain.linearRampToValueAtTime(0.0001, t + bar);
      b.connect(bg); bg.connect(this.musicBus); b.start(t); b.stop(t + bar + 0.1);
    };
    const pulse = (freqs, t) => {
      const k = this.intensity || 0; if (k < 0.05) return;
      for (let i = 0; i < 16; i++) {
        const tt = t + i * bar / 16; const o = c.createOscillator(); o.type = 'square'; o.frequency.value = hz(freqs[[0, 2, 1, 3][i % 4]] + 12);
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900 + k * 1600;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.03 * k, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.25);
        o.connect(lp); lp.connect(g); g.connect(this.musicBus); o.start(tt); o.stop(tt + 0.3);
        if (i % 4 === 0) { const kk = c.createOscillator(); kk.type = 'sine'; kk.frequency.setValueAtTime(110, tt); kk.frequency.exponentialRampToValueAtTime(40, tt + 0.2); const kg = c.createGain(); kg.gain.setValueAtTime(0.4 * k, tt); kg.gain.exponentialRampToValueAtTime(0.0001, tt + 0.3); kk.connect(kg); kg.connect(this.musicBus); kk.start(tt); kk.stop(tt + 0.35); }
      }
    };
    const tick = () => {
      if (this.musicOff) return;
      while (next < c.currentTime + 1.0) { const ch = prog[step % prog.length]; pad(ch, next); pulse(ch, next); step++; next += bar; }
      setTimeout(tick, 250);
    };
    tick();
  }
}
