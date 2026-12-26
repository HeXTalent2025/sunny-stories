// The planning half of a puppet scene, shared by the renderer (scripts/puppet-scene.mjs) and the storyboard
// (api/episode.js action 'board'): staging, line timings, mouths, gestures, the camera plan, and the SVG of any moment.
import { execFileSync } from 'node:child_process';
import * as P from './puppets.mjs';
import { foreground, prop as drawProp, PROPS, FEET } from './scenery.mjs';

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
  const base = ep.stage?.[SCENE] || STAGE[SCENE] || { cast: {}, moves: [] }; // staging reviewed on /episode, else the built-in plan
  const stage = { ...base, moves: [...(base.moves || []), ...(base.acting || [])].map((m) => ({ ...m })) }; // + the acting pass (faces, reactions, physical play), kept apart so a restage keeps it                  // a copy: the automatic moves below are never saved
  const GROUND = (stage.groundY ? Math.min(0.985, Math.max(0.6, stage.groundY)) : 0.955) * H; // where feet stand in this place
  const SIZE = Math.min(1.3, Math.max(0.55, stage.size || 1)); // the cast smaller for a far view, larger for a near one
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
  else times = heardAll(times);
  // WORDS SPEECH-TO-TEXT MISSED (Jeff, 26 Dec: nobody's mouth moved on "Eugarie"): unusual words (Eugarie, mullu, the
  // First Peoples names) often aren't recognised, so their time sits outside the line or in a gap between words and the
  // mouth stays shut. For a line with a word that wasn't heard, the voice itself finds it: voiced sound right before or
  // after the line (up to the neighbouring lines) or in a gap inside it becomes an unnamed word, so the mouth opens on
  // its loudness. Numbers said as words ("fifty-two" heard as 52) count as heard.
  function heardAll(tm) {
    const NUM = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|first|second|third)$/;
    const N = (w) => String(w || '').toLowerCase().replace(/[^a-z]/g, '');
    const voiced = (t) => (env[Math.round(t * FPS)] || 0) > 0.12, step = 1 / FPS;
    const out = tm.map((l) => ({ ...l, words: (l.words || []).map((w) => [...w]) }));
    // voiced stretches (pauses under 0.12 s joined, at least 0.12 s long) between two times
    const runs = (from, to) => {
      const r = []; let a = null, last = null;
      for (let t = from; t < to; t += step) {
        if (voiced(t)) { if (a === null || t - last > 0.12) { if (a !== null && last - a >= 0.12) r.push([a, last]); a = t; } last = t; }
      }
      if (a !== null && last - a >= 0.12) r.push([a, last]);
      return r;
    };
    // which end of each line lost a word: before its first heard word (lead) or after its last (tail)
    const lost = out.map((l, i) => {
      if (!l.words.length || l.who === 'narrator') return {};
      const heard = new Set(l.words.map((w) => N(w[2])));
      const said = (scene.lines[i]?.text.match(/[A-Za-z']+/g) || []).map(N).filter(Boolean);
      const ok = said.map((w) => heard.has(w) || NUM.test(w));
      if (ok.every(Boolean)) return {};
      const f = ok.indexOf(true), z = ok.lastIndexOf(true);
      return { lead: f !== 0, tail: z !== said.length - 1, inner: ok.slice(Math.max(0, f), z + 1).includes(false),
        leadText: said.slice(0, Math.max(0, f)).join(''), tailText: said.slice(z + 1).join('') }; // letters for the mouth shapes
    });
    // the gap after each line: unheard voice goes to whichever neighbour lost a word at that end (the nearer one if both)
    out.forEach((l, i) => {
      const nx = out[i + 1], want = lost[i].tail, wantN = nx && lost[i + 1].lead;
      if (!want && !wantN) return;
      const g0 = l.end + 0.02, g1 = nx ? nx.start - 0.02 : Math.min(DUR, l.end + 1.5);
      for (const [a, b] of runs(g0, g1)) {
        const toThis = want && (!wantN || a - l.end <= nx.start - b);
        const who = toThis ? l : nx, gap = toThis ? a - l.end : nx.start - b;
        if (gap > 1.0) continue; // too far from the line to be part of it
        who.words.push([a, b, toThis ? lost[i].tailText : lost[i + 1].leadText]); who.words.sort((p, q) => p[0] - q[0]);
        who.start = Math.min(who.start, a); who.end = Math.max(who.end, b);
      }
    });
    if (lost[0]?.lead && out[0]) for (const [a, b] of runs(Math.max(0, out[0].start - 1.0), out[0].start - 0.02)) { out[0].words.unshift([a, b, lost[0].leadText]); out[0].start = Math.min(out[0].start, a); }
    // a word lost in the middle: voiced gaps inside the line
    out.forEach((l, i) => {
      if (!lost[i].inner) return;
      for (let k = l.words.length - 1; k > 0; k--) {
        const g0 = l.words[k - 1][1], g1 = l.words[k][0]; if (g1 - g0 < 0.25) continue;
        let v = 0, n = 0; for (let t = g0; t < g1; t += step) { n++; if (voiced(t)) v++; }
        if (v / n > 0.3) l.words.splice(k, 0, [g0 + 0.02, g1 - 0.02, '']);
      }
    });
    return out;
  }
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
  // RUBY WRITES ON THE WORD (Jeff, 26 Dec 2026: the notebook came up early, a restage had widened a timed write to the
  // whole line): a write staged across a line that also has a word card starts on that word and lasts a short beat
  for (const m of stage.moves.filter((q) => q.who === 'ruby' && q.kind === 'write' && q.from != null && q.at == null)) {
    const card = stage.moves.find((q) => q.kind === 'word' && q.from === m.from && q.match);
    const w = card && times[m.from]?.words?.find((x) => String(x[2] || '').toLowerCase().replace(/[^a-z]/g, '').startsWith(String(card.match).toLowerCase()));
    if (w) { m.at = w[0]; m.dur = 2.6; delete m.from; delete m.to; }
  }
  // A CROUCH NEEDS A REASON (Jeff, 26 Dec 2026: "there's no reason for her to crouch unless she was picking something up
  // off the ground"): a staged crouch stays only when the lines around it are about something on the ground, or a
  // close look at a prop is on screen then; otherwise it's dropped
  const LOW = /\b(pick\w*|shells?|sand|ground|footprints?|tracks?|crabs?|pipis?|bugs?|ants?|rock pools?|rocks?|flowers?|leaf|leaves|feathers?|starfish|turtles?|hatchlings?|eggs?|dig\w*|bend\w*|crouch\w*|kneel\w*|look (?:at|down)|down here|found|find)\b/i;
  stage.moves = stage.moves.filter((m) => {
    if (m.kind !== 'crouch') return true;
    if (m.reason) return true;
    const li = m.from ?? times.findIndex((l) => m.at != null && m.at >= l.start - 0.5 && m.at <= l.end + 0.5);
    const near = [li - 1, li, li + 1].map((k) => scene.lines[k]?.text || '').join(' ');
    return LOW.test(near) || stage.moves.some((q) => q.kind === 'prop' && q.from != null && Math.abs(q.from - li) <= 1);
  });
  const castHere = Object.keys(stage.cast || {});
  // HELLO ON THEIR NAMES (Jeff, 26 Dec 2026: the introduction close-ups were lost in a restage): in the episode's first
  // story scene, when the narrator says a cast member's name, cut to them waving to the audience, unless the staging
  // already has a hello for them
  const firstStory = ep.script.scenes.find((x) => x.id !== ep.hook)?.id === SCENE;
  if (firstStory) times.forEach((l, i) => {
    if (l.who !== 'narrator' || !l.words?.length) return;
    const names = l.words.map((x) => [x[0], String(x[2] || '').toLowerCase().replace(/[^a-z]/g, '')]).filter(([, w]) => castHere.includes(w));
    names.forEach(([at, who], k) => {
      if (stage.moves.some((m) => m.kind === 'wave' && m.cam && m.who === who)) return;
      const next = names[k + 1]?.[0] ?? l.end + 0.6;
      stage.moves.push({ who, kind: 'wave', at, dur: Math.max(1.2, Math.min(2.2, next - at - 0.15)), cam: true, auto: true });
    });
  });
  // SOMETHING TO DO WHILE THE NARRATOR TALKS (Jeff, 26 Dec 2026: "on the narrated parts the cast could be doing things"):
  // anyone on stage with nothing staged during a narrated stretch gets small business of their own, in character, spaced
  // out so it reads as life rather than a routine. Never during a walk, never over someone's own staged move.
  // actions big enough to read in a wide shot (a glance or a nod doesn't show at that size)
  const BUSINESS = { gran: [['open', 2.0], ['point', 2.2], ['shrug', 1.4]], ruby: [['point', 2.0], ['cheer', 1.4], ['lookup', 1.6]], sam: [['binoculars', 2.8], ['jump', 1.0], ['point', 1.8]] };
  const busyAt = (who, a, b) => stage.moves.some((m) => m.who === who && (() => { const [x, y] = m.at != null ? [m.at - 0.2, m.at + (m.dur || 1.8)] : m.from != null && times[m.from] ? [times[m.from].start - 0.35, (times[m.to ?? m.from] || times[m.from]).end + 0.25] : [1e9, 1e9]; return x < b && y > a; })());
  const walkEnd = Math.max(0, ...stage.moves.filter((m) => ['walkin', 'walkto', 'run'].includes(m.kind)).map((m) => (m.at ?? 0) + (m.dur || 2.4)));
  times.forEach((l, i) => {
    if (l.who !== 'narrator' || l.end - l.start < 3) return;
    castHere.forEach((who, ci) => {
      const bank = BUSINESS[who]; if (!bank) return;
      for (let t = Math.max(l.start + 0.5, walkEnd + 0.4) + ci * 1.4, k = i + ci; t < l.end - 1.2; t += 3.6 + ci * 0.7, k++) {
        const [kind, dur] = bank[k % bank.length];
        if (!busyAt(who, t - 0.3, t + dur + 0.3)) stage.moves.push({ who, kind, at: t, dur, auto: 'business' });
      }
    });
  });
  // A HAND ON THE BIG WORD (Muse's review, 26 Dec 2026: "4s+ stretches where only mouths move"): in a line of 3 s or
  // more from someone on screen with nothing staged then, a small open-hand gesture lands on its longest word (the one
  // most likely stressed), at most one every 4 s. Timed, so it never reads as "this is the place" to the camera
  // off unless the episode asks (ep.handBeats; Jeff, 26 Dec 2026: arm movements that aren't intended are distracting)
  if (ep.handBeats) times.forEach((l) => {
    if (!castHere.includes(l.who) || l.end - l.start < 3 || !l.words?.length) return;
    let last = -9;
    const words = l.words.filter((w) => w[0] > l.start + 0.4 && w[1] < l.end - 0.3).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
    for (const w of words) {
      if (Math.abs(w[0] - last) < 4) continue;
      const at = w[0] - 0.15;
      if (busyAt(l.who, at - 0.3, at + 1.4) || at < walkEnd + 0.3) continue;
      stage.moves.push({ who: l.who, kind: 'open', at, dur: 1.1, auto: 'beat' }); last = w[0];
      if (words.length < 6 || stage.moves.filter((m) => m.auto === 'beat' && m.who === l.who && m.at >= l.start && m.at <= l.end).length >= Math.ceil((l.end - l.start) / 4)) break;
    }
  });
  // Ruby writes whenever she says she's writing (Jeff, 24 Dec: "she is going to be doing this a lot"): the notebook comes
  // up as the word is said and she keeps writing a moment after the line, unless the staging already has her writing then
  const WRITE_RE = /\b(writ\w*|put(?:ting)? (?:that|it) (?:in|down)|jot\w*|note (?:that|it))\b/i;
  scene.lines.forEach((l, i) => {
    if (l.who !== 'ruby' || !WRITE_RE.test(l.text) || !times[i] || !stage.cast?.ruby) return;
    if (stage.moves.some((m) => m.who === 'ruby' && m.kind === 'write' && m.from != null && i >= m.from && i <= (m.to ?? m.from))) return;
    const w = times[i].words?.find((x) => /^(writ|put|jot|note)/i.test(String(x[2] || '')));
    const at = w ? w[0] : times[i].start + 0.2;
    stage.moves.push({ who: 'ruby', kind: 'write', at, dur: Math.max(1.8, times[i].end - at + 1.4), auto: true });
  });
  // IN OR OUT (Jeff, 26 Dec 2026: "arm movements can be distracting when not intentional", "use the laughing, gulping,
  // ooh'ing sounds sparingly ... find a quick and easy way to say what's in/out"): every gesture and listener sound gets
  // an id; Jeff's picks (stage.pick {id: 'in'|'out'}, set on /episode) win; 'out' takes it out of the scene
  const PICK = stage.pick || {};
  const CHOICE_KINDS = new Set(['react', 'point', 'open', 'wave', 'cheer', 'shrug', 'binoculars', 'jump', 'crouch', 'wow', 'laugh', 'think', 'lookup', 'lookdown', 'shiver', 'run', 'walkto', 'fx']);
  const choiceId = (m) => [m.who || '', m.kind, m.sound || m.what || '', m.from ?? '', m.at != null ? (+m.at).toFixed(1) : ''].join('|');
  stage.moves.forEach((m) => { if (CHOICE_KINDS.has(m.kind)) m.cid = choiceId(m); });
  const CANDS = stage.moves.filter((m) => m.cid).map((m) => ({ ...m }));
  stage.moves = stage.moves.filter((m) => !m.cid || PICK[m.cid] !== 'out');
  if (log) console.log('timings', times.map((t) => `${t.who} ${t.start.toFixed(2)}-${t.end.toFixed(2)}`).join(' | '));

  const WIDE_CAM = { z: 1, cx: W / 2, cy: H / 2 };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // ---- the setting's own life (stage.env). Everything is drawn in the place's space and culled off camera ----
  const ENV = stage.env || ep.env || (mark?.horizonY != null ? 'beach' : 'none');
  // how windy the place is: the breeze in hair, hats, pages and grass (stage.wind overrides)
  const WINDY = stage.wind ?? ({ beach: 1, lookout: 1, river: 0.7, bush: 0.6, desert: 0.8, snow: 0.6, rain: 0.7, rainforest: 0.3, night: 0.3, city: 0.3, indoor: 0 }[ENV] ?? 0.5);
  // (A morning-light grade was tried on 26 Dec 2026 and removed the same day: Jeff found it softened the cast. No overlay on the frame.)
  const horizon = (mark?.horizonY ?? 0.5) * H, shore = (mark?.shoreY ?? 0.6) * H;
  // NO SEA LINES (Jeff, 26 Dec 2026: sparkles and wave crests landed in the sky, in trees and over the horizon; we can't
  // place them reliably in a picture, so they are gone, along with the far-off boats and surfers)
  const sparks = false && ['beach', 'river'].includes(ENV) && mark?.horizonY != null && mark?.shoreY != null && shore > horizon + 10
    ? Array.from({ length: 46 }, (_, i) => ({ x: rnd(i) * W, y: horizon + 6 + rnd(i + 99) * (shore - horizon - 12), w: 6 + rnd(i + 7) * 16, sp: 0.6 + rnd(i + 3) * 1.6, ph: rnd(i + 5) * 6.28 }))
    : [];
  // ROLLING CRESTS (Muse's review, 26 Dec 2026: "the ocean is static"): short white wave crests that rise in the sea
  // band, roll a little towards the shore as they grow, and fade, each on its own slow cycle
  const crests = sparks.length ? Array.from({ length: 14 }, (_, i) => ({ x: rnd(i + 300) * W, f: 0.35 + rnd(i + 310) * 0.55, len: 50 + rnd(i + 320) * 90, per: 5 + rnd(i + 330) * 4, ph: rnd(i + 340) })) : [];
  const flyers = { beach: [{ at: 3, y: 0.18, dir: 1, dur: 9 }, { at: 15, y: 0.12, dir: -1, dur: 11 }, { at: 28, y: 0.22, dir: 1, dur: 8 }],
    lookout: [{ at: 2, y: 0.2, dir: -1, dur: 14 }, { at: 20, y: 0.15, dir: 1, dur: 12 }], river: [{ at: 6, y: 0.2, dir: 1, dur: 10 }], city: [{ at: 8, y: 0.12, dir: -1, dur: 7 }] }[ENV] || [];
  const drift = (n, seed) => Array.from({ length: n }, (_, i) => ({ x: rnd(i + seed) * W, y: rnd(i + seed + 50) * H, sp: 0.5 + rnd(i + seed + 9), ph: rnd(i + seed + 3) * 6.28, s: rnd(i + seed + 7) }));
  const LEAVES = drift(16, 200), SNOW = drift(90, 400), RAIN = drift(70, 600), MOTES = drift(40, 800), STARS = drift(70, 1000), FLIES = drift(14, 1200);
  const wrap = (v, m) => ((v % m) + m) % m;
  // THE SKY (Jeff, 26 Dec 2026: "adding some movement in the sky would be good"): the place's sky map (images[id].sky,
  // made by scripts/continuity.mjs) says where the open sky is. Paper clouds drift slowly with the breeze in the sky's
  // widest bands and fade out before they could touch a tree, building or hill; gulls fly only in sky too. No map, no clouds.
  const SKYMAP = ep.images?.[SCENE]?.sky;
  // a square counts as sky only if its neighbours are sky too: a safe margin from treetops, roofs and headlands, where
  // the map's squares straddle the edge
  // each column's sky runs down from the top edge to the first thing that isn't sky (a treetop, a roof, a headland); a
  // point counts as sky only if it's two squares clear of that in its own column and the columns either side
  const DEPTH = SKYMAP ? Array.from({ length: SKYMAP.w }, (_, gx) => { let d = 0; while (d < SKYMAP.h && SKYMAP.rows[d][gx] === '1') d++; return d; }) : [];
  const skyAt = (x, y) => { if (!SKYMAP) return 0; const gx = Math.floor(x / W * SKYMAP.w), gy = Math.floor(y / H * SKYMAP.h);
    if (gx < 0 || gx >= SKYMAP.w || gy < 0) return gx >= 0 && gx < SKYMAP.w && DEPTH[gx] > 2 ? 1 : 0;
    for (let dx = -1; dx <= 1; dx++) { const d = DEPTH[Math.min(SKYMAP.w - 1, Math.max(0, gx + dx))]; if (gy > d - 3) return 0; }
    return 1; };
  const skyShare = (x, y, w, h) => { let n = 0, k = 0; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 3; j++) { k++; n += skyAt(x - w / 2 + w * i / 6, y - h * 0.7 + h * 1.2 * j / 3); } return n / k; };
  const CLOUDS = (() => {
    if (!SKYMAP || ['night', 'rain', 'indoor'].includes(ENV)) return [];
    // rows of the grid that are open sky across most of the width, highest first
    const lanes = SKYMAP.rows.map((r, gy) => { const y = (gy + 0.5) / SKYMAP.h * H; let n = 0; for (let gx = 0; gx < SKYMAP.w; gx++) n += skyAt((gx + 0.5) / SKYMAP.w * W, y); return { y, share: n / SKYMAP.w }; }).filter((l) => l.share > 0.45 && l.y > H * 0.04).map((l) => l.y);
    if (lanes.length < 2) return [];
    const pick = (f) => lanes[Math.min(lanes.length - 1, Math.floor(f * lanes.length))];
    const sd = (SCENE.charCodeAt(1) || 3) % 5;
    return [0, 1, 2].map((i) => ({ x0: rnd(i + 40 + sd) * W, y: pick([0.15, 0.55, 0.3][i]), s: [1, 0.72, 0.86][i] * (0.9 + 0.2 * rnd(i + 60)), v: [7, 4.5, 5.8][i], shape: i }));
  })();
  const cloud = (x, y, s, shape, o) => { const blobs = [[[-70, 0, 44], [-20, -26, 56], [38, -12, 48], [78, 6, 34]], [[-50, 0, 38], [0, -22, 50], [52, -2, 38]], [[-80, 4, 34], [-34, -18, 46], [18, -28, 52], [68, -6, 40]]][shape];
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(2)})" opacity="${o.toFixed(2)}"><ellipse cx="0" cy="34" rx="120" ry="7" fill="#9fb8cc" opacity="0.25"/>${blobs.map(([bx, by, r]) => `<circle cx="${bx}" cy="${by}" r="${r}" fill="#fbfaf4"/>`).join('')}<rect x="-112" y="0" width="224" height="34" rx="17" fill="#fbfaf4"/><rect x="-104" y="22" width="208" height="12" rx="6" fill="#e6edf2"/></g>`; };
  function ambient(t, c) {
    const vw = W / c.z, vh = H / c.z, inView = (x, y, m = 40) => x > c.cx - vw / 2 - m && x < c.cx + vw / 2 + m && y > c.cy - vh / 2 - m && y < c.cy + vh / 2 + m;
    let out = '';
    out += CLOUDS.map((k) => { const x = wrap(k.x0 + t * k.v, W + 520) - 260, cw = 240 * k.s, ch = 90 * k.s;
      const o = Math.max(0, Math.min(1, (skyShare(x, k.y, cw, ch) - 0.86) / 0.14)) * 0.96; // fades before it reaches anything that isn't sky
      return o > 0.02 && inView(x, k.y, 200) ? cloud(x, k.y, k.s, k.shape, o) : ''; }).join('');
    out += sparks.map((g) => { if (!inView(g.x, g.y)) return ''; const o = Math.pow(Math.max(0, Math.sin(t * g.sp + g.ph)), 6) * 0.85; if (o < 0.04) return '';
      const persp = 0.5 + 0.5 * (g.y - horizon) / Math.max(1, shore - horizon);
      return `<rect x="${(g.x + Math.sin(t * 0.3 + g.ph) * 6).toFixed(1)}" y="${g.y.toFixed(1)}" width="${(g.w * persp).toFixed(1)}" height="${(2.2 * persp + 0.8).toFixed(1)}" rx="1.5" fill="#ffffff" opacity="${o.toFixed(2)}"/>`; }).join('');
    out += crests.map((c) => {
      const k = wrap(t / c.per + c.ph, 1), y0 = horizon + (shore - horizon) * c.f, y = y0 + (shore - horizon) * 0.08 * k;
      const persp = 0.45 + 0.55 * (y - horizon) / Math.max(1, shore - horizon), len = c.len * persp * (0.6 + 0.4 * k);
      const o = Math.sin(Math.PI * k) ** 2 * 0.55; if (o < 0.04 || !inView(c.x, y, len)) return '';
      return `<path d="M${(c.x - len / 2).toFixed(1)} ${y.toFixed(1)} Q${c.x.toFixed(1)} ${(y - 3.5 * persp).toFixed(1)} ${(c.x + len / 2).toFixed(1)} ${y.toFixed(1)}" stroke="#ffffff" stroke-width="${(2.6 * persp + 0.6).toFixed(1)}" stroke-linecap="round" fill="none" opacity="${o.toFixed(2)}"/>`; }).join('');
    // A LIVED-IN PLACE (Jeff, 26 Dec 2026): far-off life, tiny and muted, ONLY where staging found it in this picture
    // (stage.life {boatY, surfer {x,y}, walkY, walkX [l, r]}, fractions of the place; Jeff 26 Dec: a boat sailed across
    // the sky where the sea's horizon was hidden behind land, so nothing is guessed from the landmark's lines any more)
    const LIFE = null; // far-off boats, surfers and walkers: removed (Jeff, 26 Dec 2026)
    if (LIFE) {
      const sd = (SCENE.charCodeAt(1) || 3) % 7, ink = '#4a5560';
      if (LIFE.boatY != null) { const bx = wrap(-80 + (t + sd * 9) * 14, W + 160) - 80, by = LIFE.boatY * H + 2; // a boat sailing along the horizon
        if (inView(bx, by)) out += `<g transform="translate(${bx.toFixed(1)} ${by.toFixed(1)})" opacity="0.85"><path d="M-16 0 L16 0 L11 6 L-11 6 Z" fill="${ink}"/><path d="M0 -1 L0 -24 L13 -2 Z" fill="#f4efe2" stroke="${ink}" stroke-width="1.2"/></g>`; }
      if (LIFE.surfer) { const sx = LIFE.surfer.x * W + Math.sin(t * 0.05 + sd) * 20, sy = LIFE.surfer.y * H + Math.sin(t * 1.6 + sd) * 2.5; // a surfer waiting for a wave
        if (inView(sx, sy)) out += `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})" opacity="0.8"><path d="M-12 2 L12 2" stroke="#e8d9b0" stroke-width="3.5" stroke-linecap="round"/><rect x="-3" y="-11" width="6" height="12" rx="3" fill="${ink}"/><circle cx="0" cy="-14" r="3.2" fill="${ink}"/></g>`; }
      // the far-off walkers and dog are gone (Jeff, 26 Dec 2026: on scene 2 they floated in the sky through several
      // restages; their height came from a guess at the waterline, which vision can't place reliably)
      if (false && LIFE.walkY != null) {
        const [l, r] = (LIFE.walkX || [0.1, 0.9]).map((v) => v * W), span = Math.max(60, r - l), wy = LIFE.walkY * H;
        const along = (off, sp) => l + wrap(off + t * sp, span);
        const walk = (x, col, ph) => { const step = Math.sin(t * 5 + ph) * 2.2;
          return inView(x, wy) ? `<g transform="translate(${x.toFixed(1)} ${wy.toFixed(1)})" opacity="0.8"><path d="M-2 0 L${(-2 + step).toFixed(1)} 9 M2 0 L${(2 - step).toFixed(1)} 9" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/><rect x="-4" y="-13" width="8" height="14" rx="3" fill="${col}"/><circle cx="0" cy="-17" r="3.6" fill="${ink}"/></g>` : ''; };
        const x0 = along(sd * 37, 9);
        out += walk(x0, '#c46a55', 0) + (x0 - 18 > l ? walk(x0 - 18, '#6a8fb0', 1.7) : '');
        const dx = x0 + 30 + Math.sin(t * 0.9) * 10, hop = Math.abs(Math.sin(t * 7)) * 2.5;
        if (dx < r && inView(dx, wy)) out += `<g transform="translate(${dx.toFixed(1)} ${(wy + 5 - hop).toFixed(1)})" opacity="0.8"><rect x="-7" y="-5" width="13" height="6" rx="3" fill="#7a5a3a"/><circle cx="7" cy="-6" r="3" fill="#7a5a3a"/><path d="M-6 0 L-6 4 M4 0 L4 4" stroke="#7a5a3a" stroke-width="1.8"/></g>`;
      }
    }
    out += flyers.map((g) => { const k = (t - g.at) / g.dur; if (k < 0 || k > 1) return '';
      const x = g.dir > 0 ? -60 + k * (W + 120) : W + 60 - k * (W + 120), y = g.y * H + Math.sin(k * 9) * 10, flap = Math.sin(t * 9 + g.at) * 9;
      if (!inView(x, y) || (SKYMAP && !skyAt(x, y))) return ''; // gulls stay in open sky
      return `<path d="M${x - 22} ${y} Q${x - 11} ${y - 8 - flap} ${x} ${y} Q${x + 11} ${y - 8 - flap} ${x + 22} ${y}" fill="none" stroke="#3f4a55" stroke-width="3.2" stroke-linecap="round" opacity="0.8"/>`; }).join('');
    // things living in the place (stage.extras): e.g. two pelicans floating off the harbour, bobbing and turning their heads
    out += (stage.extras || []).filter((e) => PROPS.includes(e.what)).map((e, i) => {
      // e.y is where its feet are (things that stand); a slow head bob, no floating
      const s = e.s || 0.2, x = e.x * W, y = e.y * H - (FEET[e.what] || 0) * s;
      if (!inView(x, y, 140 * s / 0.2)) return '';
      return `<ellipse cx="${x.toFixed(1)}" cy="${(e.y * H).toFixed(1)}" rx="${(130 * s).toFixed(1)}" ry="${(14 * s).toFixed(1)}" fill="#2a1d10" opacity="0.18"/><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(s * (e.facing || 1)).toFixed(3)} ${s.toFixed(3)})" filter="url(#lift)">${drawProp(e.what, t + i * 3)}</g>`; }).join('');
    if (ENV === 'bush' || ENV === 'rainforest') { // leaves drifting down, turning; two butterflies
      out += LEAVES.map((g, i) => { const x = wrap(g.x + t * 30 * (g.s - 0.3) + Math.sin(t * g.sp + g.ph) * 40, W), y = wrap(g.y + t * (40 + 40 * g.s), H); if (!inView(x, y)) return '';
        return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(8 + 6 * g.s).toFixed(1)}" ry="${(4 + 2 * g.s).toFixed(1)}" fill="${['#7a9a3a', '#a8862e', '#5f7d2c', '#b5652e'][i % 4]}" opacity="0.85" transform="rotate(${((t * 90 * g.sp + g.ph * 57) % 360).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`; }).join('');
      out += [0, 1].map((i) => { const x = wrap(300 + i * 900 + t * 40 + Math.sin(t * 0.7 + i) * 160, W), y = H * (0.45 + 0.1 * i) + Math.sin(t * 1.3 + i * 2) * 60, f = Math.abs(Math.sin(t * 12 + i)); if (!inView(x, y)) return '';
        const col = ENV === 'rainforest' ? '#2f7fd1' : '#e8a33a';
        return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><ellipse cx="-9" cy="0" rx="${(10 * f + 2).toFixed(1)}" ry="8" fill="${col}"/><ellipse cx="9" cy="0" rx="${(10 * f + 2).toFixed(1)}" ry="8" fill="${col}"/><rect x="-1.5" y="-8" width="3" height="16" rx="1.5" fill="#2b2523"/></g>`; }).join('');
      if (ENV === 'rainforest') out += RAIN.slice(0, 24).map((g) => { const x = g.x, y = wrap(g.y + t * 260 * (0.6 + g.s), H); if (!inView(x, y)) return '';
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="2" height="${(10 + 8 * g.s).toFixed(1)}" rx="1" fill="#dff1ff" opacity="0.55"/>`; }).join('');
    }
    if (ENV === 'desert') { // warm dust on the breeze, a hawk circling high
      out += MOTES.map((g) => { const x = wrap(g.x + t * (50 + 70 * g.s), W), y = H * 0.55 + g.y * 0.4 + Math.sin(t * g.sp + g.ph) * 12; if (!inView(x, y)) return '';
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2 + 3 * g.s).toFixed(1)}" fill="#d9a066" opacity="${(0.25 + 0.3 * g.s).toFixed(2)}"/>`; }).join('');
      const a = t * 0.35, hx = W * 0.62 + Math.cos(a) * 220, hy = H * 0.16 + Math.sin(a) * 50;
      if (inView(hx, hy)) out += `<path d="M${hx - 30} ${hy} Q${hx - 14} ${hy - 9} ${hx} ${hy} Q${hx + 14} ${hy - 9} ${hx + 30} ${hy}" fill="none" stroke="#3a2c22" stroke-width="4" stroke-linecap="round"/>`;
    }
    if (ENV === 'snow') out += SNOW.map((g) => { const x = wrap(g.x + Math.sin(t * g.sp + g.ph) * 30 + t * 15, W), y = wrap(g.y + t * (35 + 55 * g.s), H); if (!inView(x, y)) return '';
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2 + 4 * g.s).toFixed(1)}" fill="#ffffff" opacity="${(0.6 + 0.4 * g.s).toFixed(2)}"/>`; }).join('');
    if (ENV === 'rain') out += RAIN.map((g) => { const x = wrap(g.x - t * 120, W), y = wrap(g.y + t * (700 + 300 * g.s), H); if (!inView(x, y)) return '';
      return `<path d="M${x.toFixed(1)} ${y.toFixed(1)} l-6 ${(22 + 14 * g.s).toFixed(1)}" stroke="#e8f2fa" stroke-width="2" opacity="0.45" stroke-linecap="round"/>`; }).join('');
    if (ENV === 'night') {
      out += STARS.map((g) => { const x = g.x, y = g.y * 0.42; if (!inView(x, y)) return ''; const o = 0.6 + 0.4 * Math.pow(Math.max(0, Math.sin(t * g.sp * 1.5 + g.ph)), 3);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2.5 + 3 * g.s).toFixed(1)}" fill="#fff7d6" opacity="${o.toFixed(2)}"/>`; }).join('');
      out += FLIES.map((g) => { const x = g.x + Math.sin(t * g.sp + g.ph) * 60, y = H * 0.62 + g.y * 0.3 + Math.cos(t * g.sp * 0.8 + g.ph) * 40; if (!inView(x, y)) return ''; const o = Math.pow(Math.max(0, Math.sin(t * 2 * g.sp + g.ph)), 2);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#f4f08a" opacity="${(0.15 + 0.75 * o).toFixed(2)}"/>`; }).join('');
    }
    if (ENV === 'city' || ENV === 'indoor') out += MOTES.slice(0, 24).map((g) => { const x = wrap(g.x + Math.sin(t * 0.2 * g.sp + g.ph) * 50, W), y = wrap(g.y - t * 6 * g.sp, H); if (!inView(x, y)) return '';
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.5 + 2 * g.s).toFixed(1)}" fill="#fff8e6" opacity="${(0.25 + 0.25 * g.s).toFixed(2)}"/>`; }).join('');
    return out;
  }

  // ---- the cast: where each stands at any moment (walk-ins, walks to a new spot, walk-offs, turns) ----
  const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const lineAt = (i) => times[Math.max(0, Math.min(times.length - 1, i | 0))];
  // a video call (Mum and Dad on Gran's phone): from the first caller line to the last, or stage.call {from, to} line numbers
  const CALLERS = ['mum', 'dad'];
  const callIdx = scene.lines.map((l, i) => (CALLERS.includes(l.who) ? i : -1)).filter((i) => i >= 0);
  const callSpan = callIdx.length ? [lineAt(stage.call?.from ?? Math.max(0, callIdx[0] - 1)).start - 0.6, lineAt(stage.call?.to ?? callIdx.at(-1) + 2).end + 0.4] : null;
  const callOn = (t) => (callSpan ? Math.max(0, Math.min(1, (t - callSpan[0]) / 0.6, (callSpan[1] + 0.6 - t) / 0.6)) : 0);
  // a move lasts from its line to its last line, or for dur seconds from at (a moment inside a line, e.g. a wave on a name)
  const span = (m) => (m.at != null && m.kind !== 'walkin' && m.kind !== 'drive' ? [m.at - 0.2, m.at + (m.dur || 1.8)] : [lineAt(m.from ?? 0).start - 0.35, lineAt(m.to ?? m.from ?? 0).end + 0.25]);
  const on = (m, t) => { const [a, b] = span(m); return ease(a, a + 0.5, t) * (1 - ease(b, b + 0.6, t)); };
  // LISTENER NOISES (Jeff, 26 Dec 2026): a 'react' move is a listener's little sound (laugh, giggle, ooh, gasp, hmm, aww)
  // just after the line it reacts to (or at a set time), with the face that goes with it; puppet-scene mixes the sound
  const REACT_FACE = { laugh: 'laugh', giggle: 'laugh', ooh: 'wow', gasp: 'wow', hmm: 'think', aww: 'grin' };
  // a reaction is over before anyone's next line starts (Jeff, 26 Dec 2026: Gran's laugh after "Rude" ran over her own
  // next line): it's cut to fit the gap (faded), or left out if the gap is too short to hear it
  const reactMoves = stage.moves.filter((m) => m.kind === 'react' && REACT_FACE[m.sound]).map((m) => {
    const at = m.at ?? lineAt(m.from ?? 0).end - 0.05, next = times.find((l) => l.start > at + 0.05)?.start ?? Infinity, room = next - at - 0.12;
    return { ...m, at, dur: Math.min(0.9, Math.max(0, room)), max: room };
  }).filter((m) => m.max >= 0.35).filter((() => {
    // SPARINGLY (Jeff, 26 Dec 2026: "Sam's gulp in s0 ... a lot of noise over each other"): by default no gasps (they read
    // as a gulp), at most two listener sounds a scene, 6 s apart, laughs first; anything Jeff marked 'in' always stays
    const RANK = { laugh: 0, giggle: 0, aww: 1, ooh: 2, hmm: 3, gasp: 9 }, kept = [];
    return (m, _i, all) => {
      if (PICK[m.cid] === 'in') return true;
      if (m.sound === 'gasp') return false;
      const better = all.filter((o) => PICK[o.cid] !== 'in' && o.sound !== 'gasp').sort((a, b) => (RANK[a.sound] ?? 5) - (RANK[b.sound] ?? 5) || a.at - b.at);
      const pick = []; for (const o of better) { if (pick.length >= 2 || pick.some((q) => Math.abs(q.at - o.at) < 6)) continue; pick.push(o); }
      return pick.includes(m);
    };
  })());
  const reactOn = (who, faces, t) => reactMoves.filter((m) => m.who === who && faces.includes(REACT_FACE[m.sound])).reduce((a, m) => Math.max(a, on({ at: m.at, dur: m.dur }, t)), 0);
  const target = mark?.found ? { x: mark.x * W, y: (mark.y - 0.07) * H } : null;
  // ROOM BETWEEN THEM (Jeff, 26 Dec 2026: stood a body-width apart, close-ups couldn't leave a neighbour out and the wide
  // read as one small bunch): the cast stand at least a comfortable body-width apart, spread evenly about where they were
  // staged, kept inside the frame. The staging's order and middle stay the same.
  {
    const ids = Object.keys(stage.cast).filter((w) => HEIGHT[w]).sort((a, b) => stage.cast[a].x - stage.cast[b].x);
    const half = (w) => (160 * HEIGHT[w] * H * SIZE) / 1000 / W;               // half a body, as a fraction of the width
    if (ids.length > 1) {
      const xs = ids.map((w) => stage.cast[w].x), mid0 = (xs[0] + xs.at(-1)) / 2;
      // a close-up is about a third of the width wide: neighbours ~0.19 of the width apart can be left out of each other's close-ups
      for (let i = 1; i < ids.length; i++) { const need = Math.max(half(ids[i - 1]) + half(ids[i]) + 0.045, Number(stage.spacing) || 0.16); if (xs[i] - xs[i - 1] < need) xs[i] = xs[i - 1] + need; }
      const shift = mid0 - (xs[0] + xs.at(-1)) / 2;
      const lo = 0.1, hi = 0.9, fix = Math.max(lo - (xs[0] + shift), 0) - Math.max((xs.at(-1) + shift) - hi, 0);
      stage.cast = { ...stage.cast };
      ids.forEach((w, i) => { stage.cast[w] = { ...stage.cast[w], x: +(xs[i] + shift + fix).toFixed(3) }; });
    }
  }
  const people = Object.entries(stage.cast).map(([who, c]) => ({ who, c, pos: { x: c.x * W, y: GROUND, scale: (HEIGHT[who] * H * SIZE) / 1000, facing: c.facing } }));
  // walks: walkin (from off to the mark at the start), walkto (to a new x from a line), walkout (off the edge from a line)
  function walksOf(who) {
    // physical play (Jeff, 26 Dec 2026): 'run' is a quick walkto (Sam racing to the water's edge); any walk can start at a time (at) instead of a line
    return stage.moves.filter((m) => m.who === who && ['walkin', 'walkto', 'walkout', 'run'].includes(m.kind)).map((m) => {
      const at = m.kind === 'walkin' ? (m.at ?? 0.2) : m.at ?? lineAt(m.from).start + (m.delay || 0);
      const to = m.kind === 'walkout' ? (m.toX ?? ((stage.cast[who]?.x ?? 0.5) < 0.5 ? -0.15 : 1.15)) : m.toX;
      // a walk-in starts just past the frame's edge (Muse's review, 26 Dec 2026: scene 2 opened on empty beach for 2 s)
      const fromX = m.kind === 'walkin' ? Math.max(-0.07, Math.min(1.07, m.fromX ?? 1.07)) : m.fromX;
      return { ...m, fromX, at, dur: m.dur || (m.kind === 'walkin' ? 2.4 : m.kind === 'run' ? 1.1 : 2.8), to };
    }).sort((a, b) => a.at - b.at);
  }
  const WALKS = Object.fromEntries(people.map((p) => [p.who, walksOf(p.who)]));
  // THE WALK (23 Dec 2026): the stride is tied to the distance walked, so feet stay planted (P.strideOf per character);
  // the walk fades in and out, leans back a touch before the first step and settles after the last, and turns are a
  // paper puppet turning round (squashes thin over a fifth of a second) instead of a flip.
  let FACE = null; // facing events worked out below (who turns to whom, line by line)
  function rawAt(p, t, auto = true) {
    let x = p.pos.x, facing = p.pos.facing, walk = null;
    const g = P.GAIT[p.who], stride = P.strideOf(p.who) * p.pos.scale;
    for (const w of WALKS[p.who]) {
      const from = w.kind === 'walkin' ? w.fromX * W : x, to = w.kind === 'walkin' ? p.pos.x : w.to * W, end = w.at + w.dur;
      if (t < w.at) {
        if (w.kind === 'walkin') x = from;
        if (t > w.at - 0.25) walk = { p: 0, w: 0.002, lean: -1.6 * g.lean * Math.sin(Math.PI * (t - (w.at - 0.25)) / 0.25) };
        break;
      }
      const k = Math.min(1, (t - w.at) / w.dur), e = w.kind === 'walkin' ? 1 - (1 - k) * (1 - k) : ease(0, 1, k);
      x = from + (to - from) * e;
      if (k < 1) {
        facing = Math.sign(to - from) || facing;
        walk = { p: Math.abs(x - from) / stride, w: Math.max(0.002, Math.min(1, (t - w.at) / 0.25, (end - t) / 0.3)) };
      } else {
        if (w.kind !== 'walkin') facing = w.face ?? facing;
        const kk = (t - end) / 0.5;
        if (kk < 1) walk = { p: Math.abs(to - from) / stride, w: 0.002, lean: -1.4 * g.lean * Math.sin(Math.PI * kk) * (1 - kk) };
        else walk = null;
      }
    }
    for (const m of stage.moves.filter((q) => q.who === p.who && q.kind === 'turn')) if (t >= lineAt(m.from).start - 0.2 && !(walk && walk.w > 0.01)) facing = m.facing < 0 ? -1 : 1;
    if (auto && FACE?.[p.who] && !(walk && walk.w > 0.01)) { const e = FACE[p.who].findLast((q) => t >= q.t); if (e) facing = e.facing; }
    return { x, facing, walk };
  }
  // FACING (Jeff, 24 Dec: "characters looking in opposite directions… looks weird unless it's intentional"): in a
  // conversation, whoever listens turns to whoever is talking, the talker turns to the one they're answering, and when
  // someone points at the place, everyone turns to it. Kept as it is: an explicit 'turn' (through its line, or to its 'to'),
  // anyone watching the place's creatures (stage.extras, e.g. the pelicans), the phone call, narration, and lines under 1s;
  // nobody turns twice within 1.6s, and someone with people on both sides only turns for a line of 2s or more.
  if (stage.autoFace !== false && people.length > 1) {
    FACE = Object.fromEntries(people.map((p) => [p.who, []]));
    const extrasX = (stage.extras || []).length ? stage.extras.reduce((a, e) => a + e.x, 0) / stage.extras.length * W : null;
    const watcher = (p) => extrasX != null && Math.sign(extrasX - p.pos.x) === p.pos.facing;
    const cur = Object.fromEntries(people.map((p) => [p.who, p.pos.facing])), last = Object.fromEntries(people.map((p) => [p.who, -9]));
    const lock = Object.fromEntries(people.map((p) => [p.who, -1]));
    const xAt = (q, t) => rawAt(q, t, false).x;
    const push = (p, t, f, force = false) => { if (!f || (f === cur[p.who] && !force)) return; if (!force && t - last[p.who] < 1.6) return; FACE[p.who].push({ t, facing: f }); cur[p.who] = f; last[p.who] = t; };
    times.forEach((l, i) => {
      for (const p of people) { const turn = stage.moves.find((m) => m.who === p.who && m.kind === 'turn' && m.from === i); if (turn) { lock[p.who] = turn.to ?? i; push(p, l.start - 0.2, turn.facing < 0 ? -1 : 1, true); } }
      const len = l.end - l.start; if (len < 1) return;
      if (callSpan && l.start >= callSpan[0] && l.start <= callSpan[1]) return;
      const free = (p) => i > lock[p.who];
      const toward = (p, x, t) => { const d = x - xAt(p, t); return Math.abs(d) > 40 ? Math.sign(d) : 0; };
      if (target && stage.moves.some((m) => m.kind === 'point' && i >= m.from && i <= (m.to ?? m.from))) { for (const p of people) if (free(p)) push(p, l.start - 0.1, toward(p, target.x, l.start)); return; }
      const sp = people.find((p) => p.who === l.who); if (!sp) return; // narration: everyone stays as they are
      const sx = xAt(sp, l.start);
      if (free(sp) && !watcher(sp)) {
        let prev = null; for (let j = i - 1; j >= 0 && !prev; j--) if (times[j].who !== l.who) prev = people.find((p) => p.who === times[j].who) || (times[j].who === 'narrator' ? null : undefined);
        const others = people.filter((q) => q !== sp), sides = new Set(others.map((q) => Math.sign(xAt(q, l.start) - sx)));
        if (prev) push(sp, l.start - 0.3, toward(sp, xAt(prev, l.start), l.start));
        else if (sides.size === 1) push(sp, l.start - 0.3, [...sides][0]);
      }
      for (const p of people) {
        if (p === sp || !free(p) || watcher(p)) continue;
        const px = xAt(p, l.start), between = people.some((q) => q !== p && xAt(q, l.start) < px) && people.some((q) => q !== p && xAt(q, l.start) > px);
        if (between && len < 2) continue;
        push(p, l.start + 0.15, toward(p, sx, l.start));
      }
    });
  }
  function posAt(p, t) {
    const r = rawAt(p, t);
    // turning round: average which way they face over ±0.12 s; the sign is the way they face, the size is how thin they look
    let sum = 0; for (let i = -4; i <= 4; i++) sum += rawAt(p, t + i * 0.03).facing;
    const avg = sum / 9, facing = Math.sign(avg) || r.facing, sx = Math.max(0.12, Math.abs(avg));
    return { ...p.pos, x: r.x, y: p.pos.y, facing, step: 0, walk: r.walk, sx: sx < 0.999 ? sx : 1 };
  }
  // far-off things are pointed at almost level: aim sideways towards them, raised 8–30 degrees, never straight up
  function aimAt(p, pos, wx, wy) {
    const sh = BUILD[p.who][1](pos);
    const dir = Math.sign(wx - sh.x) || pos.facing, elev = Math.max(8, Math.min(30, Math.atan2(sh.y - wy, Math.abs(wx - sh.x)) * 180 / Math.PI));
    let a = dir > 0 ? -elev : 180 + elev; if (pos.facing < 0) a = 180 - a; return ((a + 540) % 360) - 180;
  }
  // resvg panics on a group that lies wholly outside a zoomed view, so anything off camera is not drawn at all
  const seen = (c, l, t, r, b) => { const vw = W / c.z, vh = H / c.z; return r > c.cx - vw / 2 && l < c.cx + vw / 2 && b > c.cy - vh / 2 && t < c.cy + vh / 2; };
  const inside = (c, l, t, r, b) => { const vw = W / c.z, vh = H / c.z; return l >= c.cx - vw / 2 && r <= c.cx + vw / 2 && t >= c.cy - vh / 2 && b <= c.cy + vh / 2; };
  // Gran's van: parked, or driving off along the road (wheels turn with the distance travelled)
  function vanAt(t, c) {
    if (!stage.van) return '';
    const d = stage.moves.find((m) => m.kind === 'drive');
    const k = d ? Math.max(0, Math.min(1, (t - d.at) / (d.dur || 4))) : 0, e = k * k;   // pulls away slowly, then goes
    const travel = e * W * 1.1 * stage.van.facing;
    const x = stage.van.x * W + travel;
    if (!seen(c, x - 560 * VAN_SCALE, GROUND - 640 * VAN_SCALE, x + 560 * VAN_SCALE, GROUND)) return '';
    // partly in view: drop the drop-shadow filters, as resvg panics on a filtered part (a wheel) wholly outside the view
    const whole = inside(c, x - 560 * VAN_SCALE, GROUND - 640 * VAN_SCALE, x + 560 * VAN_SCALE, GROUND);
    // (and its window glints: a stroke-only line wholly outside the view also panics resvg)
    return (s => (whole ? s : s.replace(/ filter="url\(#(lift|paper)\)"/g, '').replace(/<path d="M[^"]*" stroke="#fff" stroke-width="7" opacity="0.7" stroke-linecap="round"\/>/g, '')))(P.van({ x, y: GROUND - 6, scale: VAN_SCALE * SIZE, facing: stage.van.facing, roll: (Math.abs(travel) / (78 * VAN_SCALE)) * (180 / Math.PI), t: k > 0 && k < 1 ? t : 0 }));
  }
  // mouth shapes from the spoken word: the word's sounds spread across its time, the shape of the sound
  // a frame ahead (animators lead the sound). Words without text (older timings) keep the plain open mouth.
  const SOUNDS = [['th', 'E'], ['sh', 'E'], ['ch', 'E'], ['ee', 'E'], ['oo', 'O'], ['ou', 'O'], ['ow', 'O'], ['ph', 'F']];
  const soundsOf = (w) => { const out = []; for (let i = 0; i < w.length;) { const two = SOUNDS.find(([d]) => w.startsWith(d, i)); if (two) { out.push(two[1]); i += 2; continue; }
    const c = w[i++]; out.push('mbp'.includes(c) ? 'M' : 'fv'.includes(c) ? 'F' : 'ouw'.includes(c) ? 'O' : 'eiyszcjtdnkgxlr'.includes(c) ? 'E' : c === 'a' ? 'A' : c === 'h' ? '' : 'A'); }
    return out.filter((x, i, a) => x !== '' && x !== a[i - 1]); };
  const visAt = (speaking, t) => {
    const lead = t + 1 / FPS, w = speaking?.words?.find(([a, b]) => lead >= a && lead <= b);
    if (!w || !w[2]) return '';
    const s = soundsOf(String(w[2]).toLowerCase().replace(/[^a-z]/g, ''));
    return s.length ? s[Math.min(s.length - 1, Math.floor(((lead - w[0]) / Math.max(0.01, w[1] - w[0])) * s.length))] : '';
  };
  const blinkAt = (who) => { const seed = { gran: 0.7, ruby: 1.9, sam: 3.1, mum: 2.4, dad: 0.2 }[who] ?? 1; return (t) => ((t + seed) % 3.7) < 0.13; };

  // SHADOWS (Jeff, 26 Dec 2026: ground the cast): a soft contact shadow under each pair of feet and under the van, on
  // the ground where they stand (a hop lifts the puppet, not its shadow). Nothing off camera is drawn (resvg).
  function shadows(t, c, where) {
    let out = '';
    if (stage.van) {
      const d = stage.moves.find((m) => m.kind === 'drive'), k = d ? Math.max(0, Math.min(1, (t - d.at) / (d.dur || 4))) : 0;
      const x = stage.van.x * W + k * k * W * 1.1 * stage.van.facing, rx = 470 * VAN_SCALE * SIZE;
      if (seen(c, x - rx, GROUND - 40, x + rx, GROUND + 30)) out += `<ellipse cx="${x.toFixed(1)}" cy="${(GROUND - 4).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(34 * VAN_SCALE * SIZE).toFixed(1)}" fill="#2a1d10" opacity="0.2"/>`;
    }
    for (const p of people) {
      const q = where[p.who]; if (!q) continue;
      const rx = 150 * q.scale, ry = 26 * q.scale;
      if (!seen(c, q.x - rx, q.y - ry, q.x + rx, q.y + ry)) continue;
      out += `<ellipse cx="${q.x.toFixed(1)}" cy="${(q.y - 2).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="#2a1d10" opacity="0.26"/>
        <ellipse cx="${q.x.toFixed(1)}" cy="${(q.y - 2).toFixed(1)}" rx="${(rx * 0.55).toFixed(1)}" ry="${(ry * 0.6).toFixed(1)}" fill="#2a1d10" opacity="0.22"/>`; // stronger on sand (Muse's review, 26 Dec 2026)
    }
    return out;
  }

  // ---- one moment of the scene. The move bank (by line): point, open, nod, write, wave, cheer, jump, shrug, think,
  // wow, laugh, crouch, lookup, lookdown, binoculars (Sam), shiver; and walkin, walkto, walkout, turn, drive ----
  function frame(t, f, c = WIDE_CAM) {
    const speaking = times.find((l) => t >= l.start - 0.05 && t <= l.end + 0.05);
    const onCall = callOn(t);
    const pointing = stage.moves.filter((m) => m.kind === 'point').reduce((a, m) => Math.max(a, on(m, t)), 0);
    const where = Object.fromEntries(people.map((p) => [p.who, posAt(p, t)]));
    return ambient(t, c) + shadows(t, c, where) + vanAt(t, c) + people.map((p) => {
      const mine = stage.moves.filter((m) => m.who === p.who && (m.from != null || (m.at != null && !['walkin', 'drive'].includes(m.kind))));
      const w = (kind) => mine.filter((m) => m.kind === kind).reduce((a, m) => Math.max(a, on(m, t)), 0);
      let pos = where[p.who];
      const talking = speaking?.who === p.who;
      // mouths open only inside the speaker's own words (word times from speech-to-text), a frame ahead of the sound as animators do
      // a short gap between heard words is usually a word speech-to-text split or missed ("Moo... loolaba"): keep talking through it
      const inWord = !talking || !speaking.words?.length || speaking.words.some(([a, b]) => t >= a - 0.05 && t <= b + 0.02)
        || speaking.words.some(([, b], i) => speaking.words[i + 1] && t > b && t < speaking.words[i + 1][0] && speaking.words[i + 1][0] - b < 0.8);
      let mouth = talking && inWord ? env[f + 1] ?? env[f] ?? 0 : 0;
      const vis = talking && inWord ? visAt(speaking, t) : '';
      const W_ = { point: w('point'), open: w('open'), wave: w('wave'), cheer: w('cheer'), jump: w('jump'), shrug: w('shrug'), think: Math.max(w('think'), reactOn(p.who, ['think'], t)), wow: Math.max(w('wow'), reactOn(p.who, ['wow'], t)), laugh: Math.max(w('laugh'), reactOn(p.who, ['laugh'], t)),
        crouch: w('crouch'), lookup: w('lookup'), lookdown: w('lookdown'), binoculars: p.who === 'sam' ? w('binoculars') : 0, shiver: w('shiver'), nod: w('nod'), write: w('write'),
        // the acting pass (Jeff, 26 Dec 2026): faces from the move bank
        smirk: w('smirk'), proud: w('proud'), grin: Math.max(w('grin'), reactOn(p.who, ['grin'], t)), giggle: w('giggle'), unsure: w('unsure'), eyeroll: w('eyeroll'), sideeye: w('sideeye'), sad: w('sad') };
      // arms: one pose wins, strongest first
      const talk = talking ? Math.min(1, (t - speaking.start) / 0.4) : 0;
      // talking: a small, slow lift of the arm, not a flap (Jeff, 18 Dec: Gran's arms were distracting)
      let arm = 80 + Math.sin(t * 2.1 + p.pos.x) * 2 - talk * (8 + Math.sin(t * 1.4 + p.pos.x) * 3) - mouth * 2, open = false;
      const poses = [
        ['point', () => (target ? aimAt(p, pos, target.x, target.y) : -12)],
        ['binoculars', () => -112],
        ['wave', () => -62 + Math.sin(t * 13) * 16],
        ['cheer', () => -72 + Math.sin(t * 6) * 4],
        ['shrug', () => 38],
        ['shiver', () => 100 + Math.sin(t * 40) * 2],
        ['open', () => (target ? aimAt(p, pos, target.x, target.y) + 25 : 10)],
      ];
      let posed = false;
      for (const [k, fn] of poses) { const v = W_[k]; if (v > 0.02) { arm = arm * (1 - v) + fn() * v; if (k !== 'point') open = true; posed = true; break; } }
      const phone = p.who === 'gran' && onCall > 0.02 && !posed ? onCall : 0; // Gran holds the phone up for the call
      if (phone) arm = arm * (1 - phone) + (-28 + Math.sin(t * 1.1) * 3) * phone;
      // body: jumps, crouches, shivers
      const hop = Math.max(W_.jump, W_.cheer * 0.6, W_.wow * 0.25);
      if (hop > 0.02) pos = { ...pos, y: pos.y - Math.abs(Math.sin(t * 7)) * 70 * pos.scale * hop };
      if (W_.shiver > 0.02) pos = { ...pos, x: pos.x + Math.sin(t * 47) * 4 * W_.shiver };
      // face and eyes
      let face = W_.wow > 0.4 ? 'wow' : W_.think > 0.4 ? 'think' : (['giggle', 'grin', 'smirk', 'proud', 'unsure', 'sad', 'eyeroll', 'sideeye'].find((k) => W_[k] > 0.4) || '');
      let blink = blinkAt(p.who)(t) ? 1 : 0;
      // a laughing mouth only moves with a laugh you can hear from this character (Jeff, 26 Dec 2026: Gran's laugh played
      // while Sam's mouth worked to it); a silent laugh is the happy face with the mouth still
      const ownLaugh = reactOn(p.who, ['laugh'], t);
      if (W_.laugh > 0.4) { blink = 1; if (ownLaugh > 0.3) mouth = Math.max(mouth, 0.55 + Math.abs(Math.sin(t * 11)) * 0.35); }
      // EYES OPEN WHILE TALKING (Jeff, 26 Dec 2026: "I don't mind characters blinking, just don't ever want their eyes
      // to seem closed as they are talking"): a speaker still blinks, but only a quick one (two frames, never read as
      // closed eyes); no laughing squints, happy closed arcs or heavy lids during their line; the face keeps its
      // feeling through the brows and mouth instead
      if (talking) {
        const seed = { gran: 0.7, ruby: 1.9, sam: 3.1, mum: 2.4, dad: 0.2 }[p.who] ?? 1;
        blink = ((t + seed) % 3.7) < 0.08 ? 1 : 0;
        face = { grin: 'proud', giggle: 'proud', eyeroll: '', sideeye: '', sad: 'unsure', smirk: 'proud' }[face] ?? face;
      }
      if (W_.giggle > 0.4) pos = { ...pos, y: pos.y - Math.abs(Math.sin(t * 12)) * 8 * pos.scale * W_.giggle }; // a giggle shakes the shoulders
      const lookY = W_.lookdown + W_.crouch * 0.8 - W_.lookup - W_.think * 0.7 + (p.who === 'ruby' ? W_.write * 0.8 : 0) - W_.eyeroll * 1.8 + W_.sad * 0.6;
      let look = 0;
      if (pointing > 0.3 && target) look = Math.sign((target.x - pos.x) * pos.facing) * pointing;
      else if (speaking && !talking && where[speaking.who]) look = Math.sign((where[speaking.who].x - pos.x) * pos.facing) * 0.7;
      if (W_.eyeroll > 0.4) look = Math.sin(Math.min(1, (t % 1.2) / 0.9) * Math.PI) * 1.4; // the eyes sweep up and over
      if (W_.sideeye > 0.4 && speaking && !talking && where[speaking.who]) look = Math.sign((where[speaking.who].x - pos.x) * pos.facing) * 1.6;
      const nod = W_.nod * Math.sin(t * 9) * 5 + (talking ? mouth * 5 + Math.sin(t * 4.7) * 2 : 0) + W_.laugh * Math.sin(t * 14) * 3
        - W_.lookup * 8 + W_.lookdown * 8 + W_.shrug * 5 - W_.think * 5 - W_.proud * 7 + W_.unsure * 5 + W_.sad * 8 + W_.smirk * 3;
      // small life: breathing, a slow weight shift, and listeners nodding now and then while someone else talks
      const seed = { gran: 0.3, ruby: 1.7, sam: 2.9 }[p.who];
      if (!pos.walk) pos = { ...pos, y: pos.y - (Math.sin(t * 1.7 + seed) * 0.5 + 0.5) * 5 * pos.scale, x: pos.x + Math.sin(t * 0.37 + seed * 2) * 3 };
      let listenNod = 0;
      if (speaking && !talking && speaking.end - speaking.start > 2.5) {
        const li = times.indexOf(speaking), mid = (speaking.start + speaking.end) / 2;
        if ((li * 7 + Math.round(seed * 10)) % 3 === 0) listenNod = Math.max(0, 1 - Math.abs(t - mid) / 0.8) * Math.sin(t * 8) * 4;
      }
      if (!seen(c, pos.x - 260 * pos.scale, pos.y - 1060 * pos.scale, pos.x + 260 * pos.scale, pos.y + 10)) return '';
      const wholeP = inside(c, pos.x - 260 * pos.scale, pos.y - 1060 * pos.scale, pos.x + 260 * pos.scale, pos.y + 10);
      return (s => (wholeP ? s : s.replace(/ filter="url\(#(lift|paper)\)"/g, '')))(BUILD[p.who][0]({ ...pos, t, vis: W_.laugh > 0.4 ? '' : vis, mouth, blink, arm, point: W_.point > 0.4 && !open ? 1 : 0, look, nod: nod + listenNod, write: W_.write, crouch: W_.crouch, face, lookY, binocs: W_.binoculars, phone: phone > 0.5 ? 1 : 0, wind: WINDY * (pos.facing < 0 ? -1 : 1) }));
    }).join('');
  }

  // ---- camera: wide to open, head-and-shoulders on whoever is talking, wide again when someone points at the place ----
  const pointMoves = stage.moves.filter((m) => m.kind === 'point');
  const clampCam = (c) => { const vw = W / c.z, vh = H / c.z; return { z: c.z, cx: Math.min(W - vw / 2, Math.max(vw / 2, c.cx)), cy: Math.min(H - vh / 2, Math.max(vh / 2, c.cy)) }; };
  const WIDE = { z: 1, cx: W / 2, cy: H / 2 };
  function closeOn(who, at = 0) {
    const p = people.find((q) => q.who === who); const s = p.pos.scale;
    const X = (q) => posAt(q, at).x, F = (q) => posAt(q, at).facing; // where everyone is when the shot starts
    // a crouch lowers the head (puppets fold to 58% height), and Ruby writing needs her notebook in shot (Jeff, 26 Dec
    // 2026: a close-up framed at standing height showed only the sea; the notebook was cut off at the bottom)
    // the posture held through the shot (Jeff, 26 Dec 2026: a close-up framed for a crouch that was already ending cut to
    // empty beach), so the lowest the crouch stays over the shot's first moments, not the deepest
    const cw = Math.min(...[0.2, 0.6, 1.0, 1.4].map((d) => stage.moves.filter((m) => m.who === who && m.kind === 'crouch').reduce((a, m) => Math.max(a, on(m, at + d)), 0)));
    const rubyNear = who === 'ruby' || people.some((q) => q.who === 'ruby' && Math.abs(posAt(q, at).x - posAt(p, at).x) < W * 0.22);
    const lineEnd = (times.find((l) => at >= l.start - 0.3 && at <= l.end) || { end: at + 2 }).end + 0.5;
    const ww = rubyNear ? Math.max(0, ...Array.from({ length: Math.ceil((lineEnd - at) / 0.4) + 1 }, (_, k) => stage.moves.filter((m) => m.who === 'ruby' && m.kind === 'write').reduce((a, m) => Math.max(a, on(m, at + k * 0.4)), 0))) : 0;
    const top = GROUND - 1010 * s + 1000 * s * P.crouchDrop(who) * cw, boxH = 620 * s * (1 + 0.45 * ww);
    let z = Math.min(3.1, Math.max(1.6, (H * 0.86) / boxH));
    // nobody half in frame: push a neighbour fully out or fully in, whichever moves the camera less; if neither fits, widen a little and try again
    for (let tries = 0; tries < 6; tries++) {
      const vw = W / z, vh = H / z;
      let cx = X(p) + F(p) * vw * 0.07, ok = true;
      for (const q of people) {
        if (q === p) continue;
        const half = 160 * q.pos.scale, l = cx - vw / 2, r = cx + vw / 2, ql = X(q) - half, qr = X(q) + half;
        const mm = vw * 0.035; if (qr <= l + mm || ql >= r - mm || (ql >= l + mm && qr <= r - mm)) continue; // fully out or fully in, even after the push-in
        const m = vw * 0.035 + 12;                                       // room for the slow push-in
        const out = ql < l ? qr - l + m : -(r - ql + m);              // shift that pushes them out
        const inn = ql < l ? -(l - ql + m) : qr - r + m;              // shift that brings them in
        // a close-up is about one person (Jeff, 26 Dec 2026: Ruby's hello showed mostly Gran): push the neighbour out when
        // the speaker still sits well inside the frame, else bring them fully in; a writing Ruby is kept in
        const fits = (d) => Math.abs((X(p) - (cx + d)) / vw) < 0.34;
        const keepIn = q.who === 'ruby' && ww > 0.2;
        const pick = !keepIn && fits(out) ? out : fits(inn) ? inn : fits(out) ? out : null;
        if (pick != null) cx += pick; else { ok = false; break; }
      }
      if (ok) return clampCam({ z, cx, cy: top - vh * 0.06 + vh / 2 });
      z = Math.max(1.3, z * 0.85);
    }
    return clampCam({ z, cx: X(p), cy: top - (H / z) * 0.06 + H / z / 2 });
  }
  function pointShot(whos, at = 0) {
    const xs = [], ys = [];
    for (const w of whos) { const p = people.find((q) => q.who === w); if (!p) continue; const px = posAt(p, at).x; xs.push(px - 120, px + 120); ys.push(GROUND - 1010 * p.pos.scale, GROUND); }
    if (target) { xs.push(target.x - 80, target.x + 80); ys.push(target.y - 80); }
    if (!xs.length) return WIDE;
    // nobody half in frame (Jeff, 18 Dec: Sam cut in half): anyone the frame clips is brought fully in
    let cam;
    for (let tries = 0; tries < 4; tries++) {
      const bw = (Math.max(...xs) - Math.min(...xs)) * 1.2, bh = (Math.max(...ys) - Math.min(...ys)) * 1.15;
      const z = Math.max(1, Math.min(1.7, W / bw, H / bh));
      cam = clampCam({ z, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 });
      const vw = W / cam.z, l = cam.cx - vw / 2, r = cam.cx + vw / 2;
      const clipped = people.filter((q) => { const qx = posAt(q, at).x, half = 160 * q.pos.scale; return (qx - half < l && qx + half > l) || (qx - half < r && qx + half > r); });
      if (!clipped.length) break;
      for (const q of clipped) { const qx = posAt(q, at).x; xs.push(qx - 170 * q.pos.scale, qx + 170 * q.pos.scale); ys.push(GROUND - 1010 * q.pos.scale, GROUND); }
    }
    return cam;
  }
  // THE GROUP WIDE (Jeff, 26 Dec 2026: "the wide shots are still quite empty"): the whole place opens the scene, then
  // once everyone has arrived the camera settles on a wider shot framed around the cast (headroom above Gran's hat,
  // their feet and a little ground below), so they fill the frame and what they're doing reads. The very wide view
  // stays for establishing the place, for pointing at things and for "this is the place".
  function groupShot(at) {
    const here = people.map((q) => ({ q, x: posAt(q, at).x }));
    if (!here.length) return WIDE;
    // tighter (Muse's review, 26 Dec 2026: "cast tiny with large empty sand and sky; kids' TV needs faces readable")
    const xs = here.flatMap(({ q, x }) => [x - 250 * q.pos.scale, x + 250 * q.pos.scale]);
    const top = Math.min(...here.map(({ q }) => GROUND - 1120 * q.pos.scale)), bottom = GROUND + 70;
    const z = Math.max(1, Math.min(1.95, W / (Math.max(...xs) - Math.min(...xs)), H / (bottom - top)));
    return clampCam({ z, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: bottom - (H / z) / 2 });
  }
  const shots = [{ from: 0, cam: WIDE, kind: 'wide' }];
  // stage.openClose: start straight on the first speaker's close-up (the hook: Sam's question to camera), no wide first
  const openUntil = stage.openClose ? 0 : Math.max(2.6, times[0].start + 1.6);
  times.forEach((l, i) => {
    const pts = pointMoves.filter((m) => i >= m.from && i <= m.to).map((m) => m.who);
    const opens = stage.moves.filter((m) => m.kind === 'open' && i >= m.from && i <= m.to);
    const cur = shots.at(-1).kind;
    let shot;
    const onScreen = (w) => people.some((q) => q.who === w);
    const pr = stage.moves.find((m) => m.kind === 'prop' && PROPS.includes(m.what) && i >= m.from && i <= (m.to ?? m.from));
    if (pr) shot = { kind: `prop:${pr.what}`, cam: WIDE };                       // a close look at the real thing
    else if (CALLERS.includes(l.who)) shot = { kind: 'call', cam: WIDE };         // Mum and Dad: cut to the phone screen
    else if (pts.filter(onScreen).length) shot = { kind: `point:${pts.join()}`, cam: pointShot([...new Set(pts.filter(onScreen))], l.start) };
    else if (!onScreen(l.who) || Math.abs(posAt(people.find((q) => q.who === l.who), l.start).x - W / 2) > W * 0.55) shot = { kind: 'wide', cam: WIDE };              // narration: the whole picture
    else if (opens.length) shot = { kind: 'wide', cam: WIDE };                   // "this is the place": show the place
    // a short line from someone new (a punchline: "Still no.", "I just did.") gets its own close-up (Jeff, 26 Dec 2026)
    else if (l.end - l.start >= 1.4 || (l.end - l.start >= 0.45 && cur !== `close:${l.who}`)) shot = { kind: `close:${l.who}`, cam: null };
    else return; // a very short line stays on the current shot
    const from = Math.max(i === 0 ? openUntil : 0, l.start - 0.2);
    // a close-up is framed for where they are when the shot starts, not when the line starts (Jeff, 26 Dec 2026: Ruby's
    // line began while she was still walking in, the shot began after she'd arrived, and the frame was empty beach)
    if (!shot.cam) shot.cam = closeOn(l.who, Math.max(from, l.start));
    const last = shots.at(-1);
    if (last.kind === shot.kind) return;
    // no cuts closer than 1.2s (0.8s for a quick line); a cut that comes too soon starts a little later if that still catches the line
    const quick = l.end - l.start < 1.4 && shot.kind.startsWith('close:'), gap = quick ? 0.8 : 1.2;
    if (from - last.from < gap && shots.length > 1 && !(stage.openClose && shots.length === 1 && i === 0)) {
      const later = last.from + gap;
      if (later < l.end - (quick ? 0.25 : 0.35)) shots.push({ ...shot, from: later });
      else if (!quick) shots[shots.length - 1] = { ...shot, from: last.from };
      return;
    }
    if (stage.openClose && shots.length === 1 && i === 0) { shots[0] = { ...shot, from: 0 }; return; }
    shots.push({ ...shot, from });
  });
  // 'hello' moments: a wave with cam:true cuts to that character, looking out at the audience (Jeff, 17 Dec: scene 1 introductions)
  for (const m of stage.moves.filter((q) => q.kind === 'wave' && q.cam && q.at != null && people.some((p) => p.who === q.who))) {
    const a = Math.max(0, m.at - 0.25), b = Math.min(DUR, m.at + (m.dur || 1.8));
    const keep = shots.filter((q) => q.from < a), after = shots.filter((q) => q.from >= b), resume = shots.filter((q) => q.from < b).at(-1) || shots[0];
    shots.length = 0; shots.push(...keep, { kind: `close:${m.who}`, cam: closeOn(m.who, m.at), from: a }, ...after.length && after[0].from - b < 0.6 ? after : [{ ...resume, from: b }, ...after]);
  }
  shots.sort((x, y) => x.from - y.from);
  shots.forEach((s, i) => { s.to = shots[i + 1]?.from ?? DUR; });
  // a close look at a prop lasts 4s at most, then back to whoever is talking
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i]; if (!s.kind.startsWith('prop:') || s.to - s.from <= 4.5) continue;
    const at = s.from + 4, l = times.find((q) => at >= q.start - 0.1 && at <= q.end + 0.1) || times.find((q) => q.start >= at);
    const who = l && people.some((q) => q.who === l.who) ? l.who : null;
    shots.splice(i + 1, 0, { kind: who ? `close:${who}` : 'wide', cam: who ? closeOn(who, at) : WIDE, from: at, to: s.to }); s.to = at; i++;
  }
  // a wide or pointing shot held over 8s (Jeff, 26 Dec 2026): once the place has been seen (3.5s), cut in to whoever is
  // talking, then back to the wide if there's a long stretch after; lines being pointed through keep the place in view
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i]; if (!(s.kind === 'wide' || s.kind.startsWith('point:')) || s.to - s.from <= 8 || stage.wide) continue;
    const ins = []; let lastCut = s.from;
    times.forEach((l, li) => {
      if (l.start < s.from + 3.5 || l.start > s.to - 1.2 || l.end - l.start < 0.9) return;
      if (!people.some((q) => q.who === l.who) || pointMoves.some((m) => li >= m.from && li <= m.to)) return;
      const from = l.start - 0.2; if (from - lastCut < 2.2) return;
      ins.push({ kind: `close:${l.who}`, cam: closeOn(l.who, l.start), from, lineEnd: l.end }); lastCut = from;
    });
    if (!ins.length) continue;
    const back = ins.at(-1).lineEnd + 0.4, tail = s.to - back > 3 ? [{ kind: s.kind, cam: s.cam, from: back }] : [];
    shots.splice(i + 1, 0, ...ins.map(({ lineEnd, ...q }) => q), ...tail);
    i += ins.length + tail.length;
  }
  shots.forEach((s, i) => { s.to = shots[i + 1]?.from ?? DUR; });
  // a close shot held longer than 7s cuts to a mid shot of the speaker and whoever stands nearest, halfway through
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (!s.kind.startsWith('close:') || s.to - s.from <= 7) continue;
    const who = s.kind.slice(6), me = people.find((q) => q.who === who);
    const midAt = s.from + (s.to - s.from) / 2, mx = (q) => posAt(q, midAt).x;
    const near = people.filter((q) => q !== me).sort((a, b) => Math.abs(mx(a) - mx(me)) - Math.abs(mx(b) - mx(me)))[0];
    if (!near) continue; // nobody else in shot: hold the close
    const xs = [mx(me), mx(near)], top = GROUND - 1010 * Math.max(me.pos.scale, near.pos.scale);
    const writing = [me, near].some((q) => q.who === 'ruby' && stage.moves.some((m) => m.who === 'ruby' && m.kind === 'write' && Array.from({ length: 12 }, (_, k) => s.from + (s.to - s.from) * k / 11).some((t) => on(m, t) > 0.2)));
    const z = Math.max(1.2, Math.min(1.8, W / ((Math.max(...xs) - Math.min(...xs) + 520) * 1.1))) * (writing ? 0.86 : 1); // Ruby's notebook stays in shot
    const mid = { kind: `mid:${who}`, from: s.from + (s.to - s.from) / 2, to: s.to, cam: clampCam({ z, cx: (xs[0] + xs[1]) / 2, cy: top + (H / z) / 2 - 40 }) };
    s.to = mid.from; shots.splice(i + 1, 0, mid); i++;
  }
  // nobody talks off camera (Jeff, 26 Dec 2026): a line of 0.45 s or more said while the camera holds someone else's
  // close-up gets its own close-up (at least 0.8 s after the last cut), then back to that shot if there's time left
  times.forEach((l) => {
    if (l.end - l.start < 0.45 || !people.some((q) => q.who === l.who)) return;
    const mid = (l.start + l.end) / 2, i = shots.findLastIndex((q) => q.from <= mid), s = shots[i];
    if (!s || !s.kind.startsWith('close:') || s.kind.slice(6) === l.who) return;
    const a = Math.max(l.start - 0.15, s.from + 0.8), b = Math.min(s.to, l.end + 0.35);
    if (b - a < 0.5) return;
    const ins = { kind: `close:${l.who}`, cam: closeOn(l.who, l.start), from: a, to: b }, rest = s.to - b > 0.8 ? [{ ...s, from: b, to: s.to }] : [];
    if (!rest.length) ins.to = s.to;
    s.to = a; shots.splice(i + 1, 0, ins, ...rest);
  });
  // WE SEE WHO WE HEAR (Jeff, 26 Dec 2026: Gran laughed at the end of scene 3 while the camera held Sam): a listener's
  // laugh, giggle, gasp or ooh of 0.5 s or more, heard while the camera is on someone else's close-up, cuts to the one
  // making it (at least 0.8 s after the last cut), then back if there's time
  for (const m of reactMoves) {
    if (m.dur < 0.5 || !people.some((q) => q.who === m.who)) continue;
    const i = shots.findLastIndex((q) => q.from <= m.at + 0.1), s = shots[i];
    if (!s || !(s.kind.startsWith('close:') || s.kind.startsWith('mid:')) || s.kind.split(':')[1] === m.who) continue;
    const a = Math.max(m.at - 0.1, s.from + 0.8), b = Math.min(s.to, m.at + m.dur + 0.4);
    if (b - a < 0.5) continue;
    const ins = { kind: `close:${m.who}`, cam: closeOn(m.who, a), from: a, to: b }, rest = s.to - b > 0.8 ? [{ ...s, from: b, to: s.to }] : [];
    if (!rest.length) ins.to = s.to;
    s.to = a; shots.splice(i + 1, 0, ins, ...rest);
  }
  // wides that run on settle into the group wide once the cast have arrived (walk-ins done, or 4 s in), and any later
  // wide that isn't about the place (narration, a return to the wide) is the group wide too
  {
    const arrived = Math.max(4, ...stage.moves.filter((m) => m.kind === 'walkin').map((m) => (m.at ?? 0.2) + (m.dur || 2.4) + 0.6));
    const placeLines = (a, b) => times.some((l, li) => l.start < b && l.end > a && (stage.moves.some((m) => (m.kind === 'open' || m.kind === 'point') && m.from != null && li >= m.from && li <= (m.to ?? m.from))));
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i]; if (s.kind !== 'wide' || stage.wide || !people.length) continue;
      const from = i === 0 ? arrived : s.from;
      if (s.to - from < 1.5 || placeLines(from, s.to)) continue;
      if (i === 0) { const g = { kind: 'group', cam: groupShot(from + 0.5), from, to: s.to }; s.to = from; shots.splice(i + 1, 0, g); i++; }
      else { s.kind = 'group'; s.cam = groupShot(s.from + 0.3); }
    }
  }
  // NOBODY HALF IN FRAME, FOR THE WHOLE SHOT (Muse's review, 26 Dec 2026: Gran sliced at the edge of Ruby's close-ups,
  // Sam half out of a wide): every shot is checked across its length (its slow push-in, anyone shifting or walking); a
  // close or mid shot pushes a clipped neighbour fully out (the speaker staying well inside) or brings them fully in,
  // else widens a little; a group or pointing shot widens and re-centres. Someone walking in or out is meant to cross
  // the edge, so walks aren't checked. Hair, hat brims and arms reach past the body, so a figure counts 286 × scale each side (as castBoxes).
  {
    const walking = (q, t) => (WALKS[q.who] || []).some((w) => (w.kind === 'walkin' || w.kind === 'walkout') && t >= w.at - 0.3 && t <= w.at + w.dur + 0.3);
    const camFor = (s, t) => { const k = (t - s.from) / Math.max(1, s.to - s.from), push = stage.openClose && s === shots[0] ? 0.3 : s.to - s.from > 8 ? 0.1 : 0.035; return clampCam({ z: s.cam.z * (1 + push * k), cx: s.cam.cx, cy: s.cam.cy - (push > 0.1 ? 60 * k : 0) }); };
    const clipsIn = (s) => { // the worst clip in a shot: { q, t, l, r, ql, qr }
      for (let t = s.from + 0.05; t < s.to; t += 0.33) { const c = camFor(s, Math.min(t, s.to - 0.05)), vw = W / c.z, l = c.cx - vw / 2, r = c.cx + vw / 2;
        for (const q of people) { if (walking(q, t)) continue; const x = posAt(q, t).x, h = 286 * q.pos.scale, ql = x - h, qr = x + h; // the drawn figure's width (hair, hat brim, arms), as castBoxes
          const inside = Math.min(qr, r) - Math.max(ql, l), share = inside / (qr - ql);
          if (share > 0.03 && share < 0.97) return { q, t, l, r, ql, qr, vw }; } }
      return null; };
    for (const s of shots) {
      if (s.kind === 'wide' || s.kind === 'call' || s.kind.startsWith('prop:') || !s.cam) continue;
      const who = s.kind.startsWith('close:') || s.kind.startsWith('mid:') ? s.kind.split(':')[1] : null, me = who && people.find((q) => q.who === who);
      for (let tries = 0; tries < 16; tries++) {
        const c = clipsIn(s); if (!c) break;
        if (me && c.q !== me) {
          const m = c.vw * 0.03;
          const out = c.ql < c.l ? c.qr - c.l + m : -(c.r - c.ql + m), inn = c.ql < c.l ? -(c.l - c.ql + m) : c.qr - c.r + m;
          const ok = (d) => { for (let t = s.from; t < s.to; t += 0.5) { const x = posAt(me, t).x; if (Math.abs(x - (s.cam.cx + d)) / c.vw > 0.36) return false; } return true; };
          const keepIn = c.q.who === 'ruby' && stage.moves.some((mv) => mv.who === 'ruby' && mv.kind === 'write' && on(mv, c.t) > 0.2);
          // try each move; keep one only if it leaves nobody sliced (pushing Gran out can pull Sam half in)
          let done = false;
          for (const d of (keepIn ? [inn] : [out, inn])) {
            if (!ok(d)) continue;
            const was = s.cam, moved = clampCam({ ...s.cam, cx: s.cam.cx + d }); if (Math.abs(moved.cx - was.cx) < 1) continue;
            s.cam = moved; if (!clipsIn(s)) { done = true; break; } s.cam = was;
          }
          if (done) break;
          // can't move them out or in: widen (towards the two of them) until they are fully in
          const qx = posAt(c.q, c.t).x; s.cam = clampCam({ ...s.cam, z: Math.max(1, s.cam.z * 0.88), cx: s.cam.cx + (qx - s.cam.cx) * 0.15 });
          if (s.cam.z <= 1) break;
        } else { // a group or pointing shot (or the speaker themself clipped): widen and centre on everyone fully in
          const x = posAt(c.q, c.t).x; s.cam = clampCam({ z: Math.max(1, s.cam.z * 0.9), cx: (s.cam.cx * 3 + x) / 4, cy: s.cam.cy + (H / s.cam.z) * 0.03 });
          if (s.cam.z <= 1) break;
        }
      }
    }
  }
  if (stage.wide) { shots.length = 0; shots.push({ from: 0, to: DUR, cam: WIDE, kind: 'wide' }); } // a locked wide shot (walk tests, or a place that should just be seen)
  if (log) console.log('shots', shots.map((s) => `${s.from.toFixed(1)} ${s.kind}`).join(' | '));
  function camAt(t) {
    const s = shots.findLast((q) => t >= q.from) || shots[0];
    const k = (t - s.from) / Math.max(1, s.to - s.from);           // a slow push in across each shot
    const push = stage.openClose && s === shots[0] ? 0.3 : s.to - s.from > 8 ? 0.1 : 0.035; // the hook: a real push in; a long hold: a slow, noticeable drift in
    return clampCam({ z: s.cam.z * (1 + push * k), cx: s.cam.cx, cy: s.cam.cy - (push > 0.1 ? 60 * k : 0) });
  }

  // resvg panics on a perfectly flat or upright two-point line (a zero-size box) lying outside a zoomed view: nudge them
  const flat = (svg) => svg.replace(/d="M(-?[\d.]+) (-?[\d.]+) L(-?[\d.]+) (-?[\d.]+)"/g, (m, a, b, c2, d) => (a === c2 || b === d) ? `d="M${a} ${b} L${(+c2 + 0.05)} ${(+d + 0.05)}"` : m);
  const shotAt = (t) => shots.findLast((q) => t >= q.from) || shots[0];

  // ---- one finished picture: the place (moving a little less than the cast), the cast, the setting's foreground
  // (moving a little more), or a close-up of a prop. bg = { sharp, soft } image hrefs; returns the inside of an <svg> ----
  const FG = stage.fg === false ? '' : (stage.env || ep.env || (mark?.horizonY != null ? 'beach' : ''));
  const layerView = (c, k) => { const z = 1 + (c.z - 1) * k, vw = W / z, vh = H / z;
    return { z, vw, vh, cx: Math.min(W - vw / 2, Math.max(vw / 2, W / 2 + (c.cx - W / 2) * k)), cy: Math.min(H - vh / 2, Math.max(vh / 2, H / 2 + (c.cy - H / 2) * k)) }; };
  const layerCam = (c, k) => { const v = layerView(c, k); return `translate(${W / 2} ${H / 2}) scale(${v.z.toFixed(4)}) translate(${(-v.cx).toFixed(1)} ${(-v.cy).toFixed(1)})`; };
  // WORDS ON SCREEN (Jeff, 24 Dec: show "mulu" and "mullu" as Gran says them): a move {kind:'word', text, sub, from,
  // match (the spoken word to land on) | at, dur, icon: fish|snake} puts a paper card at the top of the picture, on
  // whichever side is clear of the cast, from the moment the word is said
  const WORDS = stage.moves.filter((m) => m.kind === 'word' && m.text).map((m) => {
    const l = times[m.from ?? 0]; let at = m.at;
    if (at == null && m.match && l?.words) { const w = l.words.find((x) => String(x[2] || '').toLowerCase().replace(/[^a-z]/g, '') === m.match.toLowerCase().replace(/[^a-z]/g, '')); if (w) at = w[0]; }
    if (at == null) at = l ? l.start : 0;
    return { ...m, at, until: at + (m.dur || Math.max(3.4, (l ? l.end - at : 0) + 1)) };
  });
  const sideOf = new Map();
  const ICONS = {
    fish: () => `<g transform="scale(0.2)">${drawProp('fish', 0)}</g>`,
    snake: () => `<g transform="scale(0.9)"><path d="M-70 30 Q-40 -20 -5 10 Q30 40 55 0 Q70 -22 86 -14" fill="none" stroke="#1f1b1a" stroke-width="22" stroke-linecap="round"/>
      <path d="M-66 40 Q-40 -6 -5 22 Q30 52 58 12" fill="none" stroke="#c9423a" stroke-width="8" stroke-linecap="round"/>
      <ellipse cx="92" cy="-16" rx="20" ry="14" fill="#1f1b1a"/><circle cx="98" cy="-20" r="3.5" fill="#fff"/><path d="M112 -14 l12 -3 M112 -14 l12 4" stroke="#c9423a" stroke-width="3" stroke-linecap="round"/></g>`,
  };
  function wordCards(t) {
    return WORDS.map((m, i) => {
      if (t < m.at - 0.05 || t > m.until + 0.4) return '';
      if (!sideOf.has(i)) {
        const cw = 640, samples = []; for (let u = m.at + 0.3; u <= m.until; u += 0.5) samples.push(castBoxes(u)); // clear of the cast for as long as it's up, through cuts
        const over = (x0) => samples.flat().reduce((a, b) => a + Math.max(0, Math.min(x0 + cw, b.x1) - Math.max(x0, b.x0)) * Math.max(0, Math.min(330, b.y1) - Math.max(40, b.y0)), 0);
        sideOf.set(i, over(60) <= over(W - 60 - cw) ? 1 : -1);
      }
      const side = sideOf.get(i), cx = side > 0 ? 60 + 320 : W - 60 - 320, k = Math.min(1, (t - m.at) / 0.35), pop = k < 1 ? 1 - (1 - k) * (1 - k) * 1.15 + Math.sin(k * Math.PI) * 0.12 : 1;
      const out = Math.max(0, Math.min(1, (m.until + 0.4 - t) / 0.4)), rot = side > 0 ? -2.5 : 2.5;
      return `<g transform="translate(${cx} 200) rotate(${rot}) scale(${Math.max(0.01, pop).toFixed(3)})" opacity="${out.toFixed(2)}">
        <rect x="-312" y="-118" width="624" height="236" rx="18" fill="#2a1d10" opacity="0.16" transform="translate(8 10)"/>
        <rect x="-312" y="-118" width="624" height="236" rx="18" fill="#fffdf6" stroke="#e2d7bf" stroke-width="4"/>
        <text x="0" y="-2" text-anchor="middle" font-family="Fraunces" font-size="104" fill="#306ca4">${m.text}</text>
        <text x="0" y="74" text-anchor="middle" font-family="Patrick Hand" font-size="46" fill="#1a2e3a">${m.sub || ''}</text>
        ${m.icon && ICONS[m.icon] ? `<g transform="translate(${side > 0 ? 250 : -250} -112) rotate(${side > 0 ? 8 : -8})"><circle r="70" fill="#fffdf6" stroke="#e2d7bf" stroke-width="4"/>${ICONS[m.icon]()}</g>` : ''}</g>`;
    }).join('');
  }
  // SECRET LETTERS (the season's hidden verse, Jeff 26 Dec 2026: claude/secret-verse.md): a move {kind:'secret', text,
  // x, y (0..1 of the place), size?, rot?, flat? (0..1, how much it lies down), at?, until?} lays gold paper letters in
  // the place itself, moving with the painting, so they're found by looking, not signalled. Same look every week.
  const SECRETS = stage.moves.filter((m) => m.kind === 'secret' && m.text);
  function secretLetters(t, c) {
    return SECRETS.map((m) => {
      if ((m.at != null && t < m.at) || (m.until != null && t > m.until)) return '';
      const x = m.x * W, y = m.y * H, size = m.size || 64, gap = size * 0.78, flatK = 1 - 0.45 * (m.flat ?? 1);
      const span = gap * (m.text.length - 1);
      // whole word in frame or none of it (Jeff, 26 Dec: a lone "N" at the edge reads as a mistake)
      if (!inside(c, x - span / 2 - size * 0.6, y - size, x + span / 2 + size * 0.6, y + size * 0.4)) return '';
      return `<g transform="translate(${x} ${y}) rotate(${m.rot ?? -6}) scale(1 ${flatK.toFixed(2)})">${[...m.text].map((ch, i) => {
        const lx = -span / 2 + i * gap, tilt = ((i * 37) % 11) - 5;
        return `<g transform="translate(${lx.toFixed(1)} 0) rotate(${tilt})">
          <text x="4" y="6" text-anchor="middle" font-family="Fraunces" font-size="${size}" fill="#2a1d10" opacity="0.22">${ch}</text>
          <text x="0" y="0" text-anchor="middle" font-family="Fraunces" font-size="${size}" fill="#e8b93a" stroke="#a8761a" stroke-width="${(size / 26).toFixed(1)}" paint-order="stroke">${ch}</text>
          <text x="-1.5" y="-1.5" text-anchor="middle" font-family="Fraunces" font-size="${size}" fill="none" stroke="#fff3c4" stroke-width="${(size / 70).toFixed(1)}" opacity="0.7">${ch}</text></g>`;
      }).join('')}</g>`;
    }).join('');
  }
  // for placing the letters: is a word of n letters at (x, y) wholly in frame at time t, and where is it on screen
  function secretView(t, x, y, n = 2, size = 62) {
    const sh = shotAt(t); if (sh.kind.startsWith('prop:') || sh.kind === 'call') return null;
    const v = layerView(camAt(t), 0.9), gap = size * 0.78, span = gap * (n - 1), X = x * W, Y = y * H;
    const box = [X - span / 2 - size * 0.6, Y - size, X + span / 2 + size * 0.6, Y + size * 0.4];
    if (!inside(v, ...box)) return null;
    const sx = (q) => (q - v.cx) * v.z + W / 2, sy = (q) => (q - v.cy) * v.z + H / 2;
    return { x0: sx(box[0]), y0: sy(box[1]), x1: sx(box[2]), y1: sy(box[3]), shot: sh.kind };
  }
  function compose(t, f, c, bg, opts) { return composeScene(t, f, c, bg, opts) + wordCards(t); }
  function composeScene(t, f, c, bg, { blend = false } = {}) {
    const sh = shotAt(t);
    if (sh.kind === 'call') {
      const speaking = times.find((l) => t >= l.start - 0.05 && t <= l.end + 0.05);
      const k = Math.min(1, (t - sh.from) / 0.35), e = 1 - (1 - k) * (1 - k);
      const who = Object.fromEntries(CALLERS.map((w) => {
        const talking = speaking?.who === w, inWord = !talking || !speaking.words?.length || speaking.words.some(([a, b]) => t >= a - 0.05 && t <= b + 0.02);
        const mouth = talking && inWord ? env[f + 1] ?? env[f] ?? 0 : 0, vis = talking && inWord ? visAt(speaking, t) : '';
        const bye = talking && /\b(bye|love you)\b/i.test(scene.lines[times.indexOf(speaking)]?.text || '');
        const arm = bye ? -62 + Math.sin(t * 13) * 16 : 80 - (talking ? Math.min(1, (t - speaking.start) / 0.4) * (16 + Math.sin(t * 3.3) * 10) : 0);
        const other = CALLERS.find((o) => o !== w);
        const look = speaking && !talking && speaking.who === other ? 0.6 : 0;
        return [w, { mouth, vis, blink: blinkAt(w)(t) ? 1 : 0, arm, look, nod: talking ? mouth * 5 + Math.sin(t * 4.7) * 2 : 0 }];
      }));
      return `<image href="${bg.soft}" width="${W}" height="${H}"/><rect width="${W}" height="${H}" fill="#1a2e3a" opacity="0.25"/>
        <g transform="translate(${W / 2} ${H / 2}) scale(${0.9 + 0.1 * e}) translate(${-W / 2} ${-H / 2})" opacity="${e.toFixed(2)}">${P.callScreen({ W, H, t, who })}</g>`;
    }
    if (sh.kind.startsWith('prop:')) {
      const k = Math.min(1, (t - sh.from) / 0.5), e = 1 - (1 - k) * (1 - k);
      return `<image href="${bg.soft}" width="${W}" height="${H}"/><rect width="${W}" height="${H}" fill="#f5efe0" opacity="0.35"/>
        <ellipse cx="${W / 2}" cy="${H * 0.82}" rx="${240 * e}" ry="28" fill="#2a1d10" opacity="0.16"/>
        <g transform="translate(${W / 2} ${FEET[sh.kind.slice(5)] ? H * 0.82 - FEET[sh.kind.slice(5)] * (0.88 + 0.12 * e) * 1.15 : H * 0.47 + Math.sin(t * 1.4) * 10}) scale(${(0.88 + 0.12 * e) * 1.15})" filter="url(#lift)">${drawProp(sh.kind.slice(5), t)}</g>`;
    }
    const soft = Math.max(0, Math.min(1, (c.z - 1.15) / 0.9));
    const back = blend ? `<image href="${bg.soft}" width="${W}" height="${H}"/><image href="${bg.sharp}" width="${W}" height="${H}" opacity="${(1 - soft).toFixed(2)}"/>`
      : `<image href="${c.z >= 1.35 ? bg.soft : bg.sharp}" width="${W}" height="${H}"/>`;
    const fgOp = Math.max(0, Math.min(1, 1 - (c.z - 1.15) / 0.35)); // the foreground falls away on close shots
    let fg = '';
    if (FG && fgOp > 0.02) { const v = layerView(c, 1.22), vis = (l, tp, r, b) => r > v.cx - v.vw / 2 && l < v.cx + v.vw / 2 && b > v.cy - v.vh / 2 && tp < v.cy + v.vh / 2;
      const body = foreground(FG, t, W, H, vis); if (body) fg = `<g transform="${layerCam(c, 1.22)}" opacity="${fgOp.toFixed(2)}">${body}</g>`; }
    const lv = layerView(c, 0.9);
    return `<g transform="${layerCam(c, 0.9)}">${back}${secretLetters(t, lv)}</g><g transform="${layerCam(c, 1)}">${flat(frame(t, f, c))}</g>${fg}`;
  }
  // footfalls for the sound: two steps per stride while anyone walks
  const steps = [];
  for (const p of people) for (const w of WALKS[p.who]) {
    let last = null;
    for (let tt = w.at; tt <= w.at + w.dur; tt += 1 / 120) { const wk = rawAt(p, tt).walk; if (!wk || wk.w < 0.5) continue; const n = Math.floor(wk.p * 2); if (last != null && n !== last) steps.push({ t: +tt.toFixed(3), who: p.who }); last = n; }
  }
  // action sounds and stings (Jeff, 17 Dec): each move carries its own sound, so every episode gets them for free.
  // A move can also ask for one ({kind:'fx', sound, at|from}); prop close-ups sparkle; Sam's big question gets its note.
  const FX = { jump: 'hop', wave: 'whoosh', cheer: 'cheer', shrug: 'rustle', crouch: 'rustle', write: 'scratch', binoculars: 'click', wow: 'wow', laugh: 'giggle', think: 'hmm' };
  const STING = new Set(['wow', 'giggle', 'hmm', 'discover', 'curious', 'warm', 'hello']);
  const cues = [];
  for (const m of stage.moves) {
    if (m.kind === 'fx' && m.sound) { cues.push({ t: m.at ?? lineAt(m.from ?? 0).start + (m.delay || 0), sound: m.sound, dur: m.dur }); continue; }
    if (m.kind === 'drive') { const d0 = m.at ?? lineAt(m.from ?? 0).start; cues.push({ t: Math.max(0, d0 - 1.1), sound: 'door' }, { t: Math.max(0, d0 - 0.6), sound: 'engine', dur: 3.5 }); continue; }
    if (m.kind === 'wave' && m.cam) { cues.push({ t: m.at + 0.05, sound: 'hello' }); continue; }
    if (m.auto === 'business' || m.auto === 'beat') continue; // background business makes no sound (Jeff: too much noise)
    const snd = FX[m.kind]; if (!snd) continue;
    const [a, b] = span(m); cues.push({ t: a + 0.35, sound: snd, dur: b - a });
  }
  for (const sh of shots) if (sh.kind.startsWith('prop:')) cues.push({ t: sh.from + 0.05, sound: 'discover' });
  const q = (ep.script?.question || '').toLowerCase().replace(/[^a-z ]/g, '').trim();
  if (q) scene.lines.forEach((l, i) => { const tx = l.text.toLowerCase().replace(/[^a-z ]/g, '').trim(); if (l.who === 'sam' && tx && (tx.includes(q) || q.includes(tx)) && times[i]) cues.push({ t: times[i].end + 0.12, sound: 'curious' }); });
  // keep it tasteful: no two sounds within 0.6 s, no two stings within 6 s
  cues.sort((a, b) => a.t - b.t); const fx = []; let lastS = -99;
  for (const c of cues) { if (fx.length && c.t - fx.at(-1).t < 0.6) continue; if (reactMoves.some((r) => Math.abs(r.at - c.t) < 1.2)) continue; if (STING.has(c.sound)) { if (c.t - lastS < 6) continue; lastS = c.t; } fx.push(c); }
  const sounds = { reacts: reactMoves.filter((m) => people.some((q) => q.who === m.who)).map((m) => ({ t: m.at, who: m.who, sound: m.sound, max: Number.isFinite(m.max) ? +m.max.toFixed(2) : null })), env: stage.env || ep.env || (mark?.horizonY != null ? 'beach' : 'none'), steps: steps.sort((a, b) => a.t - b.t), fx, wind: WINDY,
    // SOUND FOLLOWS THE CAMERA (Jeff, 26 Dec 2026): the place's sound fuller on wide shots, tucked back on close-ups and
    // prop looks (as a real microphone would hear it), easing over 0.4 s at each cut. [from, gain] per shot.
    perspective: shots.map((q) => [q.from, q.kind === 'wide' || q.kind.startsWith('point:') ? 1.15 : q.kind === 'group' ? 1 : q.kind.startsWith('mid:') ? 0.9 : 0.68]) };

  // where each of the cast is on screen at time t (for placing overlays clear of them); none during a prop close-up
  function castBoxes(t) {
    if (shotAt(t).kind.startsWith('prop:')) return [];
    const c = camAt(t);
    return people.map((p) => { const q = posAt(p, t), h = q.scale * 1060, hw = h * 0.27;
      const sx = (v) => (v - c.cx) * c.z + W / 2, sy = (v) => (v - c.cy) * c.z + H / 2;
      return { who: p.who, x0: sx(q.x - hw), x1: sx(q.x + hw), y0: sy(q.y - h), y1: sy(q.y) }; });
  }
  // the in/out list for the page: every gesture and listener sound, when it happens, and whether it's in
  const lineOfT = (t) => times.findIndex((l) => t >= l.start - 0.3 && t <= l.end + 0.6);
  const choices = CANDS.map((m) => {
    const t = m.kind === 'react' ? (m.at ?? lineAt(m.from ?? 0).end) : m.at ?? (m.from != null && times[m.from] ? times[m.from].start : 0);
    const li = m.from != null ? m.from : lineOfT(t), live = m.kind === 'react' ? reactMoves.some((r) => r.cid === m.cid) : stage.moves.some((x) => x.cid === m.cid);
    const state = PICK[m.cid] === 'out' ? 'out' : PICK[m.cid] === 'in' ? 'in' : live ? 'in' : 'off';
    return { id: m.cid, who: m.who || '', kind: m.kind, sound: m.sound || '', t: +t.toFixed(1), auto: m.auto || '', line: li >= 0 && scene.lines[li] ? `${scene.lines[li].who}: ${scene.lines[li].text}`.slice(0, 90) : '', state, picked: PICK[m.cid] || '' };
  }).sort((a, b) => a.t - b.t);
  return { scene, stage, times, shots, camAt, shotAt, frame, compose, castBoxes, secretView, DUR, people, env, sounds, FACE, choices };
}
