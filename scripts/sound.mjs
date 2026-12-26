import { breeze } from './scenery.mjs';
// The sound of each setting, made in code (no paid sound generation, nothing to licence), and footsteps for walks.
// ambienceWav(env, seconds, steps) → a mono 44.1 kHz WAV, already at bed level: about -40 dBFS RMS, well under the
// voices (mastered to -16 LUFS), as Jeff asked for the surf bed. Events (gulls, birds, drips, footsteps) sit a little above.
const SR = 44100;

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const onePole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / SR);

// noise colours, filled into a buffer
function white(n, r) { const b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = r() * 2 - 1; return b; }
function pink(n, r) { const b = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) { const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; b[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
  return b; }
function brown(n, r) { const b = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v = (v + 0.02 * (r() * 2 - 1)) * 0.998; b[i] = v * 3.5; } return b; }
function lowpass(b, hz) { const a = onePole(hz); let y = 0; for (let i = 0; i < b.length; i++) { y += a * (b[i] - y); b[i] = y; } return b; }
function highpass(b, hz) { const a = onePole(hz); let y = 0; for (let i = 0; i < b.length; i++) { y += a * (b[i] - y); b[i] -= y; } return b; }
const rms = (b) => { let s = 0; for (let i = 0; i < b.length; i++) s += b[i] * b[i]; return Math.sqrt(s / Math.max(1, b.length)); };
const mixInto = (out, b, g = 1) => { for (let i = 0; i < out.length; i++) out[i] += b[i] * g; };
// a slowly wandering 0..1 envelope (gusts, swells)
function drift(n, r, periodS, depth) { const e = new Float32Array(n); const pts = Math.ceil(n / (SR * periodS)) + 2, v = Array.from({ length: pts }, () => r());
  for (let i = 0; i < n; i++) { const x = i / (SR * periodS), k = Math.floor(x), f = x - k, s = f * f * (3 - 2 * f); e[i] = 1 - depth + depth * (v[k] * (1 - s) + v[k + 1] * s); } return e; }

// ---- events ----
function chirps(out, t0, r, n, lo, hi, gain) { // a little bird trill
  for (let k = 0; k < n; k++) {
    const st = Math.floor((t0 + k * (0.07 + r() * 0.05)) * SR), len = Math.floor((0.04 + r() * 0.05) * SR), f0 = lo + r() * (hi - lo), f1 = f0 * (0.75 + r() * 0.5);
    let ph = 0;
    for (let i = 0; i < len && st + i < out.length; i++) { const k2 = i / len, f = f0 + (f1 - f0) * k2; ph += (2 * Math.PI * f) / SR; out[st + i] += Math.sin(ph) * Math.sin(Math.PI * k2) ** 2 * gain; }
  }
}
function gull(out, t0, r, gain) { // a far-off gull: two falling "kee-ow" calls
  for (let k = 0; k < 2; k++) {
    const st = Math.floor((t0 + k * 0.42) * SR), len = Math.floor(0.32 * SR); let ph = 0;
    for (let i = 0; i < len && st + i < out.length; i++) { const x = i / len, f = 1700 - 650 * x + 120 * Math.sin(x * 9);
      ph += (2 * Math.PI * f) / SR; const env = Math.min(1, x * 12) * (1 - x) ** 1.5; out[st + i] += (Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.15 * Math.sin(3 * ph)) * env * gain; }
  }
}
function drip(out, t0, r, gain) { const st = Math.floor(t0 * SR), len = Math.floor(0.09 * SR), f0 = 1100 + r() * 900; let ph = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / len; ph += (2 * Math.PI * f0 * (1 + 0.6 * x)) / SR; out[st + i] += Math.sin(ph) * Math.exp(-x * 7) * gain; } }
function crickets(out, seconds, r, gain) { // pulsed chirps in groups, two crickets slightly apart
  for (const [f, off] of [[4300, 0], [4700, 0.31]]) for (let t = off; t < seconds; t += 0.9 + r() * 0.2) {
    for (let p = 0; p < 3; p++) { const st = Math.floor((t + p * 0.045) * SR), len = Math.floor(0.03 * SR); let ph = 0;
      for (let i = 0; i < len && st + i < out.length; i++) { ph += (2 * Math.PI * f) / SR; out[st + i] += Math.sin(ph) * Math.sin((Math.PI * i) / len) * gain; } }
  }
}
function footstep(out, t0, r, surface, weight) {
  const st = Math.floor(t0 * SR), long = surface === 'snow' ? 0.14 : surface === 'hard' ? 0.05 : 0.09, len = Math.floor(long * SR);
  const tone = surface === 'hard' ? 2600 : surface === 'snow' ? 2200 : surface === 'sand' ? 700 : 1100;
  let y = 0; const a = onePole(tone);
  for (let i = 0; i < len && st + i < out.length; i++) {
    const x = i / len, env = Math.min(1, i / (0.003 * SR)) * Math.exp(-x * (surface === 'snow' ? 4 : 7));
    y += a * ((r() * 2 - 1) - y);
    const thump = Math.sin((2 * Math.PI * 85 * i) / SR) * Math.exp(-x * 12) * (surface === 'hard' ? 0.6 : 0.9);
    out[st + i] += (y * (surface === 'snow' ? 1.4 : 1) + thump * 0.6) * env * 0.05 * weight;
  }
}

// ---- beds ----
const BED_RMS = 0.01; // about -40 dBFS
function bed(env, n, seconds, r) {
  const out = new Float32Array(n);
  const wind = (cut, period, depth) => { const b = lowpass(pink(n, r), cut), e = drift(n, r, period, depth); for (let i = 0; i < n; i++) b[i] *= e[i]; return b; };
  const norm = (b) => { const k = BED_RMS / (rms(b) || 1); for (let i = 0; i < b.length; i++) b[i] *= k; return b; };
  if (env === 'beach') { // waves: a swell, a soft break, a long wash back, every 7–10 s
    const surf = lowpass(brown(n, r), 650), hiss = highpass(lowpass(white(n, r), 6000), 1800), e = new Float32Array(n);
    let t = r() * 3;
    while (t < seconds + 10) { const per = 7 + r() * 3, a = Math.floor(t * SR);
      for (let i = 0; i < per * SR && a + i < n; i++) { const x = i / SR, v = x < 2.6 ? 0.35 + 0.65 * (x / 2.6) ** 2 : Math.exp(-(x - 2.6) / 2.2) * 0.75 + 0.25; if (a + i >= 0) e[a + i] = Math.max(e[a + i], v); }
      t += per; }
    for (let i = 0; i < n; i++) out[i] = surf[i] * (0.4 + 0.6 * e[i]) + hiss[i] * 0.25 * e[i] ** 3;
    return norm(out);
  }
  if (env === 'river') { const b = highpass(lowpass(pink(n, r), 3500), 300), fl = drift(n, r, 0.12, 0.6); for (let i = 0; i < n; i++) out[i] = b[i] * fl[i]; mixInto(out, wind(500, 4, 0.5), 0.3); return norm(out); }
  if (env === 'rain') { const b = lowpass(highpass(white(n, r), 400), 5200); mixInto(out, b); mixInto(out, lowpass(brown(n, r), 300), 0.4); return norm(out); }
  if (env === 'city') { mixInto(out, lowpass(brown(n, r), 180)); mixInto(out, wind(1500, 5, 0.4), 0.25); return norm(out); }
  if (env === 'indoor') { mixInto(out, lowpass(brown(n, r), 250)); const b = norm(out); for (let i = 0; i < n; i++) b[i] *= 0.35; return b; }
  if (env === 'desert') return norm(wind(1100, 3, 0.85));
  if (env === 'snow') return norm(wind(500, 5, 0.6));
  if (env === 'night') { const b = norm(wind(400, 6, 0.5)); for (let i = 0; i < n; i++) b[i] *= 0.6; return b; }
  return norm(wind(env === 'none' ? 500 : 800, 4, 0.6)); // bush, rainforest, lookout, plain air
}

export function ambienceWav(env = 'none', seconds = 30, steps = [], wind = 0) {
  const n = Math.ceil(seconds * SR), r = rng(Math.round(seconds * 1000) + env.length * 7919);
  const out = bed(env, n, seconds, r);
  // THE BREEZE YOU CAN HEAR (Jeff, 26 Dec 2026): soft airy gusts that rise and fall with the same breeze() that moves
  // the grass, hair and hat brims on screen, so a gust you see is a gust you hear. wind 0..1 from scene-core (WINDY).
  if (wind > 0) {
    const air = highpass(lowpass(pink(n, r), 2400), 350), k = BED_RMS / (rms(air) || 1);
    for (let i = 0; i < n; i++) { const g = Math.max(0, breeze(i / SR) + 0.25); out[i] += air[i] * k * 0.5 * wind * g * g; }
  }
  const ev = (every, fn) => { for (let t = 1 + r() * every; t < seconds - 1; t += every * (0.6 + r() * 0.8)) fn(t); };
  if (env === 'beach') ev(11, (t) => gull(out, t, r, 0.018));
  if (['bush', 'lookout'].includes(env)) ev(5, (t) => chirps(out, t, r, 3 + Math.floor(r() * 4), 2600, 4800, 0.02));
  if (env === 'rainforest') { ev(4, (t) => chirps(out, t, r, 2 + Math.floor(r() * 3), 1800, 3600, 0.018)); ev(1.4, (t) => drip(out, t, r, 0.025)); }
  if (env === 'rain') ev(0.35, (t) => drip(out, t, r, 0.012));
  if (env === 'night') crickets(out, seconds, r, 0.012);
  const surface = ['beach', 'desert'].includes(env) ? 'sand' : env === 'snow' ? 'snow' : ['city', 'indoor'].includes(env) ? 'hard' : 'grass';
  for (const s of steps) footstep(out, s.t, r, surface, s.who === 'gran' ? 1.1 : s.who === 'sam' ? 0.7 : 0.85);
  // fade in and out so scenes join cleanly, then 16-bit WAV
  const fade = Math.floor(0.4 * SR);
  for (let i = 0; i < fade && i < n; i++) { out[i] *= i / fade; out[n - 1 - i] *= i / fade; }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * 32767))), 44 + i * 2);
  return buf;
}

// ---- action sounds and musical stings (Jeff, 17 Dec: "like Peppa", always under the voices) ----
// fxWav(events, seconds) → mono WAV at its own level (not normalised): action sounds peak around -26 dBFS, stings
// around -22 dBFS, so the words always win. events = [{ t, sound }] from scene-core (moves, prop close-ups, timed cues).
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
function mallet(out, t0, midi, gain, dur = 0.9, bright = 1) { // a soft marimba-like note: fundamental + the 4th partial, quick bloom, gentle decay
  const st = Math.floor(t0 * SR), len = Math.floor(dur * SR), f = NOTE(midi); let p1 = 0, p2 = 0, p3 = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / SR, env = Math.min(1, x / 0.004) * Math.exp(-x * (3.2 + midi / 40));
    p1 += (2 * Math.PI * f) / SR; p2 += (2 * Math.PI * f * 3.93) / SR; p3 += (2 * Math.PI * f * 2) / SR;
    if (st + i >= 0) out[st + i] += (Math.sin(p1) + 0.28 * bright * Math.sin(p2) * Math.exp(-x * 18) + 0.12 * Math.sin(p3) * Math.exp(-x * 6)) * env * gain; } }
function bell(out, t0, midi, gain, dur = 1.6) { // a glockenspiel sparkle
  const st = Math.floor(t0 * SR), len = Math.floor(dur * SR), f = NOTE(midi); let p1 = 0, p2 = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / SR, env = Math.min(1, x / 0.002) * Math.exp(-x * 2.6);
    p1 += (2 * Math.PI * f) / SR; p2 += (2 * Math.PI * f * 2.76) / SR;
    if (st + i >= 0) out[st + i] += (Math.sin(p1) + 0.35 * Math.sin(p2) * Math.exp(-x * 9)) * env * gain; } }
function sweep(out, t0, r, dur, lo, hi, gain) { // a paper whoosh: band of noise gliding lo → hi
  const st = Math.floor(t0 * SR), len = Math.floor(dur * SR); let y = 0, z = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / len, f = lo + (hi - lo) * x, a = onePole(f), b = onePole(f * 0.5);
    y += a * ((r() * 2 - 1) - y); z += b * (y - z); const env = Math.sin(Math.PI * x) ** 1.5;
    if (st + i >= 0) out[st + i] += (y - z) * env * gain; } }
function boing(out, t0, gain) { // a cartoon hop: a quick rising pitch with a wobble
  const st = Math.floor(t0 * SR), len = Math.floor(0.32 * SR); let ph = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / len, f = 220 + 520 * (1 - Math.exp(-x * 5)) + 18 * Math.sin(x * 60);
    ph += (2 * Math.PI * f) / SR; if (st + i >= 0) out[st + i] += Math.sin(ph) * Math.min(1, x * 30) * Math.exp(-x * 4) * gain; } }
function scratch(out, t0, r, dur, gain) { // pencil on paper: short bursts of bright noise
  for (let t = t0; t < t0 + dur; t += 0.11 + r() * 0.12) { const st = Math.floor(t * SR), len = Math.floor((0.05 + r() * 0.06) * SR); let y = 0, z = 0;
    for (let i = 0; i < len && st + i < out.length; i++) { y += onePole(5200) * ((r() * 2 - 1) - y); z += onePole(2200) * (y - z);
      if (st + i >= 0) out[st + i] += (y - z) * Math.sin((Math.PI * i) / len) * gain; } } }
function click(out, t0, r, gain, tone = 2400) { const st = Math.floor(t0 * SR), len = Math.floor(0.025 * SR); let y = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { y += onePole(tone) * ((r() * 2 - 1) - y); if (st + i >= 0) out[st + i] += y * Math.exp(-(i / len) * 6) * gain; } }
function thunk(out, t0, r, gain) { // a van door: a low knock with a latch click
  const st = Math.floor(t0 * SR), len = Math.floor(0.25 * SR);
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / SR; if (st + i >= 0) out[st + i] += (Math.sin(2 * Math.PI * 95 * x) * 0.9 + Math.sin(2 * Math.PI * 190 * x) * 0.3) * Math.exp(-x * 22) * gain; }
  click(out, t0 + 0.03, r, gain * 0.5, 3000); }
function engine(out, t0, dur, gain) { // a small engine turning over then idling away
  const st = Math.floor(t0 * SR), len = Math.floor(dur * SR); let ph = 0;
  for (let i = 0; i < len && st + i < out.length; i++) { const x = i / SR, f = 38 + 14 * Math.min(1, x / 0.8), env = Math.min(1, x / 0.15) * Math.exp(-Math.max(0, x - 1.2) * 1.2);
    ph += (2 * Math.PI * f) / SR; if (st + i >= 0) out[st + i] += (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sign(Math.sin(ph)) * 0.3) * env * gain; } }
function buzz(out, t0, gain) { // a phone buzzing twice
  for (const k of [0, 0.55]) { const st = Math.floor((t0 + k) * SR), len = Math.floor(0.38 * SR);
    for (let i = 0; i < len && st + i < out.length; i++) { const x = i / SR; if (st + i >= 0) out[st + i] += Math.sin(2 * Math.PI * 175 * x) * (0.6 + 0.4 * Math.sign(Math.sin(2 * Math.PI * 28 * x))) * Math.min(1, x * 60, (0.38 - x) * 60) * gain; } } }
// the stings: one musical idea each, in D major pentatonic (D E F# A B), short enough to sit between lines
const STINGS = {
  wow: (o, t) => [62, 66, 69, 74].forEach((m, i) => mallet(o, t + i * 0.085, m, 0.07)),            // a rising arpeggio
  discover: (o, t) => { [74, 76, 78, 81, 83, 86].forEach((m, i) => bell(o, t + i * 0.06, m, 0.035)); mallet(o, t, 50, 0.05, 1.4, 0.5); }, // a sparkle up
  curious: (o, t) => { mallet(o, t, 69, 0.07); mallet(o, t + 0.22, 76, 0.07); },                     // a question: up a fifth
  giggle: (o, t) => [81, 78, 76, 78, 74].forEach((m, i) => mallet(o, t + i * 0.07, m, 0.045, 0.4)),   // a bouncy little run
  hmm: (o, t) => { mallet(o, t, 64, 0.06, 1.2, 0.4); mallet(o, t + 0.3, 62, 0.06, 1.2, 0.4); },       // thinking: two low notes
  warm: (o, t) => [50, 57, 62, 66].forEach((m, i) => mallet(o, t + i * 0.03, m, 0.04, 2.2, 0.3)),     // a soft open chord
  hello: (o, t) => { mallet(o, t, 74, 0.06, 0.6); mallet(o, t + 0.12, 78, 0.06, 0.6); },             // two bright notes
  page: (o, t) => { mallet(o, t, 74, 0.045, 0.7, 0.6); mallet(o, t + 0.17, 81, 0.04, 0.9, 0.6); },    // the page-turn hook (Jeff, 26 Dec 2026): two notes, the show's signature between scenes
};
export function fxWav(events = [], seconds = 30) {
  const n = Math.ceil(seconds * SR), out = new Float32Array(n), r = rng(Math.round(seconds * 997) + events.length);
  for (const e of events) {
    const t = Math.max(0, e.t), s = e.sound;
    if (STINGS[s]) STINGS[s](out, t);
    else if (s === 'hop') boing(out, t, 0.05);
    else if (s === 'whoosh') sweep(out, t, r, 0.35, 700, 2600, 0.09);
    else if (s === 'cheer') sweep(out, t, r, 0.45, 500, 3400, 0.1);
    else if (s === 'rustle') sweep(out, t, r, 0.3, 1800, 1200, 0.07);
    else if (s === 'scratch') scratch(out, t, r, Math.min(2.4, e.dur || 1.6), 0.035);
    else if (s === 'click') { click(out, t, r, 0.06); click(out, t + 0.09, r, 0.05, 1900); }
    else if (s === 'door') thunk(out, t, r, 0.08);
    else if (s === 'engine') engine(out, t, e.dur || 3, 0.06);
    else if (s === 'buzz') buzz(out, t, 0.05);
    else if (s === 'pageflip') { sweep(out, t, r, 0.22, 2600, 900, 0.07); sweep(out, t + 0.14, r, 0.2, 1300, 600, 0.045); } // a notebook page turning over
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(out[i] * 32767))), 44 + i * 2);
  return buf;
}
export const FX_SOUNDS = ['pageflip', 'hop', 'whoosh', 'cheer', 'rustle', 'scratch', 'click', 'door', 'engine', 'buzz', ...Object.keys(STINGS)];
