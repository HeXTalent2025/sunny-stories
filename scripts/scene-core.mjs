// The planning half of a puppet scene, shared by the renderer (scripts/puppet-scene.mjs) and the storyboard
// (api/episode.js action 'board'): staging, line timings, mouths, gestures, the camera plan, and the SVG of any moment.
import { execFileSync } from 'node:child_process';
import * as P from './puppets.mjs';

const out = process.argv[2] || `scene-${SCENE}.mp4`;
export const FPS = 25, W = 1920, H = 1080, GROUND = 0.955 * H;
const HEIGHT = { gran: 0.46, ruby: 0.37, sam: 0.30 }, VAN_SCALE = (0.52 * 1080) / 604; // the van stands a little taller than Gran
const BUILD = { gran: [P.gran, P.granShoulder], ruby: [P.ruby, P.rubyShoulder], sam: [P.sam, P.samShoulder] };

// Stage plans: where each character stands (fraction across, facing) and what they do on which line (0-based).
// point/open aim at a named mark found in the background (images[id].marks).

export const STAGE = {
  s3: {
    cast: { ruby: { x: 0.1, facing: 1 }, gran: { x: 0.215, facing: 1 }, sam: { x: 0.55, facing: -1 } },
    mark: 'the white lighthouse tower on the headland',
    moves: [
      { who: 'sam', kind: 'walkin', fromX: 0.86, at: 0.2, dur: 2.4 },
      { who: 'gran', kind: 'open', from: 1, to: 1 },
      { who: 'ruby', kind: 'nod', from: 3, to: 3 },
      { who: 'gran', kind: 'point', from: 4, to: 6 },
      { who: 'sam', kind: 'point', from: 5, to: 6 },
      { who: 'ruby', kind: 'write', from: 7, to: 7 },
      { who: 'gran', kind: 'nod', from: 8, to: 8 },
    ],
  },
};

// voiceFile: the scene's voice on disk; ffmpeg: path to ffmpeg. Returns the plan and a frame drawer.
export function planScene({ ep, sceneId: SCENE, ffmpeg, voiceFile, durOverride = 0, log = false }) {
  const scene = ep.script.scenes.find((s) => s.id === SCENE);
  const FFMPEG = ffmpeg;
  const stage = ep.stage?.[SCENE] || STAGE[SCENE] || { cast: {}, moves: [] }; // staging reviewed on /episode, else the built-in plan
  stage.moves ||= [];
  const img = ep.images[SCENE];
  const mark = stage.mark ? img.marks?.[stage.mark] : null;
  const voice = ep.audio.scenes[SCENE];
  const DUR = durOverride || voice.seconds;

  // voice envelope per frame
  const pcm = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', voiceFile, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const f32 = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), per = 16000 / FPS, rms = [];
  for (let i = 0; i * per < f32.length; i++) { let s = 0; const a = i * per, b = Math.min(f32.length, a + per); for (let j = a; j < b; j++) s += f32[j] * f32[j]; rms.push(Math.sqrt(s / Math.max(1, b - a))); }
  const peak = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1;
  let sm = 0; const env = rms.map((r) => { const v = Math.min(1, Math.max(0, (r / peak - 0.08) * 1.25)); sm = sm * 0.35 + v * 0.65; return sm; });

  // when each line is spoken: recorded by the mixer for new audio; for older audio, fitted to the pauses
  let times = voice.timings;
  if (!times) times = fitTimes();
  function fitTimes() {
    const r = execFileSync('bash', ['-c', `"${FFMPEG}" -i "${voiceFile}" -af silencedetect=noise=-38dB:d=0.22 -f null - 2>&1 | grep -E 'silence_(start|end)'`], { encoding: 'utf8' });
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
  if (log) console.log('timings', times.map((t) => `${t.who} ${t.start.toFixed(2)}-${t.end.toFixed(2)}`).join(' | '));

  const WIDE_CAM = { z: 1, cx: W / 2, cy: H / 2 };
  // ambient life: light on the water, and now and then a gull crossing the sky
  const horizon = (mark?.horizonY ?? 0.5) * H, shore = (mark?.shoreY ?? 0.6) * H;
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const sparks = mark?.horizonY != null && mark?.shoreY != null && shore > horizon + 10
    ? Array.from({ length: 46 }, (_, i) => ({ x: rnd(i) * W, y: horizon + 6 + rnd(i + 99) * (shore - horizon - 12), w: 6 + rnd(i + 7) * 16, sp: 0.6 + rnd(i + 3) * 1.6, ph: rnd(i + 5) * 6.28 }))
    : [];
  const GULLS = [{ at: 3, y: 0.18, dir: 1, dur: 9 }, { at: 15, y: 0.12, dir: -1, dur: 11 }, { at: 28, y: 0.22, dir: 1, dur: 8 }];
  function ambient(t, c) {
    const vw = W / c.z, vh = H / c.z, inView = (x, y, m = 40) => x > c.cx - vw / 2 - m && x < c.cx + vw / 2 + m && y > c.cy - vh / 2 - m && y < c.cy + vh / 2 + m; // off-camera shapes crash resvg
    const glints = sparks.map((g) => { if (!inView(g.x, g.y)) return ''; const o = Math.pow(Math.max(0, Math.sin(t * g.sp + g.ph)), 6) * 0.85; if (o < 0.04) return '';
      const persp = 0.5 + 0.5 * (g.y - horizon) / Math.max(1, shore - horizon);
      return `<rect x="${(g.x + Math.sin(t * 0.3 + g.ph) * 6).toFixed(1)}" y="${g.y.toFixed(1)}" width="${(g.w * persp).toFixed(1)}" height="${(2.2 * persp + 0.8).toFixed(1)}" rx="1.5" fill="#ffffff" opacity="${o.toFixed(2)}"/>`; }).join('');
    const gulls = GULLS.map((g) => { const k = (t - g.at) / g.dur; if (k < 0 || k > 1) return '';
      const x = g.dir > 0 ? -60 + k * (W + 120) : W + 60 - k * (W + 120), y = g.y * H + Math.sin(k * 9) * 10, flap = Math.sin(t * 9 + g.at) * 9;
      if (!inView(x, y)) return '';
      return `<path d="M${x - 22} ${y} Q${x - 11} ${y - 8 - flap} ${x} ${y} Q${x + 11} ${y - 8 - flap} ${x + 22} ${y}" fill="none" stroke="#3f4a55" stroke-width="3.2" stroke-linecap="round" opacity="0.8"/>`; }).join('');
    return glints + gulls;
  }

  // positions and gesture curves
  const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const span = (m) => [times[m.from].start - 0.35, times[m.to].end + 0.25];
  const on = (m, t) => { const [a, b] = span(m); return ease(a, a + 0.5, t) * (1 - ease(b, b + 0.6, t)); };
  const target = mark?.found ? { x: mark.x * W, y: (mark.y - 0.07) * H } : null;
  const people = Object.entries(stage.cast).map(([who, c]) => {
    const pos = { x: c.x * W, y: GROUND, scale: (HEIGHT[who] * H) / 1000, facing: c.facing };
    const sh = BUILD[who][1](pos);
    // far-off things are pointed at almost level: aim sideways towards them, raised 8–30 degrees, never straight up
    const local = (wx, wy) => { const dir = Math.sign(wx - sh.x) || c.facing; const elev = Math.max(8, Math.min(30, Math.atan2(sh.y - wy, Math.abs(wx - sh.x)) * 180 / Math.PI));
      let a = dir > 0 ? -elev : 180 + elev; if (c.facing < 0) a = 180 - a; return ((a + 540) % 360) - 180; };
    return { who, pos, aim: target ? local(target.x, target.y) : -10, open: target ? local(target.x, target.y) + 25 : 10 };
  });
  // resvg panics on a group that lies wholly outside a zoomed view, so anything off camera is not drawn at all
  const seen = (c, l, t, r, b) => { const vw = W / c.z, vh = H / c.z; return r > c.cx - vw / 2 && l < c.cx + vw / 2 && b > c.cy - vh / 2 && t < c.cy + vh / 2; };
  // Gran's van: parked, or driving off along the road (wheels turn with the distance travelled)
  function vanAt(t, c) {
    if (!stage.van) return '';
    const d = stage.moves.find((m) => m.kind === 'drive');
    const k = d ? Math.max(0, Math.min(1, (t - d.at) / (d.dur || 4))) : 0, e = k * k;   // pulls away slowly, then goes
    const travel = e * W * 1.1 * stage.van.facing;
    const x = stage.van.x * W + travel;
    if (!seen(c, x - 560 * VAN_SCALE, GROUND - 640 * VAN_SCALE, x + 560 * VAN_SCALE, GROUND)) return '';
    return P.van({ x, y: GROUND - 6, scale: VAN_SCALE, facing: stage.van.facing, roll: (Math.abs(travel) / (78 * VAN_SCALE)) * (180 / Math.PI), t: k > 0 && k < 1 ? t : 0 });
  }
  const blinkAt = (who) => { const seed = { gran: 0.7, ruby: 1.9, sam: 3.1 }[who]; return (t) => ((t + seed) % 3.7) < 0.13; };

  function frame(t, f, c = WIDE_CAM) {
    const speaking = times.find((l) => t >= l.start - 0.05 && t <= l.end + 0.05);
    const pointing = stage.moves.filter((m) => m.kind === 'point').reduce((a, m) => Math.max(a, on(m, t)), 0);
    return ambient(t, c) + vanAt(t, c) + people.map((p) => {
      const mine = stage.moves.filter((m) => m.who === p.who);
      const walk = mine.find((m) => m.kind === 'walkin' && t < m.at + m.dur);
      let pos = p.pos, step = 0;
      if (walk) {
        const k = Math.max(0, Math.min(1, (t - walk.at) / walk.dur)), e = 1 - (1 - k) * (1 - k);
        const phase = Math.sin(t * Math.PI * 2 * 1.7) * (k < 1 ? 1 : 0);
        pos = { ...p.pos, x: walk.fromX * W + (p.pos.x - walk.fromX * W) * e, y: p.pos.y - Math.abs(phase) * 9 * p.pos.scale * 2 };
        step = phase;
      }
      const w = (kind) => mine.filter((m) => m.kind === kind).reduce((a, m) => Math.max(a, on(m, t)), 0);
      const talking = speaking?.who === p.who;
      const mouth = talking ? env[f] || 0 : 0;
      const pt = w('point'), op = w('open') * (1 - pt);
      const talk = talking ? Math.min(1, (t - speaking.start) / 0.4) : 0; // eases in at the start of a line
      const rest = 80 + Math.sin(t * 2.1 + p.pos.x) * 3 - talk * (14 + Math.sin(t * 3.3) * 10) - mouth * 8; // talkers' hands move with the words
      const arm = rest * (1 - pt - op) + p.aim * pt + p.open * op;
      // eyes: towards what's pointed at, otherwise towards whoever is talking
      let look = 0;
      if (pointing > 0.3 && target) look = Math.sign((target.x - p.pos.x) * p.pos.facing) * pointing;
      else if (speaking && !talking) { const s = people.find((q) => q.who === speaking.who); if (s) look = Math.sign((s.pos.x - p.pos.x) * p.pos.facing) * 0.7; }
      const nod = (w('nod') * Math.sin(t * 9) * 5) + (talking ? mouth * 5 + Math.sin(t * 4.7) * 2 : 0);
      if (!seen(c, pos.x - 260 * pos.scale, pos.y - 1060 * pos.scale, pos.x + 260 * pos.scale, pos.y + 10)) return '';
      return BUILD[p.who][0]({ ...pos, step, t, mouth, blink: blinkAt(p.who)(t) ? 1 : 0, arm, point: pt > 0.4 ? 1 : 0, look, nod, write: w('write') });
    }).join('');
  }

  // ---- camera: wide to open, head-and-shoulders on whoever is talking, wide again when someone points at the place ----
  const pointMoves = stage.moves.filter((m) => m.kind === 'point');
  const clampCam = (c) => { const vw = W / c.z, vh = H / c.z; return { z: c.z, cx: Math.min(W - vw / 2, Math.max(vw / 2, c.cx)), cy: Math.min(H - vh / 2, Math.max(vh / 2, c.cy)) }; };
  const WIDE = { z: 1, cx: W / 2, cy: H / 2 };
  function closeOn(who) {
    const p = people.find((q) => q.who === who); const s = p.pos.scale;
    const top = GROUND - 1010 * s, boxH = 620 * s;                    // hat to chest
    let z = Math.min(3.1, Math.max(1.6, (H * 0.86) / boxH));
    // nobody half in frame: push a neighbour fully out or fully in, whichever moves the camera less; if neither fits, widen a little and try again
    for (let tries = 0; tries < 6; tries++) {
      const vw = W / z, vh = H / z;
      let cx = p.pos.x + p.pos.facing * vw * 0.07, ok = true;
      for (const q of people) {
        if (q === p) continue;
        const half = 160 * q.pos.scale, l = cx - vw / 2, r = cx + vw / 2, ql = q.pos.x - half, qr = q.pos.x + half;
        const mm = vw * 0.035; if (qr <= l + mm || ql >= r - mm || (ql >= l + mm && qr <= r - mm)) continue; // fully out or fully in, even after the push-in
        const m = vw * 0.035 + 12;                                       // room for the slow push-in
        const out = ql < l ? qr - l + m : -(r - ql + m);              // shift that pushes them out
        const inn = ql < l ? -(l - ql + m) : qr - r + m;              // shift that brings them in
        const pick = Math.abs(out) <= Math.abs(inn) ? out : inn;
        const keep = Math.abs((p.pos.x - (cx + pick)) / vw) < 0.34;     // the speaker stays well inside the frame
        if (keep) cx += pick; else { ok = false; break; }
      }
      if (ok) return clampCam({ z, cx, cy: top - vh * 0.06 + vh / 2 });
      z = Math.max(1.3, z * 0.85);
    }
    return clampCam({ z, cx: p.pos.x, cy: top - (H / z) * 0.06 + H / z / 2 });
  }
  function pointShot(whos) {
    const xs = [], ys = [];
    for (const w of whos) { const p = people.find((q) => q.who === w); if (!p) continue; xs.push(p.pos.x - 120, p.pos.x + 120); ys.push(GROUND - 1010 * p.pos.scale, GROUND); }
    if (target) { xs.push(target.x - 80, target.x + 80); ys.push(target.y - 80); }
    if (!xs.length) return WIDE;
    const bw = (Math.max(...xs) - Math.min(...xs)) * 1.2, bh = (Math.max(...ys) - Math.min(...ys)) * 1.15;
    const z = Math.max(1, Math.min(1.7, W / bw, H / bh));
    return clampCam({ z, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 });
  }
  const shots = [{ from: 0, cam: WIDE, kind: 'wide' }];
  const openUntil = Math.max(2.6, times[0].start + 1.6);
  times.forEach((l, i) => {
    const pts = pointMoves.filter((m) => i >= m.from && i <= m.to).map((m) => m.who);
    const opens = stage.moves.filter((m) => m.kind === 'open' && i >= m.from && i <= m.to);
    const cur = shots.at(-1).kind;
    let shot;
    const onScreen = (w) => people.some((q) => q.who === w);
    if (pts.filter(onScreen).length) shot = { kind: `point:${pts.join()}`, cam: pointShot([...new Set(pts.filter(onScreen))]) };
    else if (!onScreen(l.who)) shot = { kind: 'wide', cam: WIDE };              // narration: the whole picture
    else if (opens.length) shot = { kind: 'wide', cam: WIDE };                   // "this is the place": show the place
    else if (l.end - l.start >= 1.4 || (l.end - l.start >= 0.9 && cur !== `close:${l.who}`)) shot = { kind: `close:${l.who}`, cam: closeOn(l.who) };
    else return; // a very short line stays on the current shot
    const from = Math.max(i === 0 ? openUntil : 0, l.start - 0.2);
    const last = shots.at(-1);
    if (last.kind === shot.kind) return;
    if (from - last.from < 1.2 && shots.length > 1) { shots[shots.length - 1] = { ...shot, from: last.from }; return; } // no cuts closer than 1.2s
    shots.push({ ...shot, from });
  });
  shots.forEach((s, i) => { s.to = shots[i + 1]?.from ?? DUR; });
  // a close shot held longer than 7s cuts to a mid shot of the speaker and whoever stands nearest, halfway through
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (!s.kind.startsWith('close:') || s.to - s.from <= 7) continue;
    const who = s.kind.slice(6), me = people.find((q) => q.who === who);
    const near = people.filter((q) => q !== me).sort((a, b) => Math.abs(a.pos.x - me.pos.x) - Math.abs(b.pos.x - me.pos.x))[0];
    if (!near) continue; // nobody else in shot: hold the close
    const xs = [me.pos.x, near.pos.x], top = GROUND - 1010 * Math.max(me.pos.scale, near.pos.scale);
    const z = Math.max(1.2, Math.min(1.8, W / ((Math.max(...xs) - Math.min(...xs) + 520) * 1.1)));
    const mid = { kind: `mid:${who}`, from: s.from + (s.to - s.from) / 2, to: s.to, cam: clampCam({ z, cx: (xs[0] + xs[1]) / 2, cy: top + (H / z) / 2 - 40 }) };
    s.to = mid.from; shots.splice(i + 1, 0, mid); i++;
  }
  if (log) console.log('shots', shots.map((s) => `${s.from.toFixed(1)} ${s.kind}`).join(' | '));
  function camAt(t) {
    const s = shots.findLast((q) => t >= q.from) || shots[0];
    const k = (t - s.from) / Math.max(1, s.to - s.from);           // a slow push in across each shot
    return clampCam({ z: s.cam.z * (1 + 0.035 * k), cx: s.cam.cx, cy: s.cam.cy });
  }

  return { scene, stage, times, shots, camAt, frame, DUR, people, env };
}
