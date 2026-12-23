// The "Real places. True things." reel (23 Dec 2026, Jeff via Muse): the parents' trust pitch, made for the phone and
// for watching muted. 1080×1920, ~22 s, every word on screen, the season's theme as the one track (its last stretch, so
// the final chord lands on the last frame). Same paper look, cast and wipes as the weekly reel (reel-vertical.mjs).
//   hook      "Real places." / "True things." land in the first second, the cast pops up underneath
//   four      one real place · packed with facts · every fact checked · a page to print (each on the theme's beat)
//   end       the van drives in, Gran's Van stamps down, who it's for and when it starts, youtube.com/@GransVan
// SITE=… ADMIN_KEY=… FFMPEG=… node scripts/edu-reel.mjs out.mp4   (STILLS=1,5 for stills; COVER=out.png for the cover)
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
const out = process.argv[2] || '/tmp/edu-reel.mp4';
const W = 1080, H = 1920, FPS = 25, T = '/tmp/edu-reel'; mkdirSync(T, { recursive: true });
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

// ---- timeline: the hook, four moments on the theme's beat, the end card
const BEAT = 60 / 84 * 4;            // four beats of the theme (~84 bpm): 2.86 s a moment
const M0 = 2.9, E0 = M0 + BEAT * 4, DUR = E0 + 6.4, WIPE = 0.36;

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

// ---- the hook: the words land at once, the cast pops up from the sand
function hook(t) {
  let s = paper() + head('Real places.', 520, t, 0.05) + head('True things.', 690, t, 0.45, C.ink);
  s += torn(1430, C.sand, 18, 3);
  [['gran', W * 0.27, 0.62, 0.9], ['ruby', W * 0.53, 0.62, 1.15], ['sam', W * 0.75, 0.62, 1.35]].forEach(([who, x, sc, a], j) => {
    const k = pop(a, t, 0.45); if (k <= 0) return;
    s += P[who]({ x, y: H * 0.9 + (1 - Math.min(1, k)) * 400, scale: sc * REL[who], facing: x < W * 0.5 ? 1 : -1, t, blink: blink(j * 1.3, t), arm: who === 'sam' && t > 1.9 ? 12 + Math.sin(t * 6) * 6 : 80, mouth: t > 1.9 ? 0.4 : 0, face: who === 'sam' && t > 1.9 ? 'wow' : '' });
  });
  return s;
}

// ---- the four moments
function moment(i, t) {
  const a = M0 + i * BEAT; let s = '';
  if (i === 0) { // one real place: Mooloolaba, the van rolls in and stops
    s += bg('s1', t, a, BEAT);
    const vk = ease(a, a + 1.4, t), vx = -420 + vk * (W * 0.62 + 420);
    s += P.van({ x: vx, y: H * 0.86, scale: 0.62, facing: 1, roll: vx * 0.6, t: vk < 1 ? t : 0 });
    s += label('One real place', 'every Monday', t, a + 0.25);
  } else if (i === 1) { // packed with facts: Sam's pelican
    s += bg('s6', t, a, BEAT);
    const ground = H * 0.83, pk = pop(a + 0.15, t, 0.5), bk = ease(a + 0.4, a + 0.8, t);
    s += `<g transform="translate(${W * 0.68} ${ground - FEET.pelican * 1.9}) scale(${1.9 * pk})">${prop('pelican', t)}</g>`;
    s += P.sam({ x: W * 0.27, y: ground + 40, scale: 1.05, facing: 1, t, binocs: bk, arm: 80 - 192 * bk, blink: blink(3.1, t), nod: Math.sin(t * 2) * 2 });
    s += label('Packed with facts', 'real things kids can learn', t, a + 0.25);
  } else if (i === 2) { // every fact checked: a fact card, the green seal stamps down, Ruby writes it in
    s += paper() + torn(1500, C.sand, 16, 7);
    const cx = W / 2, cy = 1020, land = a + 1.0, drop = ease(a + 0.45, land, t), hit = t >= land;
    const sq = hit ? 1 - 0.07 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 40) : 1, ss = (hit ? 1 : 1.8 - 0.8 * drop) * sq;
    s += `<g transform="rotate(3 ${cx} ${cy})"><rect x="${cx - 330 + 12}" y="${cy - 230 + 14}" width="660" height="460" rx="24" fill="#2a1d10" opacity="0.16"/>
      <rect x="${cx - 330}" y="${cy - 230}" width="660" height="460" rx="24" fill="#ffffff" stroke="${C.edge}" stroke-width="4"/>
      <rect x="${cx - 270}" y="${cy - 170}" width="240" height="28" rx="14" fill="${C.sun}"/>
      ${[500, 440, 380, 470, 300].map((w, j) => `<rect x="${cx - 270}" y="${cy - 100 + j * 56}" width="${w}" height="20" rx="10" fill="#d9d1bf"/>`).join('')}
      ${drop > 0 ? `<g transform="translate(${cx + 210} ${cy + 150}) rotate(-12) scale(${ss})" opacity="${Math.min(1, drop * 1.6)}"><circle r="118" fill="${C.green}"/><circle r="98" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="10 9"/>
        <path d="M-44 0 L-13 34 L50 -36" stroke="#fff" stroke-width="20" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>` : ''}</g>`;
    s += P.ruby({ x: W * 0.2, y: H * 0.95, scale: 0.85 * REL.ruby, facing: 1, t, write: ease(a + 0.2, a + 0.6, t), blink: blink(1.9, t) });
    s += label('Every fact checked', 'against an official source', t, a + 0.25, 380);
  } else { // a page to print: a blank sample page slides in (nothing readable), Gran holds it up
    s += paper() + torn(1560, C.sand, 16, 11);
    const k = ease(a + 0.2, a + 0.9, t), px = W / 2 - 300, py = 760 + (1 - k) * 900, pw = 600, ph = 760;
    const bar = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="16" rx="8" fill="#d9d1bf"/>`;
    const sect = (y, col, ws) => `<rect x="${px + 50}" y="${y}" width="170" height="24" rx="12" fill="${col}"/>` + ws.map((w, j) => bar(px + 50, y + 48 + j * 34, w)).join('');
    s += `<g transform="rotate(-4 ${W / 2} ${py + ph / 2})"><rect x="${px + 12}" y="${py + 14}" width="${pw}" height="${ph}" rx="10" fill="#2a1d10" opacity="0.16"/>
      <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="10" fill="#ffffff" stroke="${C.edge}" stroke-width="4"/>
      <rect x="${px + 50}" y="${py + 54}" width="330" height="40" rx="14" fill="${C.deep}"/>
      <circle cx="${px + pw - 110}" cy="${py + 74}" r="46" fill="none" stroke="${C.terra}" stroke-width="6" stroke-dasharray="8 8"/>
      ${sect(py + 140, C.sun, [460, 400, 330])}${sect(py + 290, '#b9d9a8', [470, 380, 340])}${sect(py + 440, '#f3c3b6', [430, 300])}
      <rect x="${px + 50}" y="${py + 570}" width="${pw - 100}" height="150" rx="16" fill="none" stroke="#c9b98f" stroke-width="5" stroke-dasharray="16 11"/></g>`;
    s += label('A page to print', 'ages 5 to 7 and 8 to 11', t, a + 0.25, 360);
    const u = ease(a + 1.0, a + 1.4, t);
    if (u > 0) s += `<g opacity="${u}"><rect x="${W / 2 - 250}" y="1640" width="500" height="96" rx="48" fill="${C.deep}"/><text x="${W / 2}" y="1704" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="50" fill="#fff">sunnystories.co</text></g>`;
  }
  return s;
}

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
  s += pill('Starts Monday 4 January, 6 am', 800, land + 0.7);
  s += pill('youtube.com/@GransVan', 930, land + 1.1, true);
  const f = pop(DUR - 1.9, t, 0.45);
  if (f > 0) s += `<g transform="translate(${W / 2} 1070) rotate(2) scale(${f})"><rect x="-330" y="-70" width="660" height="120" rx="30" fill="${C.terra}"/><text x="0" y="14" text-anchor="middle" font-family="Fraunces" font-size="66" fill="#fff">Follow for Mondays</text></g>`;
  return s;
}

function frame(t) {
  let s = t < M0 ? hook(t) : t < E0 ? moment(Math.min(3, Math.floor((t - M0) / BEAT)), t) : endCard(t);
  [M0, M0 + BEAT, M0 + 2 * BEAT, M0 + 3 * BEAT, E0].forEach((a, i) => { s += wipe(t, a - WIPE / 2, [C.terra, C.ocean, C.green, C.deep, C.terra][i]); });
  return s;
}
function cover() { // the grid shows the middle 3:4 (1080×1440 from y 240): the headline and the cast sit inside it
  let s = paper() + `<text x="${W / 2}" y="640" text-anchor="middle" font-family="Fraunces" font-size="156" fill="${C.deep}" letter-spacing="-4">Real places.</text>
    <text x="${W / 2}" y="820" text-anchor="middle" font-family="Fraunces" font-size="156" fill="${C.ink}" letter-spacing="-4">True things.</text>
    <rect x="${W / 2 - 300}" y="900" width="600" height="88" rx="44" fill="${C.deep}"/><text x="${W / 2}" y="958" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="44" fill="#fff">Made for kids 5 to 11</text>`;
  s += torn(1400, C.sand, 18, 3);
  [['gran', W * 0.27], ['ruby', W * 0.53], ['sam', W * 0.75]].forEach(([who, x]) => { s += P[who]({ x, y: H * 0.84, scale: 0.6 * REL[who], facing: x < W * 0.5 ? 1 : -1, t: 0.6, blink: 0, arm: who === 'sam' ? 14 : 80, mouth: who === 'sam' ? 0.4 : 0, face: who === 'sam' ? 'wow' : '' }); });
  return s;
}

const render = (body) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${body}</svg>`,
  { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();

if (COVER) { writeFileSync(COVER, render(cover())); console.log('cover', COVER); }
else if (process.env.STILLS) { for (const t of process.env.STILLS.split(',').map(Number)) writeFileSync(`${out}.${t}.png`, render(frame(t))); console.log('stills', DUR.toFixed(2)); }
else {
  // the one track: the theme's last stretch, so its final chord lands on the last frame; a few paper sounds under it
  const theme = get(ep.theme?.chosen, `${T}/theme.mp3`);
  const themeLen = theme ? execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i "${theme}" 2>&1 | grep -o 'Duration: [0-9:.]*' | cut -d' ' -f2`], { encoding: 'utf8' }).trim().split(':').reduce((x, v) => x * 60 + Number(v), 0) : 0;
  const musicFrom = Math.max(0, themeLen - DUR);
  const fx = [M0, M0 + BEAT, M0 + 2 * BEAT, M0 + 3 * BEAT, E0].map((a) => ({ sound: 'whoosh', t: a - 0.15 }));
  fx.push({ sound: 'hello', t: 1.0 }, { sound: 'discover', t: M0 + BEAT + 0.2 }, { sound: 'door', t: M0 + 2 * BEAT + 1.0 }, { sound: 'scratch', t: M0 + 2 * BEAT + 0.3, dur: 1.2 }, { sound: 'rustle', t: M0 + 3 * BEAT + 0.3 }, { sound: 'engine', t: E0 + 0.1, dur: 1.5 }, { sound: 'door', t: E0 + 1.75 });
  writeFileSync(`${T}/fx.wav`, fxWav(fx, DUR + 0.5));
  const inputs = ['-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', `${T}/fx.wav`, ...(theme ? ['-ss', musicFrom.toFixed(2), '-i', theme] : [])];
  const mix = theme
    ? `[1:a]volume=0.6,aresample=48000,aformat=channel_layouts=stereo[f];[2:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.4[m];[f][m]amix=inputs=2:duration=longest:normalize=0,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5:LRA=11,volume=3dB,alimiter=limit=0.89:level=false[a]`
    : `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${DUR.toFixed(2)},loudnorm=I=-14:TP=-1.5[a]`;
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `[0]format=yuv420p,fade=t=out:st=${(DUR - 0.25).toFixed(2)}:d=0.25:color=${C.paper}[vv];${mix}`,
    '-map', '[vv]', '-map', '[a]', '-t', DUR.toFixed(2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-maxrate', '5M', '-bufsize', '10M', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
  for (let f = 0; f < DUR * FPS; f++) await w(render(frame(f / FPS)));
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log('done', out, DUR.toFixed(1), theme ? 'with theme' : 'no theme');
}
