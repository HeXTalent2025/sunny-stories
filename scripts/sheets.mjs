// Contact sheets of the cast's move bank and the settings' ambience, drawn through the real scene planner
// (so they show exactly what episodes will do).  FFMPEG=… node scripts/sheets.mjs /tmp/out   → moves.png, settings.png
import { Resvg } from '@resvg/resvg-js';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planScene, W, H } from './scene-core.mjs';
import { defs } from './puppets.mjs';
import { prop, PROPS } from './scenery.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || '/tmp/sheets', FF = process.env.FFMPEG || 'ffmpeg';
execFileSync('mkdir', ['-p', OUT]);
const font = [join(here, '../content/fonts/fraunces-700.ttf')].find(existsSync);
const silent = join(OUT, 'silent.mp3');
execFileSync(FF, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '80', silent]);

// a plain two-tone place for each setting (sky over ground)
function place(sky, ground, name) {
  const f = join(OUT, `bg-${name}.jpg`);
  execFileSync(FF, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${sky}:s=${W}x${H}`, '-f', 'lavfi', '-i', `color=c=${ground}:s=${W}x${Math.round(H * 0.38)}`,
    '-filter_complex', `[0][1]overlay=0:${Math.round(H * 0.62)}`, '-frames:v', '1', '-q:v', '3', f]);
  return `data:image/jpeg;base64,${readFileSync(f).toString('base64')}`;
}
function still(ep, sceneId, t, bg, wide) {
  const { compose } = planScene({ ep, sceneId, ffmpeg: FF, voiceFile: silent });
  const c = wide ? { z: 1, cx: W * 0.5, cy: H * 0.5 } : { z: Number(process.env.SHEET_Z || 1.85), cx: W * 0.5, cy: H * 0.72 };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${defs()}</defs>${compose(t, Math.round(t * 25), c, { sharp: bg, soft: bg })}</svg>`;
  return `data:image/png;base64,${Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: 640 } }).render().asPng()).toString('base64')}`;
}
function sheet(file, title, cells, cols) {
  const cw = 640, ch = 360, pad = 24, top = 110, rows = Math.ceil(cells.length / cols);
  const SW = cols * cw + (cols + 1) * pad, SH = top + rows * (ch + 56) + pad;
  const body = cells.map((c, i) => { const x = pad + (i % cols) * (cw + pad), y = top + Math.floor(i / cols) * (ch + 56);
    return `<image href="${c.img}" x="${x}" y="${y}" width="${cw}" height="${ch}"/><rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="14" fill="none" stroke="#d6e6ee" stroke-width="2"/>
      <text x="${x + 4}" y="${y + ch + 36}" font-family="Fraunces" font-size="26" fill="#1a2e3a">${c.label}</text>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><rect width="${SW}" height="${SH}" fill="#f5fbfd"/>
    <text x="${pad}" y="70" font-family="Fraunces" font-size="44" fill="#306ca4">${title}</text>${body}</svg>`;
  writeFileSync(join(OUT, file), new Resvg(svg, { font: { fontFiles: font ? [font] : [], loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng());
}

// ---- the move bank: one line per move, all three doing it where it suits them ----
const MOVES = [['point', 'Point'], ['open', 'Show the place'], ['wave', 'Wave'], ['cheer', 'Cheer'], ['jump', 'Jump'], ['shrug', 'Shrug'], ['think', 'Think'],
  ['wow', 'Wow'], ['laugh', 'Laugh'], ['crouch', 'Crouch to look closer'], ['lookup', 'Look up'], ['lookdown', 'Look down'], ['binoculars', 'Binoculars (Sam)'],
  ['shiver', 'Shiver'], ['nod', 'Nod'], ['write', 'Write (Ruby)'], ['walkto', 'Walk to a new spot'], ['turn', 'Turn round']];
const lines = MOVES.map(() => ({ who: 'narrator', text: 'line' }));
const times = MOVES.map((_, i) => ({ who: 'narrator', start: i * 3 + 0.5, end: i * 3 + 2.5 }));
const cast = { gran: { x: 0.28, facing: 1 }, ruby: { x: 0.5, facing: 1 }, sam: { x: 0.7, facing: -1 } };
const moves = [];
MOVES.forEach(([k], i) => {
  if (k === 'walkto') { moves.push({ who: 'sam', kind: 'walkto', from: i, toX: 0.78 }); return; }
  if (k === 'turn') { moves.push({ who: 'gran', kind: 'turn', from: i, facing: -1 }); return; }
  for (const who of k === 'binoculars' ? ['sam'] : k === 'write' ? ['ruby'] : ['gran', 'ruby', 'sam']) moves.push({ who, kind: k, from: i, to: i });
});
const BEACH = place('0xcfe4ef', '0xead39c', 'beach');
const ep = { script: { scenes: [{ id: 'm', lines }] }, stage: { m: { cast, van: null, mark: 'x', moves, env: 'none' } },
  images: { m: { marks: { x: { found: true, x: 0.5, y: 0.45 } } } }, audio: { scenes: { m: { url: '', seconds: MOVES.length * 3, timings: times } } } };
const cells = MOVES.map(([k, label], i) => {
  // the walk shows mid-stride; the turn after it; everything else at its fullest
  const t = k === 'walkto' ? i * 3 + 1.2 : k === 'turn' ? i * 3 + 1.6 : k === 'jump' || k === 'cheer' ? i * 3 + 1.3 + (Math.PI / 14 - ((i * 3 + 1.3) % (Math.PI / 7))) : i * 3 + 1.4;
  return { img: still(ep, 'm', t, BEACH), label };
});
sheet('moves.png', 'The cast’s moves', cells, 3);

// ---- settings: the same three in each kind of place, with that place's own life ----
const SET = [['beach', 'Beach', '0xcfe4ef', '0xead39c'], ['bush', 'Bush', '0xd8e8d0', '0x9bb36a'], ['rainforest', 'Rainforest', '0xb9d3b0', '0x4f7a3a'],
  ['desert', 'Desert', '0xf3d9b1', '0xd58b4c'], ['snow', 'Snow', '0xdfe8f2', '0xf4f7fa'], ['rain', 'Rain', '0x9fb2c2', '0x7c8f6e'],
  ['night', 'Night', '0x1c2a48', '0x2e3b2a'], ['city', 'City', '0xd9dde3', '0xa9a9a2'], ['lookout', 'Lookout', '0xcfe4ef', '0x8aa066']];
const sc = SET.map(([env, label, sky, ground], i) => {
  const bg = place(sky, ground, env);
  const e = { script: { scenes: [{ id: env, lines: [{ who: 'narrator', text: 'x' }] }] },
    stage: { [env]: { cast: { gran: { x: 0.3, facing: 1 }, ruby: { x: 0.45, facing: 1 }, sam: { x: 0.62, facing: -1 } }, van: null, mark: env === 'beach' ? 'sea' : null, moves: env === 'snow' ? [{ who: 'sam', kind: 'shiver', from: 0, to: 0 }] : [], env } },
    images: { [env]: { marks: env === 'beach' ? { sea: { found: true, x: 0.5, y: 0.5, horizonY: 0.5, shoreY: 0.62 } } : {} } },
    audio: { scenes: { [env]: { url: '', seconds: 20, timings: [{ who: 'narrator', start: 0.5, end: 19 }] } } } };
  return { img: still(e, env, 8.2 + i * 0.4, bg, true), label };
});
sheet('settings.png', 'Settings and their life', sc, 3);
// ---- props for close-ups ----
const pc = PROPS.map((what) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs>${defs()}</defs><rect width="640" height="360" fill="#efe6d2"/>
    <g transform="translate(320 175) scale(0.42)" filter="url(#lift)">${prop(what, 0.8)}</g></svg>`;
  return { img: `data:image/png;base64,${Buffer.from(new Resvg(svg).render().asPng()).toString('base64')}`, label: what[0].toUpperCase() + what.slice(1) };
});
sheet('props.png', 'Close-ups of real things', pc, 5);
console.log('done', OUT);
