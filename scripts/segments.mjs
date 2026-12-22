// Standard episode segments, drawn by code so they cost nothing per episode:
//   stamp: this week's passport stamp lands on the passport page
//   map:   all of Australia with the season's stops, then a zoom to this week's place and a dotted line to
//          a "?" for next Monday (never named: locked places stay a mystery, see next/_build.py)
//   notebook: Ruby's notebook page, the week's key fact written in by hand (NOTE="…", from the script's notebook line)
// N=1 PLACE="Mooloolaba Beach" THEME=coast STATE=QLD LON=153.12 LAT=-26.68 HINT="Somewhere further north" FFMPEG=… node scripts/segments.mjs stamp|map|notebook out.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const M = JSON.parse(readFileSync(join(here, 'segments-map.json'), 'utf8'));
const [kind, out] = process.argv.slice(2);
const { FFMPEG = 'ffmpeg', PLACE = 'Mooloolaba Beach', THEME = 'coast', STATE = 'QLD', HINT = 'Somewhere further north', FONT } = process.env;
const N = Number(process.env.N || 1), LON = Number(process.env.LON || 153.12), LAT = Number(process.env.LAT || -26.68);
const NEXT_DLAT = Number(process.env.NEXT_DLAT || 0.8), NEXT_DLON = Number(process.env.NEXT_DLON || 0); // only the direction of next week
const W = 1920, H = 1080, FPS = 25;
const hand = [join(here, '../content/fonts/patrick-hand-400.ttf'), join(here, 'patrick-hand-400.ttf')].find(existsSync);
const NOTE = process.env.NOTE || 'Mooloolaba sits where the Mooloolah River meets the sea.';
const fontFile = FONT || [join(here, '../content/fonts/fraunces-700.ttf'), join(here, 'fraunces-700.ttf')].find(existsSync);
const E = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const P = (lon, lat) => [M.ox + (lon - M.x0) * M.k * M.c, M.oy + (M.y0 - lat) * M.k];
const C = { deep: '#306ca4', ocean: '#38a2c2', terra: '#d86e59', ink: '#1a2e3a', soft: '#4a6070' };

const TEX = `<filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="3" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -14 10.6" result="m"/>
  <feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
  <filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
  <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="11" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.16  0 0 0 0.10 0" result="g"/>
  <feComposite in="g" in2="SourceGraphic" operator="in" result="gm"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gm"/></feMerge></filter>`;

// the passport stamp, as on the site (120-unit box)
function stamp() {
  const bg = M.stateFill[STATE], ink = M.stateInk[STATE];
  const name = PLACE.split(' (')[0].toUpperCase();
  return `<circle cx="60" cy="60" r="56" fill="${bg}"/>
    <g filter="url(#ink)">
      <circle cx="60" cy="60" r="53" fill="none" stroke="${ink}" stroke-width="1.6" stroke-dasharray="2 3"/>
      <circle cx="60" cy="60" r="34" fill="none" stroke="${ink}" stroke-width="1.6"/>
      <path id="ring" d="M60 103 a43 43 0 1 1 0 -86 a43 43 0 1 1 0 86" fill="none"/>
      <text font-family="Fraunces" font-size="9.5" letter-spacing="1.1" fill="${ink}"><textPath href="#ring" startOffset="50%" text-anchor="middle">${E(name)}</textPath></text>
      <g transform="translate(48 38)" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${M.icons[THEME]}"/></g>
      <text x="60" y="80" text-anchor="middle" font-family="Fraunces" font-size="15" fill="${ink}">${N}</text>
    </g>`;
}

function stampFrame(t) {
  const land = 0.95;                       // the moment it hits the page
  const drop = ease(0.35, land, t), hit = t >= land;
  const squash = hit ? 1 - 0.06 * Math.exp(-(t - land) * 14) * Math.cos((t - land) * 40) : 1;
  const s = (hit ? 1 : 1.7 - 0.7 * drop) * 4.6, rot = -14 + 10 * drop, op = Math.min(1, drop * 1.6);
  const shade = hit ? 0 : 0.18 * drop;
  const words = ease(1.5, 2.1, t), count = ease(1.9, 2.5, t);
  const cx = W / 2, cy = 470;
  const rules = Array.from({ length: 11 }, (_, i) => `<path d="M${330} ${215 + i * 62} H${W - 330}" stroke="#d9cdb2" stroke-width="2" opacity="0.55"/>`).join('');
  return `<rect width="${W}" height="${H}" fill="#e4d7bc"/>
    <g filter="url(#grain)"><rect x="290" y="120" width="${W - 580}" height="${H - 200}" rx="26" fill="#fbf6ea" stroke="#d4c6a6" stroke-width="3"/>${rules}
    <text x="${W / 2}" y="185" text-anchor="middle" font-family="Fraunces" font-size="34" fill="${C.deep}" opacity="0.8" letter-spacing="2">Sunny Stories passport</text></g>
    <circle cx="${cx}" cy="${cy}" r="${56 * 4.6 + 14}" fill="none" stroke="#cdbf9f" stroke-width="3" stroke-dasharray="10 12" opacity="${1 - ease(land - 0.05, land + 0.1, t)}"/>
    <ellipse cx="${cx + 18}" cy="${cy + 26}" rx="${56 * s}" ry="${50 * s}" fill="#5a4a30" opacity="${shade}"/>
    <g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${s * squash} ${s / squash}) translate(-60 -60)" opacity="${op}">${stamp()}</g>
    <text x="${W / 2}" y="870" text-anchor="middle" font-family="Fraunces" font-size="72" fill="${C.ink}" opacity="${words}">${E(PLACE)}</text>
    <text x="${W / 2}" y="940" text-anchor="middle" font-family="Fraunces" font-size="38" fill="${C.ocean}" opacity="${count}">Stamp ${N} of 52</text>`;
}

function mapFrame(t) {
  const [hx, hy] = P(LON, LAT), [qx, qy] = P(LON + NEXT_DLON, LAT + NEXT_DLAT);
  const zFull = (H * 0.86) / M.h, zNear = 17;
  const z0 = ease(1.6, 3.6, t), z = zFull * Math.pow(zNear / zFull, z0);
  const cx = (M.w / 2) * (1 - z0) + ((hx + qx) / 2) * z0, cy = (M.h / 2) * (1 - z0) + ((hy + qy) / 2 + 0.2) * z0;
  const tf = `translate(${W / 2} ${H / 2}) scale(${z}) translate(${-cx} ${-cy})`;
  const u = 1 / z; // one screen pixel in map units, so strokes and dots keep their size while zooming
  const scr = (x, y) => [W / 2 + (x - cx) * z, H / 2 + (y - cy) * z];
  const dots = M.dots.map((d) => { const [x, y] = scr(d.x, d.y); return d.n === N || x < -20 || y < -20 || x > W + 20 || y > H + 20 ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${C.deep}" opacity="0.35"/>`; }).join('');
  // dotted line to next Monday's "?", drawn on
  const p = ease(3.8, 5.8, t), steps = 60, bend = 0.25;
  const mx = (hx + qx) / 2 + (qy - hy) * bend, my = (hy + qy) / 2 - (qx - hx) * bend;
  const pts = []; for (let i = 0; i <= steps * p; i++) { const s = i / steps; pts.push([(1 - s) ** 2 * hx + 2 * (1 - s) * s * mx + s * s * qx, (1 - s) ** 2 * hy + 2 * (1 - s) * s * my + s * s * qy]); }
  const line = pts.length > 3 ? `<path d="M${pts.map((q) => q.join(' ')).join(' L')}" fill="none" stroke="${C.terra}" stroke-width="${6 * u}" stroke-dasharray="${14 * u} ${12 * u}" stroke-linecap="round"/>` : '';
  const qa = ease(5.6, 6.1, t), pulse = 1 + 0.15 * Math.sin(t * 5) * ease(0, 1, t);
  const label = ease(2.8, 3.4, t), next = ease(6.0, 6.6, t);
  return `<g filter="url(#grain)"><rect width="${W}" height="${H}" fill="#dceff5"/>
    <g transform="${tf}">
      ${M.coast.map((d) => `<path d="${d}" fill="#fff8e6" stroke="${C.deep}" stroke-width="${2.2 * u}" stroke-linejoin="round"/>`).join('')}
      ${line}
      <circle cx="${hx}" cy="${hy}" r="${22 * u * pulse}" fill="${C.ocean}" opacity="0.25"/>
      <circle cx="${hx}" cy="${hy}" r="${11 * u}" fill="${C.deep}" stroke="#fff" stroke-width="${4 * u}"/>
      <g opacity="${qa}" transform="translate(${qx} ${qy}) scale(${u * (0.6 + 0.4 * qa)})">
        <circle r="34" fill="${C.terra}" stroke="#fff" stroke-width="6"/>
        <text y="16" text-anchor="middle" font-family="Fraunces" font-size="46" fill="#fff">?</text>
      </g>
    </g>
    ${dots}
    <g opacity="${label}"><rect x="96" y="80" rx="22" width="${Math.max(520, PLACE.length * 34 + 120)}" height="170" fill="#ffffff" opacity="0.92"/>
      <text x="140" y="150" font-family="Fraunces" font-size="30" fill="${C.ocean}">This week, place ${N} of 52</text>
      <text x="140" y="214" font-family="Fraunces" font-size="54" fill="${C.ink}">${E(PLACE)}</text></g></g>
    <g opacity="${next}"><rect x="96" y="${H - 250}" rx="22" width="760" height="170" fill="#ffffff" opacity="0.92"/>
      <text x="140" y="${H - 180}" font-family="Fraunces" font-size="30" fill="${C.terra}">Next Monday</text>
      <text x="140" y="${H - 116}" font-family="Fraunces" font-size="54" fill="${C.ink}">${E(HINT)}</text></g>`;
}

// Ruby's notebook: the page tilts in, the week's fact is written in her hand, the doodle of the week draws itself
function wrap(text, max) { const out = []; let line = '';
  for (const w of text.split(/\s+/)) { if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
  if (line) out.push(line); return out; }
const NOTE_LINES = wrap(NOTE, 30), NOTE_CHARS = NOTE_LINES.join('').length, WRITE_FROM = 1.3, WRITE_FOR = Math.min(4.2, 0.07 * NOTE_CHARS + 0.6);
function notebookFrame(t) {
  const inK = ease(0, 0.9, t), tilt = -3 + 2 * inK, y0 = 60 + (1 - inK) * 120;
  let left = Math.max(0, Math.floor(((t - WRITE_FROM) / WRITE_FOR) * NOTE_CHARS));
  const lines = NOTE_LINES.map((l) => { const s = l.slice(0, left); left = Math.max(0, left - l.length); return s; });
  const doodle = ease(WRITE_FROM + WRITE_FOR + 0.1, WRITE_FROM + WRITE_FOR + 1.3, t);
  const rules = Array.from({ length: 10 }, (_, i) => `<path d="M560 ${300 + i * 70} H${W - 420}" stroke="#9cc3d8" stroke-width="2.5" opacity="0.6"/>`).join('');
  const rings = Array.from({ length: 11 }, (_, i) => `<ellipse cx="520" cy="${230 + i * 66}" rx="34" ry="13" fill="none" stroke="#8d8577" stroke-width="7"/>`).join('');
  return `<rect width="${W}" height="${H}" fill="#e9dcc0"/>
    <g transform="translate(0 ${y0}) rotate(${tilt} ${W / 2} ${H / 2})">
      <rect x="500" y="170" width="${W - 880}" height="${H - 240}" rx="18" fill="#2f8f8a"/>
      <rect x="520" y="160" width="${W - 900}" height="${H - 250}" rx="12" fill="#fffdf6" stroke="#ddd3bd" stroke-width="3"/>
      <path d="M620 160 V${H - 90}" stroke="#ec9a8a" stroke-width="3" opacity="0.7"/>${rules}${rings}
      <text x="660" y="250" font-family="Patrick Hand" font-size="46" fill="${C.ocean}">Ruby's notebook · ${E(PLACE)}</text>
      ${lines.map((l, i) => `<text x="660" y="${368 + i * 140}" font-family="Patrick Hand" font-size="78" fill="#2b3a55">${E(l)}</text>`).join('')}
      <g transform="translate(${W - 700} ${H - 400}) scale(7.5)" fill="none" stroke="${C.terra}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="${doodle ? 1 : 0}">
        <path d="${M.icons[THEME]}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${(1 - doodle).toFixed(3)}"/></g>
    </g>`;
}

// the stamp as an overlay on the live stamp scene (Jeff, 17 Dec): a passport card slides up in the lower right, the stamp
// drops onto it at LAND seconds, the place and "Stamp N of 52" write in, then it slides away. Transparent .mov (png).
// CORNER (br, bl, tr, tl) and OV_SCALE are chosen by the assembler so the card stays clear of the cast
const LAND = Number(process.env.LAND || 1.5), OV_DUR = Number(process.env.OV_DUR || 7);
const CORNER = process.env.CORNER || 'br', OV_SCALE = Number(process.env.OV_SCALE || 1);
function overlayFrame(t) {
  const s = OV_SCALE, right = CORNER[1] === 'r', bottom = CORNER[0] === 'b';
  const ax = right ? W - 70 : 70, ay = bottom ? H - 60 : 60; // the corner the card is pinned to
  const inner = overlayCard(t);
  return `<g transform="translate(${ax} ${ay}) scale(${s}) translate(${right ? -(W - 70) : -(W - 70 - 640)} ${bottom ? -(H - 60) : -(H - 60 - 470) + (bottom ? 0 : slideTop(t))})">${inner}</g>`;
}
// a card in the top corners slides down from above instead of up from below
function slideTop(t) { const inK = ease(0, 0.55, t), outK = ease(OV_DUR - 0.6, OV_DUR, t); return -((1 - inK) + outK) * (470 + 120) * 2; }
function overlayCard(t) {
  const inK = ease(0, 0.55, t), outK = ease(OV_DUR - 0.6, OV_DUR, t), slide = CORNER[0] === 'b' ? 1 : 0;
  const cw = 640, ch = 470, x = W - cw - 70, y = H - 60 - ch + slide * ((1 - inK) * (ch + 120) + outK * (ch + 120)), tilt = (CORNER[1] === 'r' ? -3 : 3) + (CORNER[1] === 'r' ? 1.5 : -1.5) * inK;
  const drop = ease(LAND - 0.55, LAND, t), hit = t >= LAND;
  const squash = hit ? 1 - 0.07 * Math.exp(-(t - LAND) * 14) * Math.cos((t - LAND) * 40) : 1;
  const sc = (hit ? 1 : 1.8 - 0.8 * drop) * 2.3, rot = -16 + 11 * drop, op = Math.min(1, drop * 1.8);
  const words = ease(LAND + 0.4, LAND + 0.9, t), count = ease(LAND + 0.8, LAND + 1.3, t);
  const scx = x + cw / 2, scy = y + 215;
  const rules = Array.from({ length: 6 }, (_, i) => `<path d="M${x + 40} ${y + 95 + i * 62} H${x + cw - 40}" stroke="#d9cdb2" stroke-width="2" opacity="0.5"/>`).join('');
  return `<g transform="rotate(${tilt} ${x + cw / 2} ${y + ch / 2})">
    <rect x="${x + 10}" y="${y + 16}" width="${cw}" height="${ch}" rx="24" fill="#2a1d10" opacity="0.22"/>
    <rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="24" fill="#fbf6ea" stroke="#d4c6a6" stroke-width="3"/>${rules}
    <text x="${x + cw / 2}" y="${y + 60}" text-anchor="middle" font-family="Fraunces" font-size="26" fill="${C.deep}" opacity="0.8" letter-spacing="2">Sunny Stories passport</text>
    <circle cx="${scx}" cy="${scy}" r="${56 * 2.3 + 10}" fill="none" stroke="#cdbf9f" stroke-width="3" stroke-dasharray="8 10" opacity="${1 - ease(LAND - 0.05, LAND + 0.1, t)}"/>
    <g transform="translate(${scx} ${scy}) rotate(${rot}) scale(${sc * squash} ${sc / squash}) translate(-60 -60)" opacity="${op}">${stamp()}</g>
    <text x="${x + cw / 2}" y="${y + ch - 70}" text-anchor="middle" font-family="Fraunces" font-size="46" fill="${C.ink}" opacity="${words}">${E(PLACE)}</text>
    <text x="${x + cw / 2}" y="${y + ch - 26}" text-anchor="middle" font-family="Fraunces" font-size="28" fill="${C.ocean}" opacity="${count}">Stamp ${N} of 52</text></g>`;
}
if (kind === 'stamp-overlay') {
  const ffo = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'png', '-pix_fmt', 'rgba', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const wo = (b) => new Promise((r) => (ffo.stdin.write(b) ? r() : ffo.stdin.once('drain', r)));
  for (let f = 0; f < OV_DUR * FPS; f++) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${TEX}</defs>${overlayFrame(f / FPS)}</svg>`;
    await wo(new Resvg(svg, { background: 'rgba(0,0,0,0)', font: { fontFiles: [fontFile, hand].filter(Boolean), loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());
  }
  ffo.stdin.end(); await new Promise((r) => ffo.on('close', r));
  console.log('done', out); process.exit(0);
}

const DUR = kind === 'stamp' ? 5.5 : kind === 'notebook' ? Math.max(6.5, WRITE_FROM + WRITE_FOR + 2.4) : 8;
// sound: a soft thunk for the stamp; a pencil-on-paper hiss while the line draws, and a pop for the "?"
const audio = kind === 'notebook'
  ? `anoisesrc=d=${WRITE_FOR.toFixed(2)}:c=pink:a=0.05:s=44100,bandpass=f=3800:w=2200,volume='0.6+0.4*sin(2*PI*5.5*t)':eval=frame,afade=t=in:d=0.1,afade=t=out:st=${(WRITE_FOR - 0.2).toFixed(2)}:d=0.2,adelay=${WRITE_FROM * 1000}|${WRITE_FROM * 1000},apad=whole_dur=${DUR}`
  : kind === 'stamp'
  ? `aevalsrc='0.9*sin(2*PI*70*t)*exp(-14*t)+0.5*sin(2*PI*140*t)*exp(-22*t)':d=0.6:s=44100,adelay=950|950,apad=whole_dur=${DUR}`
  : `anoisesrc=d=2:c=pink:a=0.06:s=44100,bandpass=f=3200:w=1800,afade=t=in:d=0.2,afade=t=out:st=1.7:d=0.3,adelay=3800|3800,apad=whole_dur=${DUR}[n];aevalsrc='0.5*sin(2*PI*660*t)*exp(-18*t)':d=0.4:s=44100,adelay=5650|5650,apad=whole_dur=${DUR}[p];[n][p]amix=inputs=2:normalize=0`;
const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
  '-filter_complex', `[0]format=yuv420p,fade=t=in:d=0.3,fade=t=out:st=${DUR - 0.4}:d=0.4[v];${audio},aformat=channel_layouts=stereo,volume=0.9[a]`,
  '-map', '[v]', '-map', '[a]', '-t', String(DUR), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
for (let f = 0; f < DUR * FPS; f++) {
  const t = f / FPS;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${TEX}</defs>${kind === 'stamp' ? stampFrame(t) : kind === 'notebook' ? notebookFrame(t) : mapFrame(t)}</svg>`;
  await write(new Resvg(svg, { font: { fontFiles: [fontFile, hand].filter(Boolean), loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log('done', out);
if (process.env.STILLS) for (const s of process.env.STILLS.split(',')) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', s, '-i', out, '-frames:v', '1', '-vf', 'scale=960:-1', `${out}.${s}.png`]);
