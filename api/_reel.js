// Storybook reels: a location's story excerpt as a 9:16 video, made without any filming.
//   3–4 illustrated scenes of the place (fal.ai), each slowly panning like a turned page
//   + the excerpt narrated in the site's voice (ElevenLabs, with word timings)
//   + captions that follow the narration, a soft ambient sound bed (ElevenLabs sound effects)
//   + a branded end card. Also a cover image (first scene + the hook) for Instagram.
// Assets are kept in Vercel Blob as they are made, so a failed render retries without paying for them again.

import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { put } from '@vercel/blob';
import { synthesize } from './_voice.js';

const W = 1080, H = 1920, FPS = 24;
const LEAD = 0.6, TAIL = 1.0, END_CARD = 2.6, TURN = 0.35; // TURN: fade through paper between scenes, like a page turning
const PAPER = '0xf5fbfd';
const C = { deep: '#306ca4', ocean: '#38a2c2', bright: '#40dbe1', terracotta: '#d86e59' };

export const STYLE = 'soft watercolour and gouache children\'s picture-book illustration, gentle warm light, calm ocean blues with terracotta accents, textured paper grain, painterly, whimsical but true to the real place, vertical composition, no text, no letters, no words, no signs, no logos, no watermark';

// ---------- fonts and text pictures ----------
const fontFile = (name) => readFile(new URL(`../content/fonts/${name}.woff`, import.meta.url));
let FONTS;
const fonts = () => (FONTS ||= Promise.all([fontFile('fraunces-latin-700-normal'), fontFile('plus-jakarta-sans-latin-600-normal')])
  .then(([fr, js]) => [{ name: 'Fraunces', data: fr, weight: 700, style: 'normal' }, { name: 'Jakarta', data: js, weight: 600, style: 'normal' }]));
const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== false && c !== undefined) } });
const clean = (t) => String(t || '').replace(/[←-⇿]/g, '—').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s{2,}/g, ' ').trim();
async function png(el, w = W, ht = H) {
  const svg = await satori(el, { width: w, height: ht, fonts: await fonts() });
  return new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng();
}

/** The closing frame. */
export function endCardPng(loc) {
  return png(h('div', { width: W, height: H, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: `linear-gradient(160deg, #1a4a78 0%, ${C.deep} 55%, ${C.ocean} 100%)`, color: '#fff', padding: 90, boxSizing: 'border-box', textAlign: 'center' },
    h('div', { fontFamily: 'Fraunces', fontSize: 96 }, 'Sunny ', h('span', { color: C.bright, marginLeft: 22 }, 'Stories')),
    h('div', { fontFamily: 'Fraunces', fontSize: 64, lineHeight: 1.2, marginTop: 70, maxWidth: 860, justifyContent: 'center' }, `A story set at ${clean(loc.name)}, starring your child.`),
    h('div', { fontFamily: 'Jakarta', fontSize: 44, marginTop: 60, color: 'rgba(255,255,255,0.85)' }, 'Narrated, personalised, yours to keep'),
    h('div', { fontFamily: 'Jakarta', fontSize: 52, marginTop: 90, color: C.bright }, 'sunnystories.co')));
}

/** Instagram cover: the first scene with the hook over it. */
export function coverPng(sceneBytes, hook, loc) {
  const src = `data:image/jpeg;base64,${Buffer.from(sceneBytes).toString('base64')}`;
  return png(h('div', { width: W, height: H, position: 'relative' },
    { type: 'img', props: { src, width: W, height: H, style: { position: 'absolute', top: 0, left: 0, width: W, height: H, objectFit: 'cover' } } },
    h('div', { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1000, background: 'linear-gradient(180deg, rgba(16,40,60,0) 0%, rgba(16,40,60,0.85) 70%)' }),
    h('div', { position: 'absolute', left: 80, right: 80, bottom: 230, flexDirection: 'column', color: '#fff' },
      h('div', { fontFamily: 'Jakarta', fontSize: 38, color: C.bright, marginBottom: 26 }, clean(loc.name)),
      h('div', { fontFamily: 'Fraunces', fontSize: 92, lineHeight: 1.08 }, clean(hook))),
    h('div', { position: 'absolute', left: 80, bottom: 120, fontFamily: 'Fraunces', fontSize: 44, color: '#fff' }, 'Sunny ', h('span', { color: C.bright, marginLeft: 12 }, 'Stories'))));
}

// ---------- captions from word timings ----------
/** Groups narrated words into short caption lines (max ~6 words, broken at punctuation). */
export function captionLines(words, offset = 0) {
  const lines = [];
  let cur = [];
  const flush = () => { if (cur.length) lines.push({ text: cur.map((w) => w.word).join(' '), start: cur[0].start + offset, end: cur[cur.length - 1].end + offset }); cur = []; };
  for (const w of words) {
    cur.push(w);
    const len = cur.map((x) => x.word).join(' ').length;
    if (/[.!?…]["”’]?$/.test(w.word) || (/[,;:—]["”’]?$/.test(w.word) && cur.length >= 3) || cur.length >= 6 || len > 34) flush();
  }
  flush();
  // Each line stays up until the next one starts (no flicker between lines).
  for (let i = 0; i < lines.length - 1; i++) lines[i].end = Math.max(lines[i].end, lines[i + 1].start);
  return lines;
}

// ---------- outside services ----------
export async function falImage(prompt) {
  const r = await fetch('https://fal.run/fal-ai/flux/dev', {
    method: 'POST',
    headers: { Authorization: `Key ${process.env.FAL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: `${prompt}. ${STYLE}`, image_size: { width: 1088, height: 1920 }, num_inference_steps: 28, guidance_scale: 3.5, num_images: 1, enable_safety_checker: true, output_format: 'jpeg' }),
  });
  if (!r.ok) throw new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  const url = d.images?.[0]?.url;
  if (!url) throw new Error('fal returned no image');
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

export async function ambience(prompt, seconds) {
  const r = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `${prompt}, gentle ambient background, no music, no voices`, duration_seconds: Math.min(22, Math.max(5, seconds)), prompt_influence: 0.4 }),
  });
  if (!r.ok) throw new Error(`ElevenLabs sound ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Claude writes the scenes and the sound bed for a location's excerpt. */
export async function writeStoryboard(loc, pack) {
  const prompt = `You storyboard 30-second Instagram reels for Sunny Stories, personalised Australian audio stories for kids. The reel is a narrated story excerpt over illustrated picture-book scenes.

PLACE: ${loc.name} — ${loc.area}
FACTS: ${loc.desc}
EXCERPT (narrated): ${pack.excerpt?.text}

Return JSON only:
{
  "scenes": ["3 or 4 illustration prompts in the order the excerpt unfolds. Each describes one wide picture-book scene of this real place (landscape, light, animals, landmarks from the facts) with, where it fits, a small child seen from behind or far away — never a close-up face. Concrete visual detail, 25–45 words, no style words, no text or signs."],
  "ambience": "the place's background sound in under 12 words, e.g. 'gentle waves on sand, distant gulls, soft breeze'"
}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 1200, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error(`Anthropic ${r.status}`);
  const text = (await r.json()).content?.[0]?.text || '';
  const sb = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  sb.scenes = (sb.scenes || []).filter(Boolean).slice(0, 4);
  if (sb.scenes.length < 3) throw new Error('Storyboard needs at least 3 scenes');
  return sb;
}

// ---------- video ----------
function ffmpegPath() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}
function run(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-1200)}`))));
  });
}

const assTime = (t) => { const cs = Math.max(0, Math.round(t * 100)); const hh = Math.floor(cs / 360000), mm = Math.floor(cs / 6000) % 60, ss = Math.floor(cs / 100) % 60; return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`; };
/** Caption lines as an ASS subtitle script: white Fraunces on a soft deep-blue box, lower third, centred. */
export function assFile(lines) {
  const esc = (t) => clean(t).replace(/[{}]/g, '').replace(/\\/g, '');
  return ['[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    // BorderStyle 3 = a box behind the text; with libass the box takes OutlineColour (here deep blue at ~62% opacity).
    'Style: Cap,Fraunces,74,&H00FFFFFF,&H00FFFFFF,&H603C2810,&H603C2810,-1,0,0,0,100,100,0,0,3,20,0,2,90,90,330,1', '',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...lines.map((l) => `Dialogue: 0,${assTime(l.start)},${assTime(l.end)},Cap,,0,0,0,,${esc(l.text)}`)].join('\n');
}

/**
 * Builds the MP4. scenes: JPEG buffers; audio: narration MP3; words: word timings (seconds from audio start);
 * sfx: optional ambient MP3; endCard: PNG; captions: caption lines { text, start, end } (seconds in the final video).
 */
export async function composeReel({ scenes, audio, words, sfx, endCard, captions }) {
  const dir = await mkdtemp(join(tmpdir(), 'reel-'));
  try {
    const narr = words.length ? words[words.length - 1].end : 20;
    const body = LEAD + narr + TAIL; // scenes run under the narration
    const n = scenes.length;
    const seg = body / n; // each scene's length
    const total = body + END_CARD;

    // Pass 1 — one short clip per scene (panned) and one for the end card, made one at a time to keep memory low.
    const SW = Math.round(W * 1.15 / 2) * 2, SH = Math.round(H * 1.15 / 2) * 2;
    const clip = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', '-threads', '2'];
    for (let i = 0; i < n; i++) {
      await writeFile(join(dir, `s${i}.jpg`), scenes[i]);
      const dx = i % 2 ? `(iw-ow)*(1-t/${seg.toFixed(3)})` : `(iw-ow)*t/${seg.toFixed(3)}`;
      const dy = `(ih-oh)*${i % 2 ? '0.35' : '0.65'}`;
      await run(['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', seg.toFixed(3), '-i', join(dir, `s${i}.jpg`),
        '-vf', `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH},crop=${W}:${H}:x='${dx}':y='${dy}',fps=${FPS},setsar=1,format=yuv420p${i ? `,fade=t=in:st=0:d=${TURN}:color=${PAPER}` : ''},fade=t=out:st=${(seg - TURN).toFixed(3)}:d=${TURN}:color=${PAPER}`,
        ...clip, join(dir, `v${i}.mp4`)]);
    }
    await writeFile(join(dir, 'end.png'), endCard);
    await run(['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', END_CARD.toFixed(3), '-i', join(dir, 'end.png'),
      '-vf', `fps=${FPS},setsar=1,format=yuv420p,fade=t=in:st=0:d=${TURN}:color=${PAPER}`, ...clip, join(dir, 'end.mp4')]);

    // Pass 2 — the clips one after another (a single input, so only one is decoded at a time), captions over them, sound.
    await writeFile(join(dir, 'clips.txt'), [...Array.from({ length: n }, (_, i) => `file 'v${i}.mp4'`), `file 'end.mp4'`].join('\n'));
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'clips.txt')];
    await writeFile(join(dir, 'narr.mp3'), audio);
    const aIdx = 1;
    args.push('-i', join(dir, 'narr.mp3'));
    let sIdx = null;
    if (sfx) { await writeFile(join(dir, 'sfx.mp3'), sfx); sIdx = aIdx + 1; args.push('-stream_loop', '-1', '-i', join(dir, 'sfx.mp3')); }

    // Captions: an ASS subtitle file in the brand serif (libass), timed to the narration.
    await writeFile(join(dir, 'captions.ass'), assFile(captions));
    const fontsDir = new URL('../content/fonts/', import.meta.url).pathname;
    const f = [`[0:v]fps=${FPS},format=yuv420p,subtitles=filename=${join(dir, 'captions.ass')}:fontsdir=${fontsDir}[vout]`];
    f.push(`[${aIdx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(LEAD * 1000)}|${Math.round(LEAD * 1000)},apad[narr]`);
    if (sIdx !== null) {
      f.push(`[${sIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.16,afade=t=in:d=1.2,afade=t=out:st=${(total - 2).toFixed(2)}:d=2[bed]`);
      f.push(`[narr][bed]amix=inputs=2:duration=first:normalize=0,atrim=0:${total.toFixed(3)},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);
    } else {
      // Levelled to -14 LUFS, the loudness Instagram and Facebook play reels at.
      f.push(`[narr]atrim=0:${total.toFixed(3)},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);
    }
    args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]',
      '-t', total.toFixed(3), '-filter_complex_threads', '1', '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level:v', '4.1', '-x264-params', 'rc-lookahead=10:sync-lookahead=0', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-tag:v', 'avc1',
      // Stereo 48kHz AAC, the same shape as video recorded on a phone (single-channel audio played silent on an iPhone).
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-tag:a', 'mp4a', '-movflags', '+faststart', join(dir, 'out.mp4'));
    await run(args);
    return await readFile(join(dir, 'out.mp4'));
  } finally {
    if (!process.env.REEL_KEEP) await rm(dir, { recursive: true, force: true }).catch(() => {});
    else console.log('kept', dir);
  }
}

// ---------- the whole reel ----------
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function keep(path, bytes, type) {
  const b = await put(path, bytes, { access: 'public', contentType: type, addRandomSuffix: false, allowOverwrite: true });
  return b.url;
}
const fetchBytes = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());

/**
 * Makes (or finishes) a location's reel and returns pack.reelVideo { url, cover, seconds, made }.
 * save(patch) stores progress on the pack, so assets already made are reused; voiceCfg is the site's narration voice.
 */
export async function makeReel(loc, pack, save, voiceCfg) {
  const base = `reels/${loc.id}-${slugOf(loc.name)}`;
  const st = pack.storybook || {};
  const notes = [];

  if (!st.scenes) { Object.assign(st, await writeStoryboard(loc, pack)); await save({ storybook: st }); }

  // Illustrations (in parallel), kept as they arrive.
  st.images = st.images || [];
  await Promise.all(st.scenes.map(async (p, i) => {
    if (st.images[i]) return;
    st.images[i] = await keep(`${base}/scene-${i + 1}.jpg`, await falImage(p), 'image/jpeg');
  }));
  await save({ storybook: st });

  // Narration in the site's chosen voice, with word timings (re-made if the voice has changed since).
  const voiceKey = `${voiceCfg.voiceId}:${voiceCfg.model}`;
  if (!st.narration || st.narrationVoice !== voiceKey) {
    const out = await synthesize(pack.excerpt.text, voiceCfg);
    st.narration = await keep(`${base}/narration.mp3`, Buffer.from(out.audioBase64, 'base64'), 'audio/mpeg');
    st.words = out.wordAlignment;
    st.narrationVoice = voiceKey;
    await save({ storybook: st });
  }

  // Sound bed (optional: skipped if the key can't make sound effects).
  if (st.ambience && !st.sfx) {
    try {
      const secs = (st.words.at(-1)?.end || 20) + LEAD + TAIL + END_CARD;
      st.sfx = await keep(`${base}/ambience.mp3`, await ambience(st.ambience, secs), 'audio/mpeg');
      st.sfxError = null;
    } catch (e) { st.sfx = null; st.sfxError = e.message; }
    await save({ storybook: st });
  }
  if (!st.sfx && st.sfxError) notes.push(`No background sound: ${/permission/i.test(st.sfxError) ? 'turn on Sound Effects for the ElevenLabs API key' : st.sfxError}`);

  const [scenes, audio, sfx] = await Promise.all([
    Promise.all(st.images.map(fetchBytes)), fetchBytes(st.narration), st.sfx ? fetchBytes(st.sfx) : null,
  ]);
  const lines = captionLines(st.words, LEAD);
  const captions = lines;
  const mp4 = await composeReel({ scenes, audio, words: st.words, sfx, endCard: await endCardPng(loc), captions });
  const stamp = Date.now();
  const url = await keep(`${base}/reel-${stamp}.mp4`, mp4, 'video/mp4');
  const cover = await keep(`${base}/cover-${stamp}.png`, await coverPng(scenes[0], pack.hook, loc), 'image/png');
  const seconds = Math.round((st.words.at(-1)?.end || 20) + LEAD + TAIL + END_CARD);
  return { storybook: st, reelVideo: { url, cover, seconds, made: stamp, notes } };
}
