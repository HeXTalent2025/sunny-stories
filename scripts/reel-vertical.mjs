// The weekly reel, made for the phone (Jeff, 21 Dec 2026: "something unique and far more professional" than the
// episode squeezed into a tall frame). 1080 × 1920, about 24 s, drawn by code from the same cut-paper cast and the
// upright versions of the places (images[id].tall, action backgrounds {aspect:'9:16'}):
//   hook     Sam fills the frame and asks the week's big question (the hook scene's own voices), Gran answers by her van
//   montage  three quick moments, each staged for a tall frame, cut on the theme's beat, with a big paper label
//   end      Gran's van drives in, the show's name stamps down, "A new place every Monday · YouTube @GransVan",
//            and the question comes back so the reel loops
// Captions are burned in (most people scroll with the sound off), kept clear of Instagram's buttons and caption.
// COVER=out.png draws the reel's cover instead: the question, the cast, the show, inside the grid's 3:4 crop.
// SITE=… ADMIN_KEY=… N=1 FFMPEG=… node scripts/reel-vertical.mjs out.mp4   (LOCAL=ep.json uses local files; STILLS=1,5)
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';
import { prop, FEET } from './scenery.mjs';
import { fxWav } from './sound.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://www.sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg', LOCAL, COVER } = process.env;
// variants for the launch posts: the end card's two lines (LINE1, LINE2) and the cover's headline and tag (COVER_Q, COVER_TAG)
const { LINE1 = 'A new place every Monday', LINE2 = 'youtube.com/@GransVan', COVER_Q, COVER_TAG } = process.env;
const N = Number(process.env.N || 1), out = process.argv[2] || `/tmp/reel-${N}.mp4`;
const W = 1080, H = 1920, FPS = 25;
const T = `/tmp/reel-${N}`; mkdirSync(T, { recursive: true });
const M = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf', 'plus-jakarta-sans-600.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, f)]).filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const pop = (a, t, d = 0.4) => { const k = clamp((t - a) / d); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.16 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
// the cast's true heights, as in the episode (scene-core HEIGHT): Gran 0.46, Ruby 0.37, Sam 0.30 of the frame
const REL = { gran: 1, ruby: 0.37 / 0.46, sam: 0.30 / 0.46 };
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#1a2e3a', paper: '#fffdf6', edge: '#ddd3bd', sand: '#eadfc8' };

const ep = LOCAL ? JSON.parse(readFileSync(LOCAL, 'utf8'))
  : await (await fetch(`${SITE}/api/episode?n=${N}`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const get = (u, f) => { if (!u) return null; if (existsSync(u)) return u; execFileSync('curl', ['-sfL', u, '-o', f]); return f; };

// ---- the week's reel, from the episode (episode 1 by default; ep.reel overrides any of it)
const hookId = ep.hook || ep.script.scenes[0].id;
const hookLines = ep.audio.scenes[hookId].timings;
const ask = hookLines[0], answer = hookLines[1];
const place = ep.brief?.place || 'Mooloolaba';
const R = {
  beats: [
    { scene: 's6', label: 'Pelicans!', sub: 'at the harbour', shot: 'pelican' },
    { scene: 's5', label: 'The Spit', sub: 'where the river meets the sea', shot: 'notebook' },
    { scene: 's8', label: 'Stamp 1 of 52', sub: place, shot: 'stamp' },
  ],
  end: 's1',
  again: 'So… was it a snake?',
  ...(ep.reel || {}),
};

// ---- timeline
const HOOK_END = answer.end + 0.45;              // Gran's last word, a breath, then the van door
const BEAT = 60 / 84 * 5;                        // five beats of the theme (~84 bpm) a moment: 3.57 s
const M0 = HOOK_END + 0.15;                      // the montage starts on the door
const E0 = M0 + BEAT * R.beats.length;           // the end card
const DUR = E0 + 7.2;
const WIPE = 0.36;                               // the paper wipe between parts

// ---- pictures: the upright place when there is one, else the wide one cropped to the middle
const bgFile = (id) => {
  const img = ep.images?.[id] || {};
  const f = get(img.tall?.bg || img.bg, `${T}/bg-${id}.jpg`);
  const o = `${T}/bgt-${id}.jpg`;
  if (f && !existsSync(o)) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', o]);
  return f ? `data:image/jpeg;base64,${readFileSync(o).toString('base64')}` : null;
};
const BG = Object.fromEntries([hookId, ...R.beats.map((b) => b.scene), R.end].map((id) => [id, bgFile(id)]));
const bg = (id, t, from, len, drift = 0.06) => {
  const k = clamp((t - from) / len), z = 1 + drift * k;           // a slow push in across each part
  return BG[id] ? `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><image href="${BG[id]}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>`
    : `<rect width="${W}" height="${H}" fill="#bfe3ee"/>`;
};

// ---- mouths from the word times, as in the episode (same sounds, a frame ahead)
const SOUNDS = [['th', 'E'], ['sh', 'E'], ['ch', 'E'], ['ee', 'E'], ['oo', 'O'], ['ou', 'O'], ['ow', 'O'], ['ph', 'F']];
const soundsOf = (w) => { const o = []; for (let i = 0; i < w.length;) { const two = SOUNDS.find(([d]) => w.startsWith(d, i)); if (two) { o.push(two[1]); i += 2; continue; }
  const c = w[i++]; o.push('mbp'.includes(c) ? 'M' : 'fv'.includes(c) ? 'F' : 'ouw'.includes(c) ? 'O' : 'eiyszcjtdnkgxlr'.includes(c) ? 'E' : c === 'a' ? 'A' : c === 'h' ? '' : 'A'); }
  return o.filter((x, i, a) => x !== '' && x !== a[i - 1]); };
const voiceFile = get(ep.audio.scenes[hookId].url, `${T}/voice.mp3`);
const env = (() => { // loudness per frame of the hook's voices
  const b = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', voiceFile, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const x = new Int16Array(b.buffer, b.byteOffset, b.length / 2), n = 8000 / FPS, o = [];
  for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let k = 0; k < n; k++) s += x[i + k] ** 2; o.push(Math.sqrt(s / n)); }
  const top = [...o].sort((a, c) => a - c)[Math.floor(o.length * 0.95)] || 1;
  return o.map((v) => clamp(v / top));
})();
const talk = (line, t) => {
  if (!line || t < line.start - 0.05 || t > line.end + 0.05) return { mouth: 0, vis: '' };
  const ws = line.words || [], lead = t + 1 / FPS;
  const inWord = !ws.length || ws.some(([a, b]) => t >= a - 0.05 && t <= b + 0.02) || ws.some(([, b], i) => ws[i + 1] && t > b && t < ws[i + 1][0] && ws[i + 1][0] - b < 0.8);
  if (!inWord) return { mouth: 0, vis: '' };
  const w = ws.find(([a, b]) => lead >= a && lead <= b);
  const s = w?.[2] ? soundsOf(String(w[2]).toLowerCase().replace(/[^a-z]/g, '')) : [];
  const vis = s.length ? s[Math.min(s.length - 1, Math.floor(((lead - w[0]) / Math.max(0.01, w[1] - w[0])) * s.length))] : '';
  return { mouth: env[Math.round(t * FPS) + 1] ?? 0, vis };
};
const blink = (seed, t) => ((t + seed) % 3.7) < 0.13 ? 1 : 0;
const shadowed = (svg) => `<g>${svg}</g>`;

// ---- captions: the words pop in as they are said, the one being said in terracotta; two lines at most
function caption(line, text, t, y = 330) {
  const words = String(text).split(/\s+/), heard = line.words || [];
  const at = words.map((w, i) => heard[Math.min(i, heard.length - 1)]?.[0] ?? line.start + i * 0.25);
  // wrap at ~19 characters a line for 92 px Fraunces inside the safe width
  const rows = [[]]; let len = 0;
  words.forEach((w, i) => { if (len && len + w.length + 1 > 19) { rows.push([]); len = 0; } rows.at(-1).push(i); len += w.length + 1; });
  const fs = 92, lh = 112, top = y - ((rows.length - 1) * lh) / 2;
  const shown = ease(line.start - 0.25, line.start, t);
  if (shown <= 0) return '';
  const widest = Math.max(...rows.map((r) => r.reduce((s, i) => s + words[i].length + 1, 0))) * fs * 0.52 + 90;
  let s = `<g opacity="${shown}"><rect x="${W / 2 - widest / 2 + 8}" y="${top - fs + 8}" width="${widest}" height="${rows.length * lh + 44}" rx="34" fill="#2a1d10" opacity="0.16"/>
    <rect x="${W / 2 - widest / 2}" y="${top - fs}" width="${widest}" height="${rows.length * lh + 44}" rx="34" fill="${C.paper}" stroke="${C.edge}" stroke-width="4"/>`;
  rows.forEach((r, ri) => {
    const tspans = r.map((i) => {
      const k = clamp((t - at[i] + 0.06) / 0.18);
      const now = t >= at[i] && (i === words.length - 1 || t < at[i + 1]) && t <= line.end + 0.3;
      return `<tspan fill="${now ? C.terra : C.ink}" fill-opacity="${(0.12 + 0.88 * k).toFixed(2)}">${E(words[i])} </tspan>`;
    }).join('');
    s += `<text x="${W / 2}" y="${top + ri * lh + 6}" text-anchor="middle" font-family="Fraunces" font-size="${fs}">${tspans}</text>`;
  });
  return s + '</g>';
}

// a big paper label for each moment of the montage
function label(text, sub, t, a, y = 360) {
  const p = pop(a, t, 0.45);
  if (p <= 0) return '';
  const fs = text.length > 10 ? 104 : 128, w = Math.max(text.length * fs * 0.55 + 120, 560);
  const sp = ease(a + 0.35, a + 0.7, t);
  return `<g transform="translate(${W / 2} ${y}) rotate(-3) scale(${p})">
    <rect x="${-w / 2 + 10}" y="${-fs * 0.95 + 12}" width="${w}" height="${fs * 1.45}" rx="30" fill="#2a1d10" opacity="0.18"/>
    <rect x="${-w / 2}" y="${-fs * 0.95}" width="${w}" height="${fs * 1.45}" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="8"/>
    <text x="0" y="${fs * 0.22}" text-anchor="middle" font-family="Fraunces" font-size="${fs}" fill="${C.deep}">${E(text)}</text></g>
    ${sp > 0 ? `<g opacity="${sp}" transform="translate(0 ${(1 - sp) * 20})"><rect x="${W / 2 - (sub.length * 12 + 50)}" y="${y + fs * 0.62}" width="${sub.length * 24 + 100}" height="84" rx="42" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>
    <text x="${W / 2}" y="${y + fs * 0.62 + 58}" text-anchor="middle" font-family="Patrick Hand" font-size="56" fill="${C.ink}">${E(sub)}</text></g>` : ''}`;
}

// the passport stamp, as on the site (from segments.mjs)
function stampMark(state = 'QLD', theme = 'coast') {
  const bgc = M.stateFill[state], ink = M.stateInk[state], name = place.toUpperCase();
  return `<circle cx="60" cy="60" r="56" fill="${bgc}"/>
    <circle cx="60" cy="60" r="53" fill="none" stroke="${ink}" stroke-width="1.6" stroke-dasharray="2 3"/>
    <circle cx="60" cy="60" r="34" fill="none" stroke="${ink}" stroke-width="1.6"/>
    <path id="ring" d="M60 103 a43 43 0 1 1 0 -86 a43 43 0 1 1 0 86" fill="none"/>
    <text font-family="Fraunces" font-size="9.5" letter-spacing="1.1" fill="${ink}"><textPath href="#ring" startOffset="50%" text-anchor="middle">${E(name)}</textPath></text>
    <g transform="translate(48 38)" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${M.icons[theme] || M.icons.coast}"/></g>
    <text x="60" y="80" text-anchor="middle" font-family="Fraunces" font-size="15" fill="${ink}">${N}</text>`;
}

// the paper wipe between parts: a torn strip of card sweeps across
function wipe(t, a, colour = C.terra) {
  const k = (t - a) / WIPE;
  if (k <= 0 || k >= 1) return '';
  const x = -W * 0.4 + k * W * 1.8, tear = (o) => Array.from({ length: 25 }, (_, i) => `${(x + o + Math.sin(i * 2.3) * 18).toFixed(0)},${(i * H / 24).toFixed(0)}`).join(' ');
  return `<polygon points="${tear(-W * 0.55)} ${tear(0).split(' ').reverse().join(' ')}" fill="${colour}"/>
    <polygon points="${tear(-W * 0.55 - 26)} ${tear(-W * 0.55).split(' ').reverse().join(' ')}" fill="${C.paper}"/>`;
}

// ---- the parts
function hook(t) {
  const samPart = t < answer.start - 0.25;
  let s = bg(hookId, t, 0, HOOK_END, 0.04);
  if (samPart) {
    // Sam close: big in the frame, looking out at us, a push in as he asks
    const k = ease(0, answer.start, t), sc = 1.85 + 0.25 * k, wow = ease(ask.words?.at(-1)?.[0] - 0.1 || ask.end - 0.4, (ask.words?.at(-1)?.[0] || ask.end) + 0.1, t);
    const { mouth, vis } = talk(ask, t);
    s += P.sam({ x: W / 2 + 40, y: H + 380 - 120 * k, scale: sc, facing: 1, t, mouth, vis, blink: blink(3.1, t), arm: 80 - 10 * mouth, look: 0.4, face: wow > 0.5 ? 'wow' : '', nod: Math.sin(t * 4.7) * 2 });
    s += caption(ask, ep.script.scenes.find((x) => x.id === hookId).lines[0].text, t);
  } else {
    // Gran by her van: the van big behind her, Gran close, a nod on her answer
    const a = answer.start - 0.25;
    s += P.van({ x: W * 0.86, y: H * 0.86, scale: 1.05, facing: -1, t: 0 });
    const { mouth, vis } = talk(answer, t);
    const nod = Math.sin((t - answer.start) * 7) * 6 * ease(answer.start, answer.start + 0.3, t) * (1 - ease(answer.end - 0.2, answer.end + 0.2, t));
    s += P.gran({ x: W * 0.42, y: H + 330, scale: 1.75 + 0.05 * clamp((t - a) / 2), facing: 1, t, mouth, vis, blink: blink(0.7, t), arm: 78 - 6 * mouth, look: -0.3, nod });
    s += caption(answer, ep.script.scenes.find((x) => x.id === hookId).lines[1].text, t);
  }
  return s;
}

function beat(b, i, t) {
  const a = M0 + i * BEAT, lt = t - a;
  let s = bg(b.scene, t, a, BEAT);
  const ground = H * 0.83;
  if (b.shot === 'pelican') {
    // Sam spots a pelican through his binoculars; the pelican, close and proud, turns its head
    const pk = pop(a + 0.15, t, 0.5);
    s += `<g transform="translate(${W * 0.68} ${ground - FEET.pelican * 1.9}) scale(${1.9 * pk})">${prop('pelican', t)}</g>`;
    s += P.sam({ x: W * 0.27, y: ground + 40, scale: 1.05, facing: 1, t, binocs: ease(a + 0.4, a + 0.8, t), arm: 80 - 192 * ease(a + 0.4, a + 0.8, t), blink: blink(3.1, t), nod: Math.sin(t * 2) * 2 });
  } else if (b.shot === 'notebook') {
    // Ruby writes it down while Gran points across the water
    const pt = ease(a + 0.3, a + 0.9, t);
    s += P.ruby({ x: W * 0.32, y: ground + 70, scale: 1.0 * REL.ruby, facing: 1, t, write: ease(a + 0.6, a + 1.0, t), blink: blink(1.9, t), nod: Math.sin(t * 3) * 2 });
    s += P.gran({ x: W * 0.6, y: ground + 70, scale: 1.0, facing: 1, t, arm: 80 * (1 - pt) - 20 * pt, point: pt > 0.5 ? 1 : 0, look: 0.5 * pt, blink: blink(0.7, t) });
  } else if (b.shot === 'stamp') {
    // the passport card; the stamp drops, lands with a thud, the three of them jump
    const land = a + 0.9, drop = ease(a + 0.3, land, t), hit = t >= land;
    const sq = hit ? 1 - 0.06 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 40) : 1;
    const ss = (hit ? 1 : 1.7 - 0.7 * drop) * 3.4 * sq;
    s += `<g transform="translate(${W / 2} ${H * 0.52})"><rect x="-360" y="-300" width="720" height="600" rx="26" fill="#2a1d10" opacity="0.18" transform="translate(12 14) rotate(2)"/>
      <rect x="-360" y="-300" width="720" height="600" rx="26" fill="${C.paper}" stroke="${C.edge}" stroke-width="4" transform="rotate(2)"/>
      <text x="0" y="-236" text-anchor="middle" font-family="Fraunces" font-size="38" fill="${C.deep}" opacity="0.8" letter-spacing="2" transform="rotate(2)">Gran's Van passport</text>
      ${drop > 0 ? `<g opacity="${Math.min(1, drop * 1.6)}" transform="rotate(${-14 + 10 * drop}) scale(${ss}) translate(-60 -50)">${stampMark()}</g>` : ''}</g>`;
    const jump = hit ? Math.abs(Math.sin((t - land) * 7)) * 60 * (1 - ease(land + 0.9, land + 1.4, t)) : 0;
    [['gran', W * 0.24, 0.56, 0.7], ['ruby', W * 0.5, 0.56, 1.9], ['sam', W * 0.74, 0.56, 3.1]].forEach(([who, x, sc, seed], j) => {
      s += P[who]({ x, y: H * 0.93 - jump * (j === 1 ? 0.8 : 1), scale: sc * REL[who], facing: x < W / 2 ? 1 : -1, t, arm: who === 'sam' && hit ? 12 + Math.sin(t * 6 + j) * 5 : 80, blink: blink(seed, t), mouth: hit ? 0.5 : 0 });
    });
  }
  s += label(b.label, b.sub, t, a + 0.25, b.shot === 'stamp' ? 300 : 380);
  return s;
}

function endCard(t) {
  let s = bg(R.end, t, E0, DUR - E0, 0.03);
  // the van drives in from the left and stops in the middle
  const vk = ease(E0 + 0.1, E0 + 1.6, t), vx = -500 + vk * (W / 2 + 500);
  s += P.van({ x: vx, y: H * 0.84, scale: 0.78, facing: 1, roll: vx * 0.6, t: vk < 1 ? t : 0 });
  // the show's name stamps down
  const st = E0 + 1.5, land = st + 0.45;
  if (t > st) {
    const drop = ease(st, land, t), hit = t >= land, sq = hit ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1;
    const sz = (hit ? 1 : 1.6 - 0.6 * drop) * sq;
    s += `<g transform="translate(${W / 2} 470) rotate(-4) scale(${sz})" opacity="${Math.min(1, drop * 1.5)}">
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/>
      <rect x="-408" y="-108" width="816" height="186" rx="22" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
      <text x="0" y="28" text-anchor="middle" font-family="Fraunces" font-size="138" fill="${C.deep}">Gran's Van</text></g>`;
  }
  const l1 = ease(land + 0.3, land + 0.7, t), l2 = ease(land + 0.7, land + 1.1, t);
  if (l1 > 0) s += `<g opacity="${l1}"><rect x="${W / 2 - Math.max(300, LINE1.length * 15 + 60)}" y="660" width="${2 * Math.max(300, LINE1.length * 15 + 60)}" height="92" rx="46" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>
    <text x="${W / 2}" y="722" text-anchor="middle" font-family="Patrick Hand" font-size="60" fill="${C.ink}">${E(LINE1)}</text></g>`;
  if (l2 > 0) s += `<g opacity="${l2}"><rect x="${W / 2 - Math.max(260, LINE2.length * 14 + 60)}" y="776" width="${2 * Math.max(260, LINE2.length * 14 + 60)}" height="92" rx="46" fill="${C.deep}"/>
    <text x="${W / 2}" y="836" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="48" fill="#fff">${E(LINE2)}</text></g>`;
  // the question comes back, so the loop starts again on Sam
  const q = pop(DUR - 2.6, t, 0.45);
  if (q > 0) s += `<g transform="translate(${W / 2} 1060) rotate(2) scale(${q})"><rect x="-400" y="-74" width="800" height="128" rx="30" fill="${C.terra}"/>
    <text x="0" y="16" text-anchor="middle" font-family="Fraunces" font-size="74" fill="#fff">${E(R.again)}</text></g>`;
  return s;
}

function frame(t) {
  let s = t < M0 ? hook(t) : t < E0 ? beat(R.beats[Math.min(R.beats.length - 1, Math.floor((t - M0) / BEAT))], Math.min(R.beats.length - 1, Math.floor((t - M0) / BEAT)), t) : endCard(t);
  // wipes on every change of part; a quick fade up from paper at the start and down at the very end
  [M0, ...R.beats.slice(1).map((_, i) => M0 + (i + 1) * BEAT), E0].forEach((a, i) => { s += wipe(t, a - WIPE / 2, [C.terra, C.ocean, C.deep, C.terra][i % 4]); });
  return s;
}

// ---- the cover: the week's question, the cast big on the place, the show and episode, all inside the grid's 3:4 crop
function cover() {
  let s = bg(R.end, 0, 0, 1, 0);
  s += `<rect width="${W}" height="${H}" fill="#fffdf6" opacity="0.06"/>`;
  s += P.van({ x: W * 0.74, y: H * 0.83, scale: 0.5, facing: -1, t: 0 });
  [['gran', W * 0.26, 0.68, 80], ['ruby', W * 0.5, 0.68, 80], ['sam', W * 0.72, 0.68, 80]].forEach(([who, x, sc, arm]) => {
    s += P[who]({ x, y: H * 0.86, scale: sc * REL[who], facing: x < W * 0.6 ? 1 : -1, t: 0.6, arm, blink: 0, mouth: who === 'sam' ? 0.5 : 0, face: who === 'sam' ? 'wow' : '' });
  });
  // the question, big, in the top of the crop
  const q = COVER_Q || ep.reel?.coverQuestion || ep.script.scenes.find((x) => x.id === hookId).lines[0].text.replace(/^Gran!?\s*/i, '');
  const words = q.split(' '), rows = [[]]; let len = 0;
  words.forEach((w) => { if (len && len + w.length + 1 > 14) { rows.push([]); len = 0; } rows.at(-1).push(w); len += w.length + 1; });
  const fs = 118, lh = 132, top = 420;
  const widest = Math.max(...rows.map((r) => r.join(' ').length)) * fs * 0.52 + 110;
  s += `<g transform="rotate(-2 ${W / 2} ${top})"><rect x="${W / 2 - widest / 2 + 12}" y="${top - fs - 10 + 14}" width="${widest}" height="${rows.length * lh + 70}" rx="40" fill="#2a1d10" opacity="0.18"/>
    <rect x="${W / 2 - widest / 2}" y="${top - fs - 10}" width="${widest}" height="${rows.length * lh + 70}" rx="40" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/>
    ${rows.map((r, i) => `<text x="${W / 2}" y="${top + i * lh + 18}" text-anchor="middle" font-family="Fraunces" font-size="${fs}" fill="${C.deep}">${E(r.join(' '))}</text>`).join('')}</g>`;
  // the show and the episode, a small tag under it
  const tagY = top + rows.length * lh + 120, tag = COVER_TAG || `Gran's Van · Ep ${N} · ${place}`, tw = tag.length * 25 + 110;
  s += `<rect x="${W / 2 - tw / 2}" y="${tagY - 62}" width="${tw}" height="92" rx="46" fill="${C.deep}"/>
    <text x="${W / 2}" y="${tagY + 2}" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="46" fill="#fff">${E(tag)}</text>`;
  return s;
}

const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`,
  { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();

if (COVER) {
  writeFileSync(COVER, render(cover()));
  console.log('cover', COVER);
} else if (process.env.STILLS) {
  for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(frame(t)));
  console.log('stills done', 'hook', HOOK_END.toFixed(2), 'montage', M0.toFixed(2), 'end', E0.toFixed(2), 'dur', DUR.toFixed(2));
} else {
  // sound: the hook's voices, then the theme's last stretch so its final chord lands on the reel's last frame, and the
  // action sounds on the moments
  const theme = get(ep.theme?.chosen, `${T}/theme.mp3`);
  const themeLen = theme ? execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i "${theme}" 2>&1 | grep -o 'Duration: [0-9:.]*' | cut -d' ' -f2`], { encoding: 'utf8' }).trim().split(':').reduce((x, v) => x * 60 + Number(v), 0) : 0;
  const musicLen = DUR - M0 + 0.2, musicFrom = Math.max(0, themeLen - musicLen);
  const fx = [{ sound: 'door', t: HOOK_END - 0.05 }, ...[M0, ...R.beats.slice(1).map((_, i) => M0 + (i + 1) * BEAT), E0].map((a) => ({ sound: 'whoosh', t: a - 0.15 }))];
  R.beats.forEach((b, i) => { const a = M0 + i * BEAT;
    if (b.shot === 'pelican') fx.push({ sound: 'discover', t: a + 0.2 }, { sound: 'click', t: a + 0.7 });
    if (b.shot === 'notebook') fx.push({ sound: 'scratch', t: a + 0.9, dur: 1.6 });
    if (b.shot === 'stamp') fx.push({ sound: 'door', t: a + 0.9 }, { sound: 'cheer', t: a + 1.0 }); });
  fx.push({ sound: 'engine', t: E0 + 0.1, dur: 1.6 }, { sound: 'curious', t: DUR - 2.6 });
  writeFileSync(`${T}/fx.wav`, fxWav(fx, DUR + 0.5));
  const inputs = ['-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', voiceFile, '-i', `${T}/fx.wav`, ...(theme ? ['-ss', musicFrom.toFixed(2), '-i', theme] : [])];
  const mix = theme
    ? `[1:a]atrim=0:${HOOK_END.toFixed(2)},afade=t=out:st=${(HOOK_END - 0.15).toFixed(2)}:d=0.15,aresample=48000,aformat=channel_layouts=stereo[v];[2:a]volume=0.7,aresample=48000,aformat=channel_layouts=stereo[f];[3:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.3,adelay=${Math.round((M0 - 0.2) * 1000)}|${Math.round((M0 - 0.2) * 1000)},volume=0.8[m];[v][f][m]amix=inputs=3:duration=longest:normalize=0,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11,volume=3.2dB,alimiter=limit=0.89:level=false[a]`
    : `[1:a]atrim=0:${HOOK_END.toFixed(2)},aresample=48000,aformat=channel_layouts=stereo[v];[2:a]volume=0.7,aresample=48000,aformat=channel_layouts=stereo[f];[v][f]amix=inputs=2:duration=longest:normalize=0,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11,volume=3.2dB,alimiter=limit=0.89:level=false[a]`;
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `[0]format=yuv420p,fade=t=out:st=${(DUR - 0.25).toFixed(2)}:d=0.25:color=${C.paper}[vv];${mix}`,
    '-map', '[vv]', '-map', '[a]', '-t', DUR.toFixed(2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-maxrate', '5M', '-bufsize', '10M', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
  for (let f = 0; f < DUR * FPS; f++) await w(render(frame(f / FPS)));
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('done', out, DUR.toFixed(1));
}
