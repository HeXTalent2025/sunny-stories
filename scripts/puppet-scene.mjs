// Renders one episode scene with the cut-paper cast: the painted place (images[id].bg), the scene's voice track,
// mouths driven by each speaker's own lines, and gestures from the stage plan below.
//   SITE=https://sunnystories.co ADMIN_KEY=… N=1 SCENE=s3 FFMPEG=… node scripts/puppet-scene.mjs out.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import * as P from './puppets.mjs';

const { SITE = 'https://sunnystories.co', ADMIN_KEY, N = '1', SCENE = 's3', FFMPEG = 'ffmpeg' } = process.env;
const out = process.argv[2] || `scene-${SCENE}.mp4`;
const FPS = 25, W = 1920, H = 1080, GROUND = 0.955 * H;
const HEIGHT = { gran: 0.46, ruby: 0.37, sam: 0.30 };
const BUILD = { gran: [P.gran, P.granShoulder], ruby: [P.ruby, P.rubyShoulder], sam: [P.sam, P.samShoulder] };

// Stage plans: where each character stands (fraction across, facing) and what they do on which line (0-based).
// point/open aim at a named mark found in the background (images[id].marks).
const STAGE = {
  s3: {
    cast: { ruby: { x: 0.1, facing: 1 }, gran: { x: 0.215, facing: 1 }, sam: { x: 0.55, facing: -1 } },
    mark: 'the white lighthouse tower on the headland',
    moves: [
      { who: 'gran', kind: 'open', from: 1, to: 1 },
      { who: 'ruby', kind: 'nod', from: 3, to: 3 },
      { who: 'gran', kind: 'point', from: 4, to: 6 },
      { who: 'sam', kind: 'point', from: 5, to: 6 },
      { who: 'ruby', kind: 'write', from: 7, to: 7 },
      { who: 'gran', kind: 'nod', from: 8, to: 8 },
    ],
  },
};

const api = async (path, body) => (await fetch(`${SITE}/api/episode${path}`, body ? { method: 'POST', headers: { 'x-admin-key': ADMIN_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const ep = await api(`?n=${N}`);
const scene = ep.script.scenes.find((s) => s.id === SCENE);
const stage = STAGE[SCENE];
const img = ep.images[SCENE];
const mark = img.marks?.[stage.mark];
const voice = ep.audio.scenes[SCENE];
const dl = async (url, f) => writeFileSync(f, Buffer.from(await (await fetch(url)).arrayBuffer()));
await dl(img.bg, '/tmp/bg.jpg'); await dl(voice.url, '/tmp/voice.mp3');
const DUR = voice.seconds;

// voice envelope per frame
const pcm = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', '/tmp/voice.mp3', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const f32 = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), per = 16000 / FPS, rms = [];
for (let i = 0; i * per < f32.length; i++) { let s = 0; const a = i * per, b = Math.min(f32.length, a + per); for (let j = a; j < b; j++) s += f32[j] * f32[j]; rms.push(Math.sqrt(s / Math.max(1, b - a))); }
const peak = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1;
let sm = 0; const env = rms.map((r) => { const v = Math.min(1, Math.max(0, (r / peak - 0.08) * 1.25)); sm = sm * 0.35 + v * 0.65; return sm; });

// when each line is spoken: recorded by the mixer for new audio; for older audio, fitted to the pauses
let times = voice.timings;
if (!times) times = fitTimes();
function fitTimes() {
  const r = execFileSync('bash', ['-c', `"${FFMPEG}" -i /tmp/voice.mp3 -af silencedetect=noise=-38dB:d=0.22 -f null - 2>&1 | grep -E 'silence_(start|end)'`], { encoding: 'utf8' });
  const ev = [...r.matchAll(/silence_(start|end): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]);
  const gaps = []; let st = null;
  for (const [k, v] of ev) { if (k === 'start') st = v; else if (st !== null) { gaps.push([st, v]); st = null; } }
  if (st !== null) gaps.push([st, DUR]);
  const first = gaps[0]?.[0] < 0.05 ? gaps.shift()[1] : 0, last = gaps.length && gaps.at(-1)[1] >= DUR - 0.05 ? gaps.pop()[0] : DUR;
  const words = scene.lines.map((l) => l.text.split(/\s+/).length + 1), total = words.reduce((a, b) => a + b, 0);
  const n = scene.lines.length, G = gaps.length;
  const speech = last - first - gaps.reduce((a, [s, e]) => a + e - s, 0);
  const expect = words.map((w) => (w / total) * speech);
  // dp[i][g]: best cost with line i ending at gap g
  const segDur = (from, to) => (to - from) - gaps.filter(([s, e]) => s >= from && e <= to).reduce((a, [s, e]) => a + e - s, 0);
  const startOf = (g) => (g < 0 ? first : gaps[g][1]), endOf = (g) => (g >= G ? last : gaps[g][0]);
  const memo = new Map();
  const best = (i, g) => { // line i starts after gap g; returns [cost, cuts]
    const key = `${i},${g}`; if (memo.has(key)) return memo.get(key);
    let r;
    if (i === n - 1) { const d = segDur(startOf(g), last); r = [((d - expect[i]) / expect[i]) ** 2, []]; }
    else {
      r = [Infinity, []];
      for (let h = g + 1; h <= G - (n - 1 - i); h++) {
        const d = segDur(startOf(g), endOf(h)); const c = ((d - expect[i]) / expect[i]) ** 2;
        const [rest, cuts] = best(i + 1, h); if (c + rest < r[0]) r = [c + rest, [h, ...cuts]];
      }
    }
    memo.set(key, r); return r;
  };
  const cuts = best(0, -1)[1];
  return scene.lines.map((l, i) => ({ who: l.who, start: startOf(i ? cuts[i - 1] : -1), end: endOf(i < n - 1 ? cuts[i] : G) }));
}
console.log('timings', times.map((t) => `${t.who} ${t.start.toFixed(2)}-${t.end.toFixed(2)}`).join(' | '));

// positions and gesture curves
const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const span = (m) => [times[m.from].start - 0.35, times[m.to].end + 0.25];
const on = (m, t) => { const [a, b] = span(m); return ease(a, a + 0.5, t) * (1 - ease(b, b + 0.6, t)); };
const target = mark?.found ? { x: mark.x * W, y: (mark.y - 0.07) * H } : null;
const people = Object.entries(stage.cast).map(([who, c]) => {
  const pos = { x: c.x * W, y: GROUND, scale: (HEIGHT[who] * H) / 1000, facing: c.facing };
  const sh = BUILD[who][1](pos);
  const local = (wx, wy) => { let a = Math.atan2(wy - sh.y, wx - sh.x) * 180 / Math.PI; if (c.facing < 0) a = 180 - a; return ((a + 540) % 360) - 180; };
  return { who, pos, aim: target ? local(target.x, target.y) - 7 : -10, open: target ? local(target.x, target.y) + 25 : 10 };
});
const blinkAt = (who) => { const seed = { gran: 0.7, ruby: 1.9, sam: 3.1 }[who]; return (t) => ((t + seed) % 3.7) < 0.13; };

function frame(t, f) {
  const speaking = times.find((l) => t >= l.start - 0.05 && t <= l.end + 0.05);
  const pointing = stage.moves.filter((m) => m.kind === 'point').reduce((a, m) => Math.max(a, on(m, t)), 0);
  return people.map((p) => {
    const mine = stage.moves.filter((m) => m.who === p.who);
    const w = (kind) => mine.filter((m) => m.kind === kind).reduce((a, m) => Math.max(a, on(m, t)), 0);
    const talking = speaking?.who === p.who;
    const mouth = talking ? env[f] || 0 : 0;
    const pt = w('point'), op = w('open') * (1 - pt);
    const rest = 80 + Math.sin(t * 2.1 + p.pos.x) * 3 + mouth * 5;
    const arm = rest * (1 - pt - op) + p.aim * pt + p.open * op;
    // eyes: towards what's pointed at, otherwise towards whoever is talking
    let look = 0;
    if (pointing > 0.3 && target) look = Math.sign((target.x - p.pos.x) * p.pos.facing) * pointing;
    else if (speaking && !talking) { const s = people.find((q) => q.who === speaking.who); if (s) look = Math.sign((s.pos.x - p.pos.x) * p.pos.facing) * 0.7; }
    const nod = (w('nod') * Math.sin(t * 9) * 4) + (talking ? mouth * 2.5 : 0);
    return BUILD[p.who][0]({ ...p.pos, t, mouth, blink: blinkAt(p.who)(t) ? 1 : 0, arm, point: pt > 0.4 ? 1 : 0, look, nod, write: w('write') });
  }).join('');
}

const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-loop', '1', '-i', '/tmp/bg.jpg', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', '/tmp/voice.mp3',
  '-filter_complex', `[0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[b];[b][1]overlay=0:0:shortest=1,format=yuv420p[v]`,
  '-map', '[v]', '-map', '2:a', '-t', String(DUR), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = (buf) => new Promise((r) => (ff.stdin.write(buf) ? r() : ff.stdin.once('drain', r)));
const total = Math.ceil(DUR * FPS);
for (let f = 0; f < total; f++) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${frame(f / FPS, f)}</svg>`;
  await write(new Resvg(svg).render().asPng());
  if (f % 100 === 0) console.log('frame', f, '/', total);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log('done', out, DUR);
