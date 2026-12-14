// Emberfall Banner — WebAudio synth. No audio files: every sound is a few
// oscillators and a noise burst, created on the first user gesture. Cues are
// named after game events (hit, burn, ashfall, victory) so main.js never
// touches an oscillator directly.

let ctx = null;
let master = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

// Must be called from a click/key handler at least once (browser policy).
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, lowpass, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

// One named cue per game event; main.js calls play('hit') etc.
const CUES = {
  select() { tone(660, 0.07, 'sine', 0.12, 880); },
  move() { tone(220, 0.06, 'triangle', 0.10, 180); noiseBurst(0.05, 0.04, 900); },
  undo() { tone(440, 0.09, 'sine', 0.10, 300); },
  hit() { noiseBurst(0.14, 0.30, 1600); tone(140, 0.16, 'square', 0.14, 70); },
  crit() { noiseBurst(0.2, 0.36, 2400); tone(880, 0.18, 'sawtooth', 0.10, 220); },
  counter() { noiseBurst(0.1, 0.2, 1200, 0.05); tone(180, 0.12, 'square', 0.10, 90, 0.05); },
  heal() { tone(523, 0.22, 'sine', 0.14); tone(784, 0.3, 'sine', 0.12, null, 0.09); },
  burn() { noiseBurst(0.35, 0.16, 3000); tone(320, 0.3, 'sawtooth', 0.05, 90); },
  ashfall() { tone(90, 0.7, 'sine', 0.4, 40); noiseBurst(0.6, 0.3, 700); },
  telegraph() { tone(196, 0.4, 'triangle', 0.16); tone(185, 0.5, 'triangle', 0.14, null, 0.18); },
  death() { tone(392, 0.4, 'triangle', 0.16, 98); noiseBurst(0.3, 0.12, 600, 0.05); },
  turn() { tone(392, 0.12, 'triangle', 0.12); tone(523, 0.16, 'triangle', 0.12, null, 0.1); },
  enemyTurn() { tone(262, 0.16, 'triangle', 0.12); tone(196, 0.22, 'triangle', 0.12, null, 0.12); },
  denied() { tone(160, 0.12, 'square', 0.08, 120); },
  victory() {
    [392, 523, 659, 784].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.14));
    tone(1046, 0.9, 'sine', 0.12, null, 0.6);
  },
  defeat() {
    [330, 262, 196, 131].forEach((f, i) => tone(f, 0.55, 'triangle', 0.15, null, i * 0.2));
  },
};

export function play(cue) {
  const fn = CUES[cue];
  if (fn) { try { fn(); } catch (err) { /* audio must never break a turn */ } }
}
