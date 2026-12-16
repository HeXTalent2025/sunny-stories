// Renders a Season 1 episode (16:9, 1920×1080) and its YouTube Short (9:16, 1080×1920) with ffmpeg, from the assets
// /api/episode made (scene pictures, scene audio, sound bed, cards), then puts both videos back in Blob.
// Runs anywhere with ffmpeg and network access (a Vercel sandbox, a GitHub Action, a laptop), because a 5-minute
// video takes longer to encode than a Vercel function may run.
//   SITE=https://sunnystories.co ADMIN_KEY=… N=1 node scripts/render-episode.mjs
// Each scene's picture is on screen for exactly that scene's audio, slowly drifting, with a soft fade through paper
// between scenes like a page turning. The sound bed sits well under the voices; the whole mix is levelled to -14 LUFS.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { put } from '@vercel/blob/client';

const SITE = process.env.SITE || 'https://sunnystories.co';
const N = Number(process.env.N || 1);
const KEY = process.env.ADMIN_KEY;
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FPS = 30, TITLE = 4, END = 6, TURN = 0.5, PAPER = '0xf5fbfd', BREATH = 0.6;

const api = async (body) => {
  const r = await fetch(`${SITE}/api/episode`, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify({ n: N, ...body }) : undefined });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};
const run = (args) => new Promise((ok, no) => {
  const p = spawn(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
  p.on('close', (c) => (c ? no(new Error(err)) : ok()));
});
const probe = (f) => new Promise((ok) => {
  const p = spawn(FFMPEG, ['-i', f], { stdio: ['ignore', 'ignore', 'pipe'] });
  let e = ''; p.stderr.on('data', (d) => { e += d; });
  p.on('close', () => { const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(e); ok(m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0); });
});
const get = async (url, file) => { await writeFile(file, Buffer.from(await (await fetch(url)).arrayBuffer())); return file; };

async function still(dir, img, seconds, out, w, h, i, vertical) {
  // Picture slightly larger than the frame, drifting across it; fades through paper at both ends.
  const SW = Math.round(w * 1.12 / 2) * 2, SH = Math.round(h * 1.12 / 2) * 2;
  const dx = vertical ? `(iw-ow)*${i % 2 ? `(1-t/${seconds.toFixed(3)})` : `t/${seconds.toFixed(3)}`}` : `(iw-ow)*${i % 2 ? `(1-t/${seconds.toFixed(3)})` : `t/${seconds.toFixed(3)}`}`;
  const dy = `(ih-oh)*${i % 2 ? '0.4' : '0.6'}`;
  const scale = vertical ? `scale=-2:${SH}` : `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH}`;
  await run(['-loop', '1', '-framerate', String(FPS), '-t', seconds.toFixed(3), '-i', img,
    '-vf', `${scale},crop=${w}:${h}:x='${dx}':y='${dy}',fps=${FPS},setsar=1,format=yuv420p,fade=t=in:st=0:d=${TURN}:color=${PAPER},fade=t=out:st=${(seconds - TURN).toFixed(3)}:d=${TURN}:color=${PAPER}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', out]);
}

async function build(dir, parts, w, h, bedFile, name, vertical) {
  // parts: [{ img, audio|null, seconds }]
  const clips = [], auds = [];
  for (let i = 0; i < parts.length; i++) {
    const v = join(dir, `${name}-v${i}.mp4`);
    await still(dir, parts[i].img, parts[i].seconds, v, w, h, i, vertical && !parts[i].card);
    clips.push(v);
    const a = join(dir, `${name}-a${i}.wav`);
    if (parts[i].audio) await run(['-i', parts[i].audio, '-af', `adelay=${Math.round(BREATH * 500)}|${Math.round(BREATH * 500)},apad,atrim=0:${parts[i].seconds.toFixed(3)},aresample=48000`, '-ac', '2', a]);
    else await run(['-f', 'lavfi', '-t', parts[i].seconds.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo', a]);
    auds.push(a);
  }
  await writeFile(join(dir, `${name}-v.txt`), clips.map((c) => `file '${c}'`).join('\n'));
  await writeFile(join(dir, `${name}-a.txt`), auds.map((c) => `file '${c}'`).join('\n'));
  const total = parts.reduce((t, p) => t + p.seconds, 0);
  const out = join(dir, `${name}.mp4`);
  const args = ['-f', 'concat', '-safe', '0', '-i', join(dir, `${name}-v.txt`), '-f', 'concat', '-safe', '0', '-i', join(dir, `${name}-a.txt`)];
  let fc = '[1:a]aresample=48000[voice]';
  if (bedFile) {
    args.push('-stream_loop', '-1', '-i', bedFile);
    fc += `;[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=${ep.audio.bedLufs ? 1 : 0.12},afade=t=in:d=2,afade=t=out:st=${(total - 3).toFixed(2)}:d=3[bed];[voice][bed]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`;
  } else fc += ';[voice]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]';
  args.push('-filter_complex', fc, '-map', '0:v', '-map', '[a]', '-t', total.toFixed(3), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out);
  await run(args);
  return { file: out, seconds: total };
}

async function upload(file, name) {
  const { token } = await api({ action: 'uploadToken', name });
  const b = await put(`episodes/${N}/${name}`, await readFile(file), { access: 'public', token, contentType: 'video/mp4', multipart: true });
  return b.url;
}

const ep = await api();
if (!ep.script || !ep.audio || !ep.images || !ep.cards) throw new Error('Episode not ready: needs script, audio, images and cards');
const dir = await mkdtemp(join(tmpdir(), `ep${N}-`));
// The sound bed: ElevenLabs' ambience when the API key can make it, otherwise soft surf made here (filtered brown
// noise swelling every few seconds like small waves on sand).
let bed = ep.audio.bed ? await get(ep.audio.bed, join(dir, 'bed.mp3')) : null;
if (!bed) {
  bed = join(dir, 'bed.wav');
  await run(['-f', 'lavfi', '-i', 'anoisesrc=d=40:c=brown:a=0.5:r=48000', '-af', "highpass=f=90,lowpass=f=900,volume='0.35+0.3*pow(sin(PI*t/6.5),4)':eval=frame,afade=t=in:d=1,afade=t=out:st=38:d=2", '-ac', '2', bed]);
}
const scenes = [];
for (const s of ep.script.scenes) {
  const img = await get(ep.images[s.id].url, join(dir, `${s.id}.jpg`));
  const audio = await get(ep.audio.scenes[s.id].url, join(dir, `${s.id}.mp3`));
  scenes.push({ id: s.id, img, audio, seconds: (await probe(audio)) + BREATH });
}
const title = await get(ep.cards.title, join(dir, 'title.png'));
const end = await get(ep.cards.end, join(dir, 'end.png'));
const endShort = await get(ep.cards.endShort, join(dir, 'end-short.png'));

const main = await build(dir, [{ img: title, seconds: TITLE, card: true }, ...scenes, { img: end, seconds: END, card: true }], 1920, 1080, bed, 'main', false);
console.log('main', main.seconds.toFixed(1), 's', ((await stat(main.file)).size / 1e6).toFixed(1), 'MB');
const shortIds = ep.script.short?.length ? ep.script.short : [ep.script.scenes[0].id];
const short = await build(dir, [...scenes.filter((s) => shortIds.includes(s.id)), { img: endShort, seconds: 3, card: true }], 1080, 1920, bed, 'short', true);
console.log('short', short.seconds.toFixed(1), 's');
if (process.env.NO_UPLOAD) { console.log(dir); process.exit(0); }
const mainUrl = await upload(main.file, 'episode.mp4');
await api({ action: 'saveVideo', kind: 'main', url: mainUrl, seconds: main.seconds });
const shortUrl = await upload(short.file, 'short.mp4');
await api({ action: 'saveVideo', kind: 'short', url: shortUrl, seconds: short.seconds });
console.log(JSON.stringify({ mainUrl, shortUrl }));
