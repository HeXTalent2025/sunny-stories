// The little van trip between scenes (Jeff, 18 Dec): Gran's van rolls across a cut-paper coast, left to right,
// in under two seconds, with a soft engine and a whoosh. Made once per episode, used between scenes in different spots.
//   FFMPEG=… node scripts/vanhop.mjs /tmp/vanhop.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import * as P from './puppets.mjs';
import { fxWav } from './sound.mjs';

const { FFMPEG = 'ffmpeg' } = process.env;
const out = process.argv[2] || '/tmp/vanhop.mp4';
const W = 1920, H = 1080, FPS = 25, DUR = 1.8, ROAD = 820;
let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const torn = (y, bottom, step = 36, jit = 9) => { const p = [`0,${bottom}`]; for (let x = 0; x <= W + step; x += step) p.push(`${x},${(y + (rnd() * 2 - 1) * jit).toFixed(1)}`); p.push(`${W},${bottom}`); return 'M' + p.join(' L') + 'Z'; };
const SHADOW = '<filter id="cp" x="-5%" y="-20%" width="110%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="0.6" flood-color="#1a2e3a" flood-opacity="0.18"/></filter>';
// drawn once: sky, a far headland, sand, and the paper sun
const SCENERY = `<rect width="${W}" height="${H}" fill="#bfe6f2"/>
<g filter="url(#cp)"><path d="M1120 ${ROAD - 70} Q1300 ${ROAD - 120} 1440 ${ROAD - 200} Q1600 ${ROAD - 270} 1760 ${ROAD - 190} Q1860 ${ROAD - 150} 1920 ${ROAD - 140} L1920 ${ROAD} L1120 ${ROAD}Z" fill="#7fb07a"/></g>
<g filter="url(#cp)"><path d="${torn(ROAD - 90, ROAD + 40, 48, 7)}" fill="#38a2c2"/></g>
<g filter="url(#cp)"><path d="${torn(ROAD - 10, H, 40, 10)}" fill="#ebcd84"/></g>
<g filter="url(#cp)"><circle cx="330" cy="230" r="86" fill="#ec9f45"/></g>`;
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const SCALE = 0.42, FROM = -360, TO = W + 360;

const wav = '/tmp/vanhop.wav';
writeFileSync(wav, fxWav([{ t: 0.05, sound: 'engine', dur: 1.7 }, { t: 0.55, sound: 'whoosh' }], DUR));
const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', wav,
  '-filter_complex', `[0]format=yuv420p[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${DUR - 0.3}:d=0.3[a]`,
  '-map', '[v]', '-map', '[a]', '-t', String(DUR), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
for (let f = 0; f < DUR * FPS; f++) {
  const t = f / FPS, k = ease(Math.min(1, t / DUR)), x = FROM + (TO - FROM) * k;
  const roll = (x - FROM) / (78 * SCALE) * (180 / Math.PI); // wheels turn with the distance travelled
  const bob = Math.sin(t * 22) * 2.5;
  const dust = [0.12, 0.24, 0.36].map((d, i) => { const a = Math.max(0, 1 - i * 0.3) * 0.55; return `<circle cx="${x - 260 * SCALE - 30 - i * 46}" cy="${ROAD + 8 - i * 6}" r="${16 + i * 10 + (t * 30) % 8}" fill="#f4ecd5" opacity="${a.toFixed(2)}"/>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}${SHADOW}</defs>${SCENERY}${dust}
    <g transform="translate(0 ${bob.toFixed(1)})">${P.van({ x, y: ROAD + 30, scale: SCALE, facing: 1, roll, t })}</g></svg>`;
  await write(new Resvg(svg).render().asPng());
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log('done', out);
