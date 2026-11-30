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
import { trackFal, trackEleven } from './_costs.js';
import { researchPlace, storyboardFromTruth, placeAnchor, checkImage } from './_truth.js';

const W = 1080, H = 1920, FPS = 30;
const MIN_LEN = 42; // the brief: about 42–45 seconds
const LEAD = 0.6, TAIL = 1.0, END_CARD = 2.6, TURN = 0.35; // TURN: fade through paper between scenes, like a page turning
const PAPER = '0xf5fbfd';
const C = { deep: '#306ca4', ocean: '#38a2c2', bright: '#40dbe1', terracotta: '#d86e59' };

export const STYLE = 'soft watercolour and gouache children\'s picture-book illustration, gentle warm light, colours true to the real place, textured paper grain, painterly, whimsical but geographically accurate to the real place, vertical composition, no text, no letters, no words, no signs, no logos, no watermark';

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

/** Cover with no text: the place's most recognisable view, full frame. */
export function plainCoverPng(bytes) {
  const src = `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
  return png(h('div', { width: W, height: H }, { type: 'img', props: { src, width: W, height: H, style: { width: W, height: H, objectFit: 'cover' } } }));
}

/** Instagram cover with the hook over it (only when text in frames is switched on). */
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
// With a reference photo (Jeff's own, uploaded on /content) the picture is painted over the real view: the shapes of
// the land stay true and only the style changes. Strength ~0.8 keeps the layout; higher would drift from the photo.
export const REF_STRENGTH = 0.72;
export async function falImage(prompt, refUrl, strength = REF_STRENGTH) {
  // The style goes FIRST: the illustrator only reads so much, and a long place description pushed it out (realistic photos).
  const common = { prompt: `Children's picture-book illustration, soft watercolour and gouache, painterly, not a photograph. ${prompt.slice(0, 900)}. ${STYLE}`, guidance_scale: 3.5, num_images: 1, enable_safety_checker: true, output_format: 'jpeg' };
  const body = JSON.stringify(refUrl
    ? { ...common, image_url: refUrl, strength, num_inference_steps: 40 }
    : { ...common, image_size: { width: 1088, height: 1920 }, num_inference_steps: 28 });
  // fal allows 10 pictures at once across the account; several reels drawing together wait their turn.
  let r;
  for (let attempt = 0; ; attempt++) {
    r = await fetch(refUrl ? 'https://fal.run/fal-ai/flux/dev/image-to-image' : 'https://fal.run/fal-ai/flux/dev', {
      method: 'POST', headers: { Authorization: `Key ${process.env.FAL_API_KEY}`, 'Content-Type': 'application/json' }, body,
    });
    if (r.status !== 429 || attempt >= 8) break;
    await new Promise((ok) => setTimeout(ok, 6000 + Math.random() * 6000));
  }
  if (!r.ok) throw new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  await trackFal('content', d.images?.[0]?.width || 1088, d.images?.[0]?.height || 1920);
  const url = d.images?.[0]?.url;
  if (!url) throw new Error('fal returned no image');
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

export async function ambience(prompt, seconds) {
  const r = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `${prompt}, gentle ambient background, no music, no voices`, duration_seconds: Math.min(22, Math.max(5, seconds)), prompt_influence: 0.4 }),
    signal: AbortSignal.timeout(45000), // never let the background sound hold up the video
  });
  if (!r.ok) throw new Error(`ElevenLabs sound ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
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
export async function composeReel({ scenes, audio, words, sfx, endCard, captions, minLen = MIN_LEN, endLen: endCardLen = END_CARD, cuts = null }) {
  const dir = await mkdtemp(join(tmpdir(), 'reel-'));
  const t0 = Date.now(), lap = (m) => console.log(`reel compose ${m} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  try {
    const narr = words.length ? words[words.length - 1].end : 20;
    const endLen = endCard ? endCardLen : 0;
    const body = Math.max(LEAD + narr + TAIL, minLen - endLen); // scenes run under the narration, held to reach ~42s
    const n = scenes.length;
    // cuts: optional scene start times (seconds, first = 0) so pictures change with the words; otherwise equal lengths.
    const starts = cuts?.length === n ? cuts : Array.from({ length: n }, (_, i) => (body / n) * i);
    const segOf = (i) => (i < n - 1 ? starts[i + 1] : body) - starts[i];
    const total = body + endLen;

    // Pass 1 — one short clip per scene (panned) and one for the end card, made one at a time to keep memory low.
    const SW = Math.round(W * 1.15 / 2) * 2, SH = Math.round(H * 1.15 / 2) * 2;
    const clip = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', '-threads', '2'];
    for (let i = 0; i < n; i++) {
      const seg = segOf(i);
      await writeFile(join(dir, `s${i}.jpg`), scenes[i]);
      const dx = i % 2 ? `(iw-ow)*(1-t/${seg.toFixed(3)})` : `(iw-ow)*t/${seg.toFixed(3)}`;
      const dy = `(ih-oh)*${i % 2 ? '0.35' : '0.65'}`;
      await run(['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', seg.toFixed(3), '-i', join(dir, `s${i}.jpg`),
        '-vf', `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH},crop=${W}:${H}:x='${dx}':y='${dy}',fps=${FPS},setsar=1,format=yuv420p${i ? `,fade=t=in:st=0:d=${TURN}:color=${PAPER}` : ''},fade=t=out:st=${(seg - TURN).toFixed(3)}:d=${TURN}:color=${PAPER}`,
        ...clip, join(dir, `v${i}.mp4`)]);
    }
    if (endCard) await writeFile(join(dir, 'end.png'), endCard);
    if (endCard) await run(['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', endCardLen.toFixed(3), '-i', join(dir, 'end.png'),
      '-vf', `fps=${FPS},setsar=1,format=yuv420p,fade=t=in:st=0:d=${TURN}:color=${PAPER}`, ...clip, join(dir, 'end.mp4')]);

    // Pass 2 — the clips one after another (a single input, so only one is decoded at a time), captions over them, sound.
    await writeFile(join(dir, 'clips.txt'), [...Array.from({ length: n }, (_, i) => `file 'v${i}.mp4'`), ...(endCard ? [`file 'end.mp4'`] : [])].join('\n'));
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'clips.txt')];
    await writeFile(join(dir, 'narr.mp3'), audio);
    const aIdx = 1;
    args.push('-i', join(dir, 'narr.mp3'));
    let sIdx = null;
    if (sfx) { await writeFile(join(dir, 'sfx.mp3'), sfx); sIdx = aIdx + 1; args.push('-stream_loop', '-1', '-i', join(dir, 'sfx.mp3')); }

    // Captions: an ASS subtitle file in the brand serif (libass), timed to the narration.
    let subs = '';
    if (captions?.length) {
      await writeFile(join(dir, 'captions.ass'), assFile(captions));
      subs = `,subtitles=filename=${join(dir, 'captions.ass')}:fontsdir=${new URL('../content/fonts/', import.meta.url).pathname}`;
    }
    const f = [`[0:v]fps=${FPS},format=yuv420p${subs}[vout]`];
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
    lap('pass1 done');
    await run(args);
    lap('pass2 done');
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
const fetchBytes = async (url) => Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(60000) })).arrayBuffer());

const IMG_TRIES = 3;
// Botanical names the illustrator gets wrong (scribbly gums drawn as birches) → what they look like.
const plainPlants = (p) => String(p)
  .replace(/scribbly[- ]gums?|blue gums?|spotted gums?|ironbarks?|stringybarks?|blackbutts?|bloodwoods?|eucalypts?\b/gi, 'eucalyptus gum trees with drooping grey-green leaves')
  .replace(/paperbarks?|melaleucas?/gi, 'Australian paperbark trees with thick cream papery bark')
  .replace(/she-?oaks?|casuarinas?/gi, 'casuarina trees with fine drooping needle-like grey-green foliage')
  .replace(/piccabeen palms?/gi, 'slender rainforest palms');

/** Draws one picture, checks it against the truth sheet, redraws until it passes (or tries run out). */
async function drawChecked(prompt, truth, path, prev, ref) {
  const tries = [];
  let refBytes = null;
  for (let t = 0; t < IMG_TRIES; t++) {
    // The illustrator has no "don't" — naming a mistake ("no snow") tends to draw it — so a redraw just restates the place more firmly.
    const fix = tries.length ? ' Show only what is described, exactly as it really looks at this place.' : '';
    // From a photo, paint the photo (not the storyboard's imagined scene), so nothing is invented on top of it.
    const ask = ref ? `A gentle picture-book painting of this exact view at ${truth.place}, keeping every landform, the skyline, the trees and the real colours just as they are${fix}`
      : `${plainPlants(prompt)} ${placeAnchor(truth)}${fix}`;
    // Each redraw from a photo stays closer to it (0.72 → 0.62 → 0.52), so drifting shapes come back.
    const bytes = await falImage(ask, ref, REF_STRENGTH - 0.1 * t);
    refBytes = ref && !refBytes ? await fetchBytes(ref) : refBytes;
    const check = await checkImage(bytes, truth, prompt, refBytes).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] }));
    tries.push(check);
    if (check.pass || t === IMG_TRIES - 1) {
      const url = await keep(path.replace(/\.jpg$/, `-${Date.now()}.jpg`), bytes, 'image/jpeg');
      return { url, pass: check.pass, problems: check.problems, tries: tries.length + (prev?.tries || 0), fromPhoto: Boolean(ref) };
    }
  }
}

/**
 * A reel is made in steps (each under Vercel's 5-minute limit), so Jeff can check the place before anything is drawn:
 *   truth  → research the real place and write the Place Truth Sheet (Jeff checks / corrects / approves it on /content)
 *   images → storyboard from the approved sheet, draw each scene + the cover, check every picture, redraw failures
 *   video  → narration, sound, MP4 (1080×1920, 30 fps, ~42–45s), cover
 * save(patch) stores progress on the pack; voiceCfg is the site's narration voice.
 */
export { keep as keepBlob, slugOf, png as renderPng, h as el, fetchBytes, LEAD, TAIL };

/** What the one-tap "Make reel" still has to do for this pack (null = the reel is up to date). */
export function nextAutoStep(pack, job = {}) {
  const st = pack.storybook || {};
  if (!st.truth) return 'truth';
  const pics = [...(st.pics || []), st.coverPic];
  if (!st.scenes || !st.pics?.length || pics.some((p) => !p)) return 'images';
  if (job.redrawAll && !(job.imagesRuns >= 1)) return 'images'; // "New pictures": redraw all once
  if (pics.some((p) => !p.pass) && !(job.imagesRuns >= 1)) return 'images';
  if (!pack.reelVideo || !st.picsAt || pack.reelVideo.made < st.picsAt) return 'video';
  if (st.narrationText && st.narrationText !== pack.excerpt?.text) return 'video'; // the words changed
  return null;
}

export async function reelStep(step, loc, pack, save, voiceCfg, opts = {}) {
  const base = `reels/${loc.id}-${slugOf(loc.name)}`;
  const st = pack.storybook || {};

  if (step === 'truth') {
    const keepEdits = st.truth?.edited && !opts.fresh;
    if (!keepEdits) st.truth = await researchPlace(loc);
    st.truthApproved = false;
    st.scenes = null; st.cover = null; st.pics = null; st.coverPic = null; st.refs = []; st.coverRef = null; // pictures follow the sheet, so they start again
    await save({ storybook: st });
    return { storybook: st };
  }

  if (step === 'images') {
    if (!st.truth || !st.truthApproved) throw new Error('Approve the Place Truth Sheet first');
    if (!st.scenes || opts.freshStoryboard) {
      Object.assign(st, await storyboardFromTruth(loc, pack, st.truth));
      st.pics = []; st.coverPic = null; st.refs = []; st.coverRef = null; st.sfx = null; st.sfxError = null;
      await save({ storybook: st });
    }
    st.pics = st.pics || [];
    const redo = (p) => !p || !p.pass || opts.redrawAll;
    let drew = false;
    await Promise.all([
      ...st.scenes.map(async (prompt, i) => { if (redo(st.pics[i])) drew = true, st.pics[i] = await drawChecked(prompt, st.truth, `${base}/scene-${i + 1}.jpg`, st.pics[i], st.refs?.[i]); }),
      (async () => { if (redo(st.coverPic)) drew = true, st.coverPic = await drawChecked(st.cover, st.truth, `${base}/cover-art.jpg`, st.coverPic, st.coverRef); })(),
    ]);
    st.images = st.pics.map((p) => p.url);
    if (drew) st.picsAt = Date.now();
    await save({ storybook: st });
    return { storybook: st };
  }

  if (step === 'video') {
    const v0 = Date.now(), vlap = (m) => console.log(`reel video ${loc.name} ${m} ${((Date.now() - v0) / 1000).toFixed(1)}s`);
    const all = [...(st.pics || []), st.coverPic];
    if (!st.pics?.length || all.some((p) => !p)) throw new Error('Draw the pictures first');
    const failing = all.filter((p) => !p.pass);
    if (failing.length && !opts.accept) throw new Error(`${failing.length} picture(s) did not pass the place check — redraw them, or choose "Use anyway"`);
    const notes = [];
    const voiceKey = `${voiceCfg.voiceId}:${voiceCfg.model}`;
    if (!st.narration || st.narrationVoice !== voiceKey || (st.narrationText && st.narrationText !== pack.excerpt.text)) {
      const out = await synthesize(pack.excerpt.text, voiceCfg);
      await trackEleven('content', pack.excerpt.text.length);
      st.narration = await keep(`${base}/narration.mp3`, Buffer.from(out.audioBase64, 'base64'), 'audio/mpeg');
      st.words = out.wordAlignment;
      st.narrationVoice = voiceKey;
      st.narrationText = pack.excerpt.text;
      await save({ storybook: st });
    }
    const narr = st.words.at(-1)?.end || 20;
    const total = (st.withText !== false) ? Math.max(LEAD + narr + TAIL, MIN_LEN - END_CARD) + END_CARD : Math.max(LEAD + narr + TAIL, MIN_LEN);
    vlap('narration ready');
    if (st.ambience && !st.sfx) {
      try { st.sfx = await keep(`${base}/ambience.mp3`, await ambience(st.ambience, total), 'audio/mpeg'); st.sfxError = null; await trackEleven('content', 200); }
      catch (e) { st.sfx = null; st.sfxError = e.message; }
      await save({ storybook: st });
    }
    if (!st.sfx && st.sfxError) notes.push(`No background sound: ${/permission/i.test(st.sfxError) ? 'turn on Sound Effects for the ElevenLabs API key' : st.sfxError}`);
    if (narr + LEAD + TAIL > 45) notes.push(`Runs ${Math.round(narr + LEAD + TAIL)}s — the excerpt is longer than the 42–45s target`);

    vlap('narration+sound ready');
    const [scenes, audio, sfx, coverArt] = await Promise.all([
      Promise.all(st.pics.map((p) => fetchBytes(p.url))), fetchBytes(st.narration), st.sfx ? fetchBytes(st.sfx) : null, fetchBytes(st.coverPic.url),
    ]);
    // Default = the look of the live reels: captions, end card and a headline cover. withText: false = no text in any frame.
    const mp4 = await composeReel({ scenes, audio, words: st.words, sfx,
      endCard: (st.withText !== false) ? await endCardPng(loc) : null, captions: (st.withText !== false) ? captionLines(st.words, LEAD) : null });
    vlap('composed');
    const stamp = Date.now();
    const url = await keep(`${base}/reel-${stamp}.mp4`, mp4, 'video/mp4');
    vlap('uploaded');
    const cover = await keep(`${base}/cover-${stamp}.png`, (st.withText !== false) ? await coverPng(coverArt, pack.hook, loc) : await plainCoverPng(coverArt), 'image/png');
    if (failing.length) notes.push(`${failing.length} picture(s) used without passing the place check`);
    return { storybook: st, reelVideo: { url, cover, seconds: Math.round(total), made: stamp, notes, fps: FPS } };
  }
  throw new Error(`Unknown step ${step}`);
}
