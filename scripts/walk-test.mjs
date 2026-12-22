// Walk test (23 Dec 2026): one locked wide shot on a real place, the cast walking in, crossing, turning and walking off,
// so the walk can be judged on its own. CORE=dir with scene-core.mjs (to compare an older walk); BG=place picture.
//   BG=bg.jpg FFMPEG=ffmpeg [CORE=./old] [STILLS=2,5.5] node scripts/walk-test.mjs out.mp4
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { BG, FFMPEG = 'ffmpeg', CORE } = process.env, out = process.argv[2] || 'walk.mp4';
const here = new URL('.', import.meta.url).pathname;
const core = await import(pathToFileURL(`${CORE || here}/scene-core.mjs`).href);
const P = await import(pathToFileURL(`${CORE || here}/puppets.mjs`).href);
const DUR = 16, T = '/tmp/walktest-' + out.replace(/\W/g, '_'); execFileSync('mkdir', ['-p', T]);
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', String(DUR), `${T}/voice.mp3`]);
const line = (who, start) => ({ who, start, end: start + 1, words: [] });
const times = [line('gran', 5), line('ruby', 7), line('sam', 10), line('gran', 13)];
const ep = {
  script: { scenes: [{ id: 'w1', title: 'Walk test', lines: times.map((t) => ({ who: t.who, text: '…' })) }] },
  images: { w1: { bg: BG, look: 'paper' } },
  audio: { scenes: { w1: { url: `${T}/voice.mp3`, seconds: DUR, timings: times } } },
  stage: { w1: { wide: true, env: 'beach', groundY: Number(process.env.GROUNDY) || undefined, size: Number(process.env.SIZE) || undefined, cast: { gran: { x: 0.3, facing: 1 }, ruby: { x: 0.62, facing: -1 }, sam: { x: 0.8, facing: -1 } }, moves: [
    { who: 'gran', kind: 'walkin', fromX: -0.12, at: 0.3, dur: 3.2 },
    { who: 'ruby', kind: 'walkin', fromX: 1.12, at: 1.0, dur: 3.0 },
    { who: 'sam', kind: 'walkin', fromX: 1.14, at: 1.6, dur: 2.4 },
    { who: 'sam', kind: 'turn', from: 0, facing: 1 },
    { who: 'gran', kind: 'walkto', from: 1, toX: 0.48, dur: 3.2 },
    { who: 'sam', kind: 'walkto', from: 1, toX: 0.93, dur: 1.8 },
    { who: 'sam', kind: 'walkto', from: 2, toX: 0.72, dur: 1.8 },
    { who: 'gran', kind: 'turn', from: 2, facing: -1 },
    { who: 'ruby', kind: 'walkout', from: 3, toX: 1.15, dur: 2.6 },
  ] } },
};
const { camAt, compose, sounds, W, H, FPS } = { ...core.planScene({ ep, sceneId: 'w1', ffmpeg: FFMPEG, voiceFile: `${T}/voice.mp3` }), W: core.W, H: core.H, FPS: core.FPS };
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', BG, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '3', `${T}/bg.jpg`]);
const bg = `data:image/jpeg;base64,${readFileSync(`${T}/bg.jpg`).toString('base64')}`, BGS = { sharp: bg, soft: bg };
const svgAt = (t, f) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>${compose(t, f, camAt(t), BGS).replace(/ filter="url\(#paper\)"/g, '')}</svg>`;
if (process.env.STILLS) { for (const s of process.env.STILLS.split(',')) writeFileSync(`${out}.${s}.png`, new Resvg(svgAt(+s, Math.round(+s * FPS)), { fitTo: { mode: 'width', value: 960 } }).render().asPng()); process.exit(0); }
const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', `${T}/v.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = (b) => new Promise((r) => (ff.stdin.write(b) ? r() : ff.stdin.once('drain', r)));
for (let f = 0; f < DUR * FPS; f++) await write(new Resvg(svgAt(f / FPS, f)).render().asPng());
ff.stdin.end(); await new Promise((r) => ff.on('close', r));
const { ambienceWav } = await import(pathToFileURL(`${CORE || here}/sound.mjs`).href);
writeFileSync(`${T}/amb.wav`, ambienceWav(sounds.env, DUR + 0.5, sounds.steps));
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', `${T}/v.mp4`, '-i', `${T}/amb.wav`, '-af', 'volume=6dB', '-c:v', 'copy', '-c:a', 'aac', '-shortest', out]);
console.log('done', out, sounds.steps.length, 'steps');
