// Renders one episode scene with the cut-paper cast: the painted place (images[id].bg), the scene's voice track,
// mouths driven by each speaker's own lines, and gestures from the stage plan below.
//   SITE=https://sunnystories.co ADMIN_KEY=… N=1 SCENE=s3 FFMPEG=… node scripts/puppet-scene.mjs out.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as P from './puppets.mjs';

import { planScene, FPS, W, H } from './scene-core.mjs';
// fonts for words on screen (scene-core word cards): Fraunces and Ruby's hand
const here = dirname(fileURLToPath(import.meta.url));
const FONTS = { font: { fontFiles: ['fraunces-700.ttf', 'patrick-hand-400.ttf'].flatMap((f) => [join(here, '../content/fonts', f), join(here, f)]).filter(existsSync), loadSystemFonts: false, defaultFontFamily: 'Fraunces' } };

const { SITE = 'https://sunnystories.co', ADMIN_KEY, N = '1', SCENE = 's3', FFMPEG = 'ffmpeg' } = process.env;
const out = process.argv[2] || `scene-${SCENE}.mp4`;
// every scene works in its own folder (18 Dec: two renders sharing /tmp swapped one scene's voice track into another)
const T = process.env.PS_TMP || `/tmp/ps-${SCENE}`; mkdirSync(T, { recursive: true });
const api = async (path, body) => (await fetch(`${SITE}/api/episode${path}`, body ? { method: 'POST', headers: { 'x-admin-key': ADMIN_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { 'x-admin-key': ADMIN_KEY } })).json();
// LOCAL=ep.json uses a saved episode (with local bg/voice paths in images[id].bg / audio.scenes[id].url) — for previews
const ep = process.env.LOCAL ? JSON.parse(readFileSync(process.env.LOCAL, 'utf8')) : await api(`?n=${N}`);
const img = ep.images[SCENE], voice = ep.audio.scenes[SCENE];
const dl = async (url, f) => writeFileSync(f, Buffer.from(await (await fetch(url)).arrayBuffer()));
if (process.env.PART === undefined) { // render parts reuse the parent's downloads
  if (process.env.LOCAL) { execFileSync('cp', [img.bg, `${T}/bg.jpg`]); execFileSync('cp', [voice.url, `${T}/voice.mp3`]); }
  else { await dl(img.bg, `${T}/bg.jpg`); await dl(voice.url, `${T}/voice.mp3`); }
}
const { shots, camAt, compose, sounds, DUR } = planScene({ ep, sceneId: SCENE, ffmpeg: FFMPEG, voiceFile: `${T}/voice.mp3`, durOverride: Number(process.env.MAXDUR) || 0, log: process.env.PART === undefined });

// the place: sharp, and a softened copy that shows through on close shots (like a real lens)
if (process.env.PART === undefined) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', `${T}/bg.jpg`, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '3', `${T}/bg_s.jpg`]);
  // flat cut-paper places (Jeff, 18 Dec) stay crisp on close shots, like the cast: a cartoon, not a lens
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', `${T}/bg_s.jpg`, '-vf', `gblur=sigma=${img.look ? 1.2 : 7}`, '-q:v', '4', `${T}/bg_b.jpg`]);
}
const BG_S = `data:image/jpeg;base64,${readFileSync(`${T}/bg_s.jpg`).toString('base64')}`;
const BG_B = `data:image/jpeg;base64,${readFileSync(`${T}/bg_b.jpg`).toString('base64')}`;
const BG = { sharp: BG_S, soft: BG_B };

if (process.env.BOARD) { // storyboard: one still per camera shot, a little way into it (walk-ons and gestures under way)
  const list = shots.map((sh, i) => ({ i, kind: sh.kind, t: +(sh.from + Math.min(1.2, (sh.to - sh.from) / 2)).toFixed(2) }));
  process.env.STILLS = list.map((x) => x.t).join(',');
  writeFileSync(`${out}.board.json`, JSON.stringify(list));
}
if (process.env.STILLS) {
  for (const ts of process.env.STILLS.split(',')) {
    const t = Number(ts), c = camAt(t);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${compose(t, Math.round(t * FPS), c, BG, { blend: true })}</svg>`;
    writeFileSync(`${out}.${ts}.png`, new Resvg(svg, { fitTo: { mode: 'width', value: 960 }, ...FONTS }).render().asPng());
  }
  process.exit(0);
}
// Frames are split across the machine's cores (each part renders its own range to a silent chunk), then joined with
// the voice. The paper texture is one grain over the whole frame (per-part texture is too slow on close shots).
const total = Math.ceil(DUR * FPS);
const PARTS = Number(process.env.PARTS || os.cpus().length), PART = process.env.PART;
function svgAt(f) {
  const t = f / FPS, c = camAt(t);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${compose(t, f, c, BG).replace(/ filter="url\(#paper\)"/g, '')}</svg>`;
}
if (PART !== undefined) {
  const k = Number(PART), a = Math.floor((total * k) / PARTS), b = Math.floor((total * (k + 1)) / PARTS);
  // DRAFT=1 (for checking notes, ~4× faster): frames drawn at half size and every other frame held for two, scaled
  // back to full size so the rest of the pipeline is unchanged. Final cuts never use it.
  const DRAFT = !!process.env.DRAFT;
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', DRAFT ? `scale=${W}:${H}:flags=bilinear,format=yuv420p` : 'format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19', `${T}/part-${k}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const write = (buf) => new Promise((r) => (ff.stdin.write(buf) ? r() : ff.stdin.once('drain', r)));
  let held = null;
  for (let f = a; f < b; f++) {
    if (DRAFT && held && f % 2 === 1) { await write(held); continue; }
    const png = new Resvg(svgAt(f), DRAFT ? { fitTo: { mode: 'width', value: W / 2 }, ...FONTS } : FONTS).render().asPng();
    held = png; await write(png);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  process.exit(0);
}
const t0 = Date.now();
await Promise.all(Array.from({ length: PARTS }, (_, k) => new Promise((res, rej) => {
  const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), out], { env: { ...process.env, PART: String(k), PARTS: String(PARTS) }, stdio: ['ignore', 'ignore', 'inherit'] });
  ch.on('close', (code) => (code === 0 ? res() : rej(new Error(`part ${k} failed`))));
})));
console.log('frames rendered in', Math.round((Date.now() - t0) / 1000), 's');
writeFileSync(`${T}/parts.txt`, Array.from({ length: PARTS }, (_, k) => `file '${T}/part-${k}.mp4'`).join('\n'));
// the place's own sound (made in code, scripts/sound.mjs) and footsteps, well under the voices
const { ambienceWav } = await import('./sound.mjs');
writeFileSync(`${T}/amb.wav`, ambienceWav(sounds.env, DUR + 0.5, sounds.steps, sounds.wind || 0));
// the bed's level follows the camera (scene-core sounds.perspective), easing 0.4 s into each cut
const persp = sounds.perspective || [[0, 1]];
const perspExpr = persp.reduce((acc, [from, g], i) => // the latest cut is checked first (outermost if)
   { const prev = i ? persp[i - 1][1] : g; return `if(gte(t,${from.toFixed(2)}),${prev.toFixed(3)}+(${(g - prev).toFixed(3)})*min(1,(t-${from.toFixed(2)})/0.4),${acc})`; }, persp[0][1].toFixed(3));
const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(execFileSync('bash', ['-c', `"${FFMPEG}" -hide_banner -i ${T}/amb.wav -af ebur128 -f null - 2>&1 | tail -12`], { encoding: 'utf8' }))?.[1]);
const bedGain = Number.isFinite(lufs) && lufs > -90 ? Math.pow(10, (Number(process.env.BED_LUFS || -40) - lufs) / 20) : 1; // the bed at -40 LUFS, as Jeff set it
const { fxWav } = await import('./sound.mjs');
writeFileSync(`${T}/fx.wav`, fxWav(sounds.fx || [], DUR + 0.5)); // action sounds and stings, at their own level under the voices
// listener noises (scene-core sounds.reacts → the season's bank of each character's laughs, oohs and hmms), a little under the voices
const reacts = (sounds.reacts || []).filter((r) => ep.reactions?.[r.who]?.[r.sound]);
if (reacts.length) {
  const files = [];
  for (const [i, r] of reacts.entries()) { const f = `${T}/react-${i}.mp3`; writeFileSync(f, Buffer.from(await (await fetch(ep.reactions[r.who][r.sound])).arrayBuffer())); files.push(f); }
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-t', String(DUR + 0.5), '-i', 'anullsrc=r=48000:cl=stereo', ...files.flatMap((f) => ['-i', f]), '-filter_complex',
    reacts.map((r, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-24:TP=-3${r.max ? `,atrim=0:${r.max},afade=t=out:st=${Math.max(0, r.max - 0.15).toFixed(2)}:d=0.15` : ''},adelay=${Math.round(Math.max(0, r.t) * 1000)}|${Math.round(Math.max(0, r.t) * 1000)}[r${i}]`).join(';') + `;[0:a]${reacts.map((_, i) => `[r${i}]`).join('')}amix=inputs=${reacts.length + 1}:duration=first:normalize=0[a]`,
    '-map', '[a]', `${T}/reacts.wav`]);
} else execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-t', String(DUR + 0.5), '-i', 'anullsrc=r=48000:cl=stereo', `${T}/reacts.wav`]);
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${T}/parts.txt`, '-i', `${T}/voice.mp3`, '-i', `${T}/amb.wav`, '-i', `${T}/fx.wav`, '-i', `${T}/reacts.wav`,
  '-filter_complex', `[2:a]volume=${bedGain.toFixed(3)},volume='${perspExpr}':eval=frame[b];[3:a]volume=${Number(process.env.FX_GAIN || 0.7)}[fx];[1:a][b][fx][4:a]amix=inputs=4:duration=first:normalize=0,aresample=48000,aformat=channel_layouts=stereo[a]`, '-map', '0:v', '-map', '[a]', '-t', String(DUR), '-vf', img.look ? 'format=yuv420p' : 'noise=alls=3:allf=t,format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '22', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]);
console.log('done', out, DUR);
