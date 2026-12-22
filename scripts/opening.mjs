// The opening titles of every episode, drawn by code over the whole theme tune: Ruby's notebook opens, this week's
// number, date and place write themselves in, Gran, Ruby and Sam pop up on the page, the van drives past, a little map
// marks the spot, and the show's name stamps down on the last bars; the last 1.5 s push into the page, so the
// assembler can dissolve straight into scene 1.
// N=1 PLACE="Mooloolaba" STATE_NAME=Queensland DATE="Monday 4 January" TITLE="…" LON LAT THEME=coast
//   THEME_FILE=theme.mp3 (sets the length; else OPEN_DUR seconds) FFMPEG=… node scripts/opening.mjs out.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const M = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const out = process.argv[2] || '/tmp/opening.mp4';
const { FFMPEG = 'ffmpeg', PLACE = 'Mooloolaba', STATE_NAME = 'Queensland', DATE = 'Monday 4 January', TITLE = '', THEME = 'coast', THEME_FILE } = process.env;
const N = Number(process.env.N || 1), LON = Number(process.env.LON || 153.12), LAT = Number(process.env.LAT || -26.68);
const W = 1920, H = 1080, FPS = 25;
const lenOf = (f) => { const o = execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i "${f}" 2>&1 | grep Duration || true`], { encoding: 'utf8' });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(o); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
const DUR = THEME_FILE && existsSync(THEME_FILE) ? lenOf(THEME_FILE) : Number(process.env.OPEN_DUR || 30);
const at = (x) => (x / 30) * DUR; // beats were set for a 30 s theme; they stretch with it
const fonts = [join(here, '../content/fonts/fraunces-700.ttf'), join(here, 'fraunces-700.ttf'), join(here, '../content/fonts/patrick-hand-400.ttf'), join(here, 'patrick-hand-400.ttf')].filter(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const pop = (a, t) => { const k = Math.max(0, Math.min(1, (t - a) / 0.45)); return k === 0 ? 0 : 1 + Math.sin(k * Math.PI * 1.5) * 0.18 * (1 - k) - (1 - k) * (1 - k) * 0.9; };
const write = (txt, a, b, t) => txt.slice(0, Math.round(txt.length * ease(a, b, t)));
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#2b3a55', cover: '#5a9a45', coverD: '#3f7431', paper: '#fffdf6', line: '#9cc3d8' };

// the spread: two pages either side of the spine
const SP = 960, PW = 700, TOP = 130, BOT = 950;
const rules = (x0, x1) => Array.from({ length: 11 }, (_, i) => `<path d="M${x0} ${TOP + 90 + i * 66} H${x1}" stroke="${C.line}" stroke-width="2.2" opacity="0.45"/>`).join('');
const sun = (x, y, r) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#f2c94c" stroke="#d9a425" stroke-width="4"/>${Array.from({ length: 10 }, (_, i) => `<path d="M0 ${-r - 10} L0 ${-r - 30}" stroke="#f2c94c" stroke-width="9" stroke-linecap="round" transform="rotate(${i * 36})"/>`).join('')}</g>`;

// Australia in a box on the left page, drawn on as a pencil line
const BOX = { x: 330, y: 470, w: 520, h: 420 }, sc = Math.min(BOX.w / M.w, BOX.h / M.h);
const mx = (x) => BOX.x + x * sc, my = (y) => BOX.y + y * sc;
const [hx, hy] = [M.ox + (LON - M.x0) * M.k * M.c, M.oy + (M.y0 - LAT) * M.k];

function frame(t) {
  // camera: a slow drift in, then the push into the right page at the end
  const push = ease(DUR - 1.6, DUR, t), z = 1 + 0.04 * (t / DUR) + 1.4 * push * push;
  const cx = W / 2 + (1310 - W / 2) * push, cy = H / 2 + (560 - H / 2) * push;
  // the book: closed and centred, then it opens around the spine and settles into a spread
  const open = ease(at(2.4), at(3.6), t), slide = (1 - ease(at(2.4), at(3.4), t)) * -350;
  const ang = open * Math.PI, cw = PW * Math.cos(ang); // cover width: + over the right page, − over the left
  const bob = Math.sin(t * 1.6) * 4 * (1 - open);
  let s = `<rect width="${W}" height="${H}" fill="#eadfc8"/>
    <ellipse cx="${W / 2}" cy="${BOT + 60}" rx="${760 - 360 * (1 - open)}" ry="40" fill="#5a4630" opacity="0.18"/>
    <g transform="translate(${slide} ${bob})">`;
  // pages
  if (open > 0.5) s += `<rect x="${SP - PW}" y="${TOP}" width="${PW}" height="${BOT - TOP}" rx="10" fill="${C.paper}" stroke="#ddd3bd" stroke-width="3"/>${rules(SP - PW + 50, SP - 40)}`;
  s += `<rect x="${SP}" y="${TOP}" width="${PW}" height="${BOT - TOP}" rx="10" fill="${C.paper}" stroke="#ddd3bd" stroke-width="3"/>${rules(SP + 40, SP + PW - 50)}
    <path d="M${SP} ${TOP} V${BOT}" stroke="#cfc3a6" stroke-width="6"/>`;
  if (open > 0.5) {
    // left page: week and date, then the little map
    s += `<text x="${SP - PW + 70}" y="${TOP + 150}" font-family="Patrick Hand" font-size="120" fill="${C.deep}">${E(write(`Week ${N}`, at(3.9), at(5.2), t))}</text>
      <text x="${SP - PW + 76}" y="${TOP + 236}" font-family="Patrick Hand" font-size="54" fill="${C.ink}">${E(write(DATE, at(5.0), at(6.6), t))}</text>`;
    const draw = ease(at(14.5), at(19), t);
    if (draw > 0) {
      s += M.coast.map((d) => `<path d="${d}" transform="translate(${BOX.x} ${BOX.y}) scale(${sc})" fill="${draw > 0.95 ? '#f3ead2' : 'none'}" stroke="${C.deep}" stroke-width="${3 / sc}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${(1 - draw).toFixed(3)}" stroke-linejoin="round"/>`).join('');
      const dot = ease(at(19), at(19.6), t), pulse = 1 + 0.25 * Math.sin(t * 6) * dot;
      s += `<circle cx="${mx(hx)}" cy="${my(hy)}" r="${22 * dot * pulse}" fill="${C.terra}" opacity="0.3"/><circle cx="${mx(hx)}" cy="${my(hy)}" r="${10 * dot}" fill="${C.terra}"/>`;
      const lab = write('We start here!', at(19.6), at(21), t);
      if (lab) s += `<path d="M${mx(hx) + 18} ${my(hy) - 14} Q${mx(hx) + 70} ${my(hy) - 90} ${mx(hx) + 140} ${my(hy) - 110}" fill="none" stroke="${C.terra}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${Math.min(1, ease(at(19.4), at(20), t)) * 200} 400"/>
        <text x="${mx(hx) - 40}" y="${my(hy) - 124}" font-family="Patrick Hand" font-size="46" fill="${C.terra}">${E(lab)}</text>`;
    }
  }
  // right page: the place, its doodle, and the cast popping up to say hello
  s += `<text x="${SP + 70}" y="${TOP + 160}" font-family="Patrick Hand" font-size="${PLACE.length > 11 ? 104 : 124}" fill="${C.ink}">${E(write(PLACE, at(6.4), at(8.2), t))}</text>
    <text x="${SP + 76}" y="${TOP + 236}" font-family="Patrick Hand" font-size="50" fill="${C.ocean}">${E(write(STATE_NAME, at(8.0), at(9.0), t))}</text>`;
  const doodle = ease(at(8.6), at(9.8), t);
  if (doodle > 0) s += `<g transform="translate(${SP + PW - 170} ${TOP + 190}) scale(4.4)" fill="none" stroke="${C.terra}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${M.icons[THEME] || M.icons.coast}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${(1 - doodle).toFixed(3)}"/></g>`;
  const ground = BOT - 70;
  if (t > at(9.6)) s += `<path d="M${SP + 60} ${ground + 4} Q${SP + PW / 2} ${ground - 8} ${SP + PW - 60} ${ground + 4}" stroke="#c9b48a" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  [['gran', at(10), SP + 190, 0.36], ['ruby', at(10.8), SP + 380, 0.29], ['sam', at(11.6), SP + 545, 0.235]].forEach(([who, a, x, k], i) => {
    const p = pop(a, t);
    if (p <= 0) return;
    const wave = ease(a + 0.4, a + 0.8, t) * (1 - ease(a + 3.6, a + 4.2, t));
    const arm = 80 * (1 - wave) + (-62 + Math.sin(t * 12 + i) * 16) * wave;
    s += `<g transform="translate(${x} ${ground}) scale(${p}) translate(${-x} ${-ground})">${P[who]({ x, y: ground, scale: k, facing: i === 2 ? -1 : 1, t, mouth: 0, blink: ((t + i) % 3.3) < 0.12 ? 1 : 0, arm, look: 0, nod: Math.sin(t * 3 + i) * 2 })}</g>`;
  });
  // the van drives along the bottom of both pages
  const vk = ease(at(12.4), at(16), t);
  if (vk > 0 && vk < 1) { const vx = SP - PW - 200 + vk * (2 * PW + 400);
    s += `<g opacity="${Math.min(1, vk * 8, (1 - vk) * 8)}">${P.van({ x: vx, y: BOT - 12, scale: 0.17, facing: 1, roll: vx * 2, t })}</g>`; }
  // the cover, last, so it closes over everything before it opens
  if (open < 1) {
    const x0 = cw >= 0 ? SP : SP + cw, wdt = Math.max(2, Math.abs(cw)), outside = cw >= 0;
    s += `<rect x="${x0}" y="${TOP - 10}" width="${wdt}" height="${BOT - TOP + 20}" rx="14" fill="${outside ? C.cover : '#e9e0c8'}" stroke="${outside ? C.coverD : '#cfc3a6'}" stroke-width="4"/>`;
    if (outside && cw > PW * 0.4) { const f = cw / PW;
      s += `<g transform="translate(${SP} 0) scale(${f} 1) translate(${-SP} 0)">
        <rect x="${SP + 120}" y="${TOP + 150}" width="${PW - 240}" height="150" rx="12" fill="${C.paper}" stroke="#ddd3bd" stroke-width="3" transform="rotate(-2 ${SP + PW / 2} ${TOP + 225})"/>
        <text x="${SP + PW / 2}" y="${TOP + 248}" text-anchor="middle" font-family="Patrick Hand" font-size="74" fill="${C.ink}" transform="rotate(-2 ${SP + PW / 2} ${TOP + 225})">Ruby's notebook</text>
        ${sun(SP + PW - 170, BOT - 200, 52)}
        <g transform="translate(${SP + 190} ${BOT - 210}) scale(0.32) rotate(-12)">${''}</g></g>`; }
  }
  s += `</g>`;
  // the show's name (Gran's Van, Jeff 18 Dec 2026) stamps down on the last bars, the episode title written under it
  const st = at(23.5), land = st + 0.45;
  if (t > st) {
    const drop = ease(st, land, t), hit = t >= land, sq = hit ? 1 - 0.05 * Math.exp(-(t - land) * 12) * Math.cos((t - land) * 38) : 1;
    const sz = (hit ? 1 : 1.6 - 0.6 * drop) * sq;
    s += `<g transform="translate(${W / 2} ${H / 2 - 200}) rotate(-4) scale(${sz})" opacity="${Math.min(1, drop * 1.5)}">
      <rect x="-470" y="-120" width="940" height="200" rx="28" fill="#fffdf6" opacity="0.94" stroke="${C.terra}" stroke-width="10"/>
      <rect x="-450" y="-100" width="900" height="160" rx="20" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="10 8"/>
      <text x="0" y="22" text-anchor="middle" font-family="Fraunces" font-size="118" fill="${C.deep}">Gran's Van</text></g>`;
    const tl = write(TITLE, land + 0.3, land + 1.8, t);
    const tla = ease(land + 0.2, land + 0.5, t);
    if (tla > 0) s += `<rect x="${W / 2 - TITLE.length * 17 - 50}" y="${H / 2 - 80}" width="${TITLE.length * 34 + 100}" height="96" rx="48" fill="#fffdf6" opacity="${(0.94 * tla).toFixed(2)}" stroke="#ddd3bd" stroke-width="3"/>
      <text x="${W / 2}" y="${H / 2 - 14}" text-anchor="middle" font-family="Patrick Hand" font-size="62" fill="${C.ink}">${E(tl)}</text>`;
  }
  return `<g transform="translate(${W / 2} ${H / 2}) scale(${z.toFixed(4)}) translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})">${s}</g>`;
}

const STILLS = process.env.STILLS ? process.env.STILLS.split(',').map(Number) : null;
const render = (t) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${frame(t).replace(/ filter="url\(#paper\)"/g, '')}</svg>`;
  return new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
};
if (STILLS) {
  const { writeFileSync } = await import('node:fs');
  for (const t of STILLS) writeFileSync(`${out}.${t}.png`, render(t));
  console.log('stills', STILLS.join(' '));
} else {
  const audio = THEME_FILE && existsSync(THEME_FILE) ? ['-i', THEME_FILE] : ['-f', 'lavfi', '-t', String(DUR), '-i', 'anullsrc=r=48000:cl=stereo'];
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', ...audio,
    '-filter_complex', `[0]format=yuv420p,noise=alls=3:allf=t,fade=t=in:d=0.4[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=-3dB[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(DUR), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const w = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
  for (let f = 0; f < DUR * FPS; f++) await w(render(f / FPS));
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  console.log('done', out, DUR.toFixed(1));
}
