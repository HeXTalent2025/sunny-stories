// The Parent Quiz reel (23 Dec 2026, Muse's brief "more adventurous"): the third ad creative. Turns the winning reel's
// snake question on the parent: "Quick. Why is it called Mooloolaba?", a quiz-show countdown, two answers, never the
// answer itself, "Your kids will be. On Monday." Then pure motion: Gran's van tears across Mooloolaba and stamp 1 of 52
// slams into the passport. 1080×1920, ~16 s, every word on screen, the theme as the ONLY track (no effects: Muse's rule),
// its last stretch so the final chord lands on the last frame.
// SITE=… ADMIN_KEY=… FFMPEG=… node scripts/quiz-reel.mjs out.mp4   (STILLS=1,5 for stills; COVER=out.png for the cover)
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';
import { prop, FEET } from './scenery.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://www.sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg', LOCAL, COVER } = process.env;
const out = process.argv[2] || '/tmp/quiz-reel.mp4';
const W = 1080, H = 1920, FPS = 25, T = '/tmp/quiz-reel'; mkdirSync(T, { recursive: true });
const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf', 'plus-jakarta-sans-600.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, f)]).filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const pop = (a, t, d = 0.4) => { const k = clamp((t - a) / d); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.16 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
const REL = { gran: 1, ruby: 0.37 / 0.46, sam: 0.30 / 0.46 };
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#1a2e3a', paper: '#fffdf6', edge: '#ddd3bd', sand: '#eadfc8', stone: '#fbf6ea', sun: '#f2d58a', green: '#5a9a45', soft: '#4a6070' };
const blink = (seed, t) => ((t + seed) % 3.7) < 0.13 ? 1 : 0;

const ep = LOCAL ? JSON.parse(readFileSync(LOCAL, 'utf8'))
  : await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const get = (u, f) => { if (!u) return null; if (existsSync(u)) return u; execFileSync('curl', ['-sfL', u, '-o', f]); return f; };

// ---- timeline (seconds)
const Q0 = 0.0, OPT = 3.0, KIDS = 6.0, ROAD = 8.8, STAMP = 10.6, E0 = 12.4, DUR = 17.0, WIPE = 0.34;
const BG_IDS = ['s1', 's6'];

// ---- places: Mooloolaba from episode 1 (always public), upright where we have it
const bgFile = (id) => {
  const img = ep.images?.[id] || {}, f = get(img.tall?.bg || img.bg, `${T}/bg-${id}.jpg`), o = `${T}/bgt-${id}.jpg`;
  if (f && !existsSync(o)) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', o]);
  return f ? `data:image/jpeg;base64,${readFileSync(o).toString('base64')}` : null;
};
const BG = { s1: bgFile('s1'), s6: bgFile('s6') };
const bg = (id, t, from, len, drift = 0.06) => {
  const k = clamp((t - from) / len), z = 1 + drift * k;
  return BG[id] ? `<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})"><image href="${BG[id]}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/></g>` : `<rect width="${W}" height="${H}" fill="#bfe3ee"/>`;
};
const paper = (fill = C.stone) => `<rect width="${W}" height="${H}" fill="${fill}"/>`;
const torn = (y, fill, amp = 18, seed = 1) => { let d = `M0 ${y}`; for (let x = 0; x <= W; x += 36) d += ` L${x} ${(y + Math.sin(x / 61 + seed) * amp + Math.sin(x / 17 + seed * 3) * amp * 0.25).toFixed(1)}`; return `<path d="${d} L${W} ${H} L0 ${H} Z" fill="${fill}" filter="url(#lift)"/>`; };

// a big paper label for each moment, and a line under it (all words on screen: most parents watch muted)
function label(text, sub, t, a, y = 360) {
  const p = pop(a, t, 0.45); if (p <= 0) return '';
  const fs = text.length > 15 ? 84 : text.length > 12 ? 96 : 116, w = Math.min(W - 80, Math.max(text.length * fs * 0.54 + 120, 560));
  const sp = ease(a + 0.35, a + 0.7, t), sw = Math.min(W - 100, sub.length * 27 + 100);
  return `<g transform="translate(${W / 2} ${y}) rotate(-3) scale(${p})">
    <rect x="${-w / 2 + 10}" y="${-fs * 0.95 + 12}" width="${w}" height="${fs * 1.45}" rx="30" fill="#2a1d10" opacity="0.18"/>
    <rect x="${-w / 2}" y="${-fs * 0.95}" width="${w}" height="${fs * 1.45}" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="8"/>
    <text x="0" y="${fs * 0.22}" text-anchor="middle" font-family="Fraunces" font-size="${fs}" fill="${C.deep}">${E(text)}</text></g>
    ${sp > 0 ? `<g opacity="${sp}" transform="translate(0 ${(1 - sp) * 20})"><rect x="${W / 2 - sw / 2}" y="${y + fs * 0.62}" width="${sw}" height="84" rx="42" fill="${C.paper}" stroke="${C.edge}" stroke-width="3"/>
    <text x="${W / 2}" y="${y + fs * 0.62 + 58}" text-anchor="middle" font-family="Patrick Hand" font-size="56" fill="${C.ink}">${E(sub)}</text></g>` : ''}`;
}
function wipe(t, a, colour = C.terra) {
  const k = (t - a) / WIPE; if (k <= 0 || k >= 1) return '';
  const x = -W * 0.4 + k * W * 1.8, tear = (o) => Array.from({ length: 25 }, (_, i) => `${(x + o + Math.sin(i * 2.3) * 18).toFixed(0)},${(i * H / 24).toFixed(0)}`).join(' ');
  return `<polygon points="${tear(-W * 0.55)} ${tear(0).split(' ').reverse().join(' ')}" fill="${colour}"/><polygon points="${tear(-W * 0.55 - 26)} ${tear(-W * 0.55).split(' ').reverse().join(' ')}" fill="${C.paper}"/>`;
}
const head = (text, y, t, a, fill = C.deep, size = 150) => { const k = ease(a, a + 0.35, t); return k <= 0 ? '' : `<g opacity="${k}" transform="translate(0 ${(1 - k) * 40})"><text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Fraunces" font-size="${size}" fill="${fill}" letter-spacing="-4">${E(text)}</text></g>`; };

// ---- the end card: Gran's van, the show, who it's for and when
function endCard(t) {
  let s = bg('s1', t, E0, DUR - E0, 0.03);
  const vk = ease(E0 + 0.1, E0 + 1.5, t), vx = -500 + vk * (W / 2 + 500);
  s += P.van({ x: vx, y: H * 0.84, scale: 0.78, facing: 1, roll: vx * 0.6, t: vk < 1 ? t : 0 });
  const st = E0 + 1.3, land = st + 0.45;
  if (t > st) {
    const drop = ease(st, land, t), hit = t >= land, sq = hit ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1, sz = (hit ? 1 : 1.6 - 0.6 * drop) * sq;
    s += `<g transform="translate(${W / 2} 430) rotate(-4) scale(${sz})" opacity="${Math.min(1, drop * 1.5)}">
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
      <rect x="-430" y="-130" width="860" height="230" rx="30" fill="${C.paper}" stroke="${C.terra}" stroke-width="10"/>
      <rect x="-408" y="-108" width="816" height="186" rx="22" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
      <text x="0" y="28" text-anchor="middle" font-family="Fraunces" font-size="138" fill="${C.deep}">Gran's Van</text></g>`;
  }
  const pill = (text, y, a, dark = false, fs = 54) => { const k = ease(a, a + 0.4, t); if (k <= 0) return ''; const w = Math.min(W - 80, text.length * fs * 0.5 + 110);
    return `<g opacity="${k}" transform="translate(0 ${(1 - k) * 16})"><rect x="${W / 2 - w / 2}" y="${y - fs - 14}" width="${w}" height="${fs + 52}" rx="${(fs + 52) / 2}" fill="${dark ? C.deep : C.paper}" stroke="${dark ? C.deep : C.edge}" stroke-width="3"/>
      <text x="${W / 2}" y="${y + 6}" text-anchor="middle" font-family="${dark ? 'Plus Jakarta Sans SemiBold' : 'Patrick Hand'}" font-size="${dark ? fs - 6 : fs + 4}" fill="${dark ? '#fff' : C.ink}">${E(text)}</text></g>`; };
  s += pill('Made for kids 5 to 11', 680, land + 0.3);
  s += pill('Episode 1: Monday 4 January, 6 am', 800, land + 0.7);
  s += pill('youtube.com/@GransVan', 930, land + 1.1, true);
  const f = pop(DUR - 1.9, t, 0.45);
  if (f > 0) s += `<g transform="translate(${W / 2} 1070) rotate(2) scale(${f})"><rect x="-330" y="-70" width="660" height="120" rx="30" fill="${C.terra}"/><text x="0" y="14" text-anchor="middle" font-family="Fraunces" font-size="66" fill="#fff">Follow for Mondays</text></g>`;
  return s;
}

// ---- big type that slams in from too big, with a little shudder as it lands
function slam(text, y, t, a, { fill = C.deep, size = 170, rot = 0, font = 'Fraunces' } = {}) {
  if (t < a) return '';
  const k = clamp((t - a) / 0.18), land = t - a - 0.18;
  const sc = k < 1 ? 2.4 - 1.4 * k * k : 1 + 0.05 * Math.exp(-land * 16) * Math.cos(land * 44);
  return `<g transform="translate(${W / 2} ${y}) rotate(${rot}) scale(${sc})" opacity="${Math.min(1, k * 2)}"><text x="0" y="0" text-anchor="middle" font-family="${font}" font-size="${size}" fill="${fill}" letter-spacing="-4">${E(text)}</text></g>`;
}
const shake = (t, a, amt = 14) => { const d = t - a; return d > 0 && d < 0.35 ? `translate(${(Math.sin(d * 90) * amt * (1 - d / 0.35)).toFixed(1)} ${(Math.cos(d * 70) * amt * 0.6 * (1 - d / 0.35)).toFixed(1)})` : ''; };

// ---- the quiz-show countdown: a ring that empties from 5 to 0 over the question and the answers
function timer(t) {
  const a = 0.75, len = KIDS - 0.35 - a; if (t < a) return '';
  const k = clamp((t - a) / len), left = Math.max(0, Math.ceil(5 * (1 - k))), r = 92, c = 2 * Math.PI * r;
  const p = pop(a, t, 0.35), urgent = left <= 2 && left > 0, pulse = urgent ? 1 + 0.06 * Math.max(0, Math.cos(((t - a) % (len / 5)) / (len / 5) * Math.PI * 2)) : 1;
  return `<g transform="translate(${W - 190} 250) scale(${p * pulse})">
    <circle r="${r + 26}" fill="${C.paper}" stroke="${C.edge}" stroke-width="4"/>
    <circle r="${r}" fill="none" stroke="#efe6d2" stroke-width="22"/>
    <circle r="${r}" fill="none" stroke="${left <= 2 ? C.terra : C.deep}" stroke-width="22" stroke-linecap="round" stroke-dasharray="${(c * (1 - k)).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90)"/>
    <text x="0" y="40" text-anchor="middle" font-family="Fraunces" font-size="116" fill="${left <= 2 ? C.terra : C.deep}">${left}</text></g>`;
}

// ---- 1. the question, to the parent
function question(t) {
  let s = paper(C.stone);
  s += `<g transform="${shake(t, 0.18)}">`;
  s += slam('Quick.', 640, t, 0.0, { size: 210, fill: C.terra, rot: -3 });
  s += slam('Why is it called', 900, t, 0.75, { size: 104, fill: C.ink });
  s += slam('Mooloolaba?', 1080, t, 1.15, { size: 156, fill: C.deep, rot: -2 });
  s += '</g>';
  return s;
}
// ---- 2. two answers slam in like quiz cards; never the answer itself; then "Not sure?" stamps across
function options(t) {
  let s = paper(C.stone) + `<text x="${W / 2}" y="520" text-anchor="middle" font-family="Fraunces" font-size="92" fill="${C.ink}" letter-spacing="-2">Why is it called</text><text x="${W / 2}" y="640" text-anchor="middle" font-family="Fraunces" font-size="120" fill="${C.deep}" letter-spacing="-3">Mooloolaba?</text>`;
  const card = (letter, text, y, a, rot) => { const k = pop(a, t, 0.32); if (k <= 0) return '';
    return `<g transform="translate(${W / 2} ${y}) rotate(${rot}) scale(${k})"><rect x="-390" y="-92" width="780" height="184" rx="34" fill="#2a1d10" opacity="0.16" transform="translate(10 12)"/>
      <rect x="-390" y="-92" width="780" height="184" rx="34" fill="#fff" stroke="${C.edge}" stroke-width="5"/>
      <circle cx="-280" cy="0" r="58" fill="${C.sun}"/><text x="-280" y="26" text-anchor="middle" font-family="Fraunces" font-size="76" fill="${C.ink}">${letter}</text>
      <text x="-180" y="30" font-family="Fraunces" font-size="96" fill="${C.ink}">${E(text)}</text></g>`; };
  s += card('A', 'A snake?', 900, OPT + 0.15, -2) + card('B', 'A fish?', 1140, OPT + 0.6, 1.5);
  const st = OPT + 1.35;
  if (t > st) {
    const k = clamp((t - st) / 0.16), land = t - st - 0.16, sc = k < 1 ? 2.2 - 1.2 * k : 1 + 0.06 * Math.exp(-land * 14) * Math.cos(land * 40);
    s = `<g transform="${shake(t, st + 0.16, 18)}">${s}</g>`;
    s += `<g transform="translate(${W / 2} 1430) rotate(-8) scale(${sc})" opacity="${Math.min(1, k * 2)}">
      <rect x="-360" y="-110" width="720" height="200" rx="26" fill="none" stroke="${C.terra}" stroke-width="14"/>
      <rect x="-338" y="-88" width="676" height="156" rx="18" fill="none" stroke="${C.terra}" stroke-width="4" stroke-dasharray="12 9"/>
      <text x="0" y="40" text-anchor="middle" font-family="Fraunces" font-size="124" fill="${C.terra}">Not sure?</text></g>`;
  }
  return s;
}
// ---- 3. the kids will be: Mooloolaba, Sam lifts his binoculars, Ruby already writing
function kids(t) {
  let s = bg('s1', t, KIDS, ROAD - KIDS, 0.05);
  const ground = H * 0.9, bk = ease(KIDS + 0.5, KIDS + 0.9, t);
  s += P.ruby({ x: W * 0.3, y: ground, scale: 0.95, facing: 1, t, write: ease(KIDS + 0.3, KIDS + 0.6, t), blink: blink(1.1, t) });
  s += P.sam({ x: W * 0.68, y: ground + 10, scale: 0.95 * REL.sam / REL.ruby, facing: -1, t, binocs: bk, arm: 80 - 192 * bk, blink: blink(2.4, t), face: t > KIDS + 1.6 ? 'wow' : '', mouth: t > KIDS + 1.6 ? 0.4 : 0 });
  s += label('Your kids will be.', 'On Monday.', t, KIDS + 0.15, 380);
  return s;
}
// ---- 4. pure motion: the van tears across Mooloolaba, motion lines, then away
function road(t) {
  let s = bg('s6', t, ROAD, STAMP - ROAD, 0.08);
  const k = clamp((t - ROAD) / (STAMP - ROAD)), vx = -520 + (W + 1040) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  for (let i = 0; i < 6; i++) { const y = H * 0.7 + i * 46, len = 160 + (i % 3) * 90; s += `<rect x="${vx - 330 - len - i * 30}" y="${y}" width="${len}" height="10" rx="5" fill="#fff" opacity="${0.55 - i * 0.06}"/>`; }
  s += P.van({ x: vx, y: H * 0.86, scale: 0.82, facing: 1, roll: vx * 0.7, t });
  s += slam('52 Mondays.', 470, t, ROAD + 0.2, { size: 150, fill: C.deep, rot: -3 });
  s += slam('One place each.', 620, t, ROAD + 0.6, { size: 92, fill: C.ink, rot: -3 });
  return s;
}
// ---- 5. stamp 1 of 52 slams into the passport page
function stamp(t) {
  let s = paper('#f1e6cc') + torn(1640, C.sand, 14, 5);
  const px = 110, py = 620, pw = W - 220, ph = 900;
  s += `<rect x="${px + 14}" y="${py + 16}" width="${pw}" height="${ph}" rx="20" fill="#2a1d10" opacity="0.16"/><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="20" fill="${C.deep}"/>
    <rect x="${px + 26}" y="${py + 26}" width="${pw - 52}" height="${ph - 52}" rx="12" fill="${C.paper}"/>`;
  const cols = 4, rows = 4, gx = (pw - 52) / cols, gy = (ph - 120) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; const cx = px + 26 + gx * (c + 0.5), cy = py + 90 + gy * (r + 0.5);
    s += `<circle cx="${cx}" cy="${cy}" r="${Math.min(gx, gy) * 0.38}" fill="none" stroke="#d6c9a8" stroke-width="5" stroke-dasharray="10 9"/>`;
    if (i > 0) s += `<text x="${cx}" y="${cy + 16}" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="44" fill="#c9b98f">${i + 1}</text>`; }
  const cx = px + 26 + gx * 0.5, cy = py + 90 + gy * 0.5, land = STAMP + 0.35;
  if (t > STAMP) {
    const k = clamp((t - STAMP) / 0.35), hit = t >= land, sc = hit ? 1 + 0.07 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 42) : 3.2 - 2.2 * k * k;
    s = `<g transform="${shake(t, land, 16)}">${s}`;
    s += `<g transform="translate(${cx} ${cy}) rotate(-14) scale(${sc})" opacity="${Math.min(1, k * 1.6)}"><circle r="104" fill="${C.terra}" opacity="0.12"/><circle r="104" fill="none" stroke="${C.terra}" stroke-width="10"/><circle r="84" fill="none" stroke="${C.terra}" stroke-width="3"/>
      <text x="0" y="-18" text-anchor="middle" font-family="Fraunces" font-size="74" fill="${C.terra}">1</text><text x="0" y="40" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="21" fill="${C.terra}" letter-spacing="1">MOOLOOLABA</text></g></g>`;
  }
  s += slam('We start at', 300, t, STAMP + 0.5, { size: 96, fill: C.ink });
  s += slam('Mooloolaba.', 450, t, STAMP + 0.75, { size: 150, fill: C.deep, rot: -2 });
  return s;
}

function frame(t) {
  let s = t < OPT ? question(t) : t < KIDS ? options(t) : t < ROAD ? kids(t) : t < STAMP ? road(t) : t < E0 ? stamp(t) : endCard(t);
  if (t < KIDS) s += timer(t);
  [OPT, KIDS, ROAD, STAMP, E0].forEach((a, i) => { s += wipe(t, a - WIPE / 2, [C.ocean, C.terra, C.deep, C.green, C.terra][i]); });
  return s;
}
function cover() { // the grid shows the middle 3:4 (y 240 to 1680): question, the two answers and Sam inside it
  let s = paper(C.stone) + `<text x="${W / 2}" y="520" text-anchor="middle" font-family="Fraunces" font-size="150" fill="${C.terra}" letter-spacing="-4">Quick.</text>
    <text x="${W / 2}" y="690" text-anchor="middle" font-family="Fraunces" font-size="92" fill="${C.ink}" letter-spacing="-2">Why is it called</text>
    <text x="${W / 2}" y="830" text-anchor="middle" font-family="Fraunces" font-size="138" fill="${C.deep}" letter-spacing="-4">Mooloolaba?</text>
    <g transform="translate(${W / 2} 1010) rotate(-6)"><rect x="-300" y="-82" width="600" height="150" rx="22" fill="none" stroke="${C.terra}" stroke-width="12"/><text x="0" y="30" text-anchor="middle" font-family="Fraunces" font-size="98" fill="${C.terra}">Not sure?</text></g>`;
  s += torn(1380, C.sand, 18, 3);
  s += P.sam({ x: W * 0.36, y: H * 0.84, scale: 0.62 * REL.sam, facing: 1, t: 0.6, blink: 0, binocs: 1, arm: -112 });
  s += P.ruby({ x: W * 0.66, y: H * 0.84, scale: 0.62 * REL.ruby, facing: -1, t: 0.6, blink: 0, write: 1 });
  return s;
}

const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`,
  { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();

if (COVER) { writeFileSync(COVER, render(cover())); console.log('cover', COVER); }
else if (process.env.STILLS) { for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(frame(t))); console.log('stills', DUR.toFixed(2)); }
else {
  // the one track: the theme's last stretch, so its final chord lands on the last frame. Nothing else.
  const theme = get(ep.theme?.chosen, `${T}/theme.mp3`);
  if (!theme) throw new Error('No theme chosen');
  const themeLen = execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i "${theme}" 2>&1 | grep -o 'Duration: [0-9:.]*' | cut -d' ' -f2`], { encoding: 'utf8' }).trim().split(':').reduce((x, v) => x * 60 + Number(v), 0);
  const musicFrom = Math.max(0, themeLen - DUR);
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-ss', musicFrom.toFixed(2), '-i', theme,
    '-filter_complex', `[0]format=yuv420p,fade=t=out:st=${(DUR - 0.25).toFixed(2)}:d=0.25:color=${C.paper}[vv];[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.3,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11[a]`,
    '-map', '[vv]', '-map', '[a]', '-t', DUR.toFixed(2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-maxrate', '5M', '-bufsize', '10M', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
  for (let f = 0; f < DUR * FPS; f++) await w(render(frame(f / FPS)));
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log('done', out, DUR.toFixed(1), 'theme from', musicFrom.toFixed(1));
}
