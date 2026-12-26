// The final cut of a puppet episode, and its YouTube Short. Runs where there's time and cores (a Vercel sandbox):
//   SITE=https://sunnystories.co ADMIN_KEY=… N=1 FFMPEG=… node scripts/assemble-episode.mjs
// 1. Every scene Jeff approved on the storyboard is rendered with scripts/puppet-scene.mjs, unless the same scene
//    (same staging, place, voices and renderer) was rendered before: then the saved copy is reused. So a fix to one
//    scene re-renders only that scene. FORCE=s3,s5 re-renders those anyway; ALLOW_UNAPPROVED=1 renders the rest too.
// 2. Title card → scenes (Ruby's notebook after the scene she writes in) → stamp → map to next week → end card,
//    joined with a soft dip through paper, levelled to -14 LUFS (YouTube's loudness), chapters from the scene titles.
// 3. The Short: the script's short scenes, framed for 9:16 over a softened copy of the same picture, with an end card.
// 4. Both go to Blob and back to the episode (saveVideo), and the time taken is logged (renderLog).
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { put } from '@vercel/blob/client';

const here = dirname(fileURLToPath(import.meta.url));
const { SITE = 'https://sunnystories.co', ADMIN_KEY, FFMPEG = 'ffmpeg' } = process.env;
const N = Number(process.env.N || 1), FORCE = (process.env.FORCE || '').split(',').filter(Boolean);
const RENDERER = 'puppets-2026-12-26-in-or-out'; // bump when the renderer changes, so saved scenes are made again
const W = 1920, H = 1080, FPS = 25, PAPER = '0xf5fbfd', DIP = 0.3, MUSIC_DB = Number(process.env.MUSIC_DB || -18);
const api = async (body) => {
  const r = await fetch(`${SITE}/api/episode${body ? '' : `?n=${N}`}`, { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': ADMIN_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify({ n: N, ...body }) : undefined });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};
const sh = (cmd, args, env = {}) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => { err = (err + d).slice(-4000); process.stderr.write(d); });
  p.on('close', (c) => (c ? no(new Error(err)) : ok()));
});
const ff = (args) => sh(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', ...args]);
const dur = (f) => new Promise((ok) => { const p = spawn(FFMPEG, ['-i', f], { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => { e += d; });
  p.on('close', () => { const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(e); ok(m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0); }); });
const get = async (url, f) => { writeFileSync(f, Buffer.from(await (await fetch(url)).arrayBuffer())); return f; };
async function upload(file, name) {
  const { token } = await api({ action: 'uploadToken', name });
  return (await put(`episodes/${N}/${name}`, readFileSync(file), { access: 'public', token, contentType: name.endsWith('.mp4') ? 'video/mp4' : name.endsWith('.srt') ? 'application/x-subrip' : 'application/octet-stream' })).url;
}

const t0 = Date.now();
const ep = await api();
// the hook (Jeff, 18 Dec): a short scene of its own before the theme (Sam's big question to camera), kept out of the story's order
const hook = ep.hook ? ep.script.scenes.find((s) => s.id === ep.hook) : null;
const scenes = ep.script.scenes.filter((s) => s !== hook), seg = ep.brief?.segments || {};
const notApproved = [...(hook ? [hook] : []), ...scenes].filter((s) => !ep.stage?.[s.id]?.ok).map((s) => s.id);
if (notApproved.length && !process.env.ALLOW_UNAPPROVED) throw new Error(`Not approved on the storyboard yet: ${notApproved.join(', ')} (ALLOW_UNAPPROVED=1 to render anyway)`);

// PREVIEW=opening|stamp|ending makes only that part (with the scenes it needs) and saves it for Jeff to watch on the page
const PREVIEW = process.env.PREVIEW || '';
const stampAt = (() => { const t = scenes.findIndex((s) => /stamp/i.test(s.title)); if (t >= 0) return t;
  const l = scenes.map((s, i) => (s.lines.some((x) => /stamp/i.test(x.text)) ? i : -1)).filter((i) => i >= 0); return l.length ? l.at(-1) : scenes.length - 1; })();
// the cold open (Jeff, 18 Dec): a few seconds of the best moment before the theme, {scene, from, to} as line numbers
const cold = !hook && (ep.coldOpen || ep.script.coldOpen) && scenes.find((s) => s.id === (ep.coldOpen || ep.script.coldOpen).scene) ? (ep.coldOpen || ep.script.coldOpen) : null;
// PREVIEW=run:s0,s1,s2 (Jeff, 26 Dec 2026): those scenes through the real final-cut steps (establishing shots, scored music,
// page turns, the sea across the joins, loudness), without the opening, map or end card, saved as one preview
const RUN = PREVIEW.startsWith('run:') ? PREVIEW.slice(4).split(',').map((x) => x.trim()).filter(Boolean) : null;
const one = PREVIEW.startsWith('scene:') ? ep.script.scenes.find((s) => s.id === PREVIEW.slice(6)) : null; // PREVIEW=scene:s9c renders one scene for the page
const needed = RUN ? ep.script.scenes.filter((s) => RUN.includes(s.id)) : one ? [one] : PREVIEW === 'opening' ? [...new Set([scenes[0], ...(hook ? [hook] : []), ...(cold ? [scenes.find((s) => s.id === cold.scene)] : [])])] : PREVIEW === 'stamp' ? [scenes[stampAt]] : PREVIEW === 'ending' ? [scenes.at(-1)] : [...(hook ? [hook] : []), ...scenes];

// 1. scenes
const files = {};
for (const s of needed) {
  const hash = createHash('sha1').update(JSON.stringify([RENDERER, process.env.DRAFT ? 'draft' : '', (({ ok, note, at, ...st }) => st)(ep.stage?.[s.id] || {}), ep.images?.[s.id]?.bg, ep.images?.[s.id]?.marks, ep.audio?.scenes?.[s.id]?.url, ep.audio?.scenes?.[s.id]?.timings])).digest('hex').slice(0, 16);
  const saved = ep.sceneVideos?.[s.id], f = `/tmp/scene-${s.id}.mp4`;
  if (saved?.hash === hash && !FORCE.includes(s.id)) { console.log('reuse', s.id); files[s.id] = await get(saved.url, f); continue; }
  console.log('render', s.id);
  const st = Date.now();
  await sh(process.execPath, [join(here, 'puppet-scene.mjs'), f], { SCENE: s.id, N: String(N) });
  const url = await upload(f, `scene-${s.id}-${hash}.mp4`);
  await api({ action: 'saveSceneVideo', sceneId: s.id, url, hash, seconds: await dur(f) });
  await api({ action: 'renderLog', what: `scene ${s.id}`, seconds: Math.round((Date.now() - st) / 1000), vcpus: os.cpus().length }).catch(() => {});
  files[s.id] = f;
}

// PREVIEW=sounds (Jeff, 17 Dec): every scene rendered with the new action sounds and stings (saved, so the full cut reuses
// them), then a short reel of just the moments where a sound plays, a few seconds around each, scene by scene
if (PREVIEW === 'sounds') {
  const { planScene } = await import('./scene-core.mjs');
  const clips = [];
  for (const s of scenes) {
    const f = files[s.id]; if (!f) continue;
    await ff(['-i', f, '-vn', '-ac', '1', '-ar', '16000', `/tmp/v-${s.id}.wav`]);
    const { sounds } = planScene({ ep, sceneId: s.id, ffmpeg: FFMPEG, voiceFile: `/tmp/v-${s.id}.wav` });
    const D = await dur(f), wins = [];
    for (const c of sounds.fx || []) { const a = Math.max(0, c.t - 2), b = Math.min(D, c.t + 3 + (c.dur && c.sound === 'engine' ? 2 : 0));
      if (wins.length && a <= wins.at(-1)[1] + 0.5) wins.at(-1)[1] = Math.max(wins.at(-1)[1], b); else wins.push([a, b]); }
    let budget = 14;
    for (const [a, b] of wins) { if (budget <= 1) break; const len = Math.min(b - a, budget); budget -= len;
      const out = `/tmp/clip-${clips.length}.mp4`;
      await ff(['-ss', a.toFixed(2), '-t', len.toFixed(2), '-i', f, '-vf', `fps=${FPS},scale=${W}:${H},format=yuv420p,fade=t=in:d=0.2,fade=t=out:st=${(len - 0.25).toFixed(2)}:d=0.25`,
        '-af', `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.15,afade=t=out:st=${(len - 0.25).toFixed(2)}:d=0.25`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', out]);
      clips.push({ out, scene: s.title, at: a, sounds: (sounds.fx || []).filter((c) => c.t >= a && c.t <= a + len).map((c) => c.sound) });
    }
  }
  writeFileSync('/tmp/clips.txt', clips.map((c) => `file '${c.out}'`).join('\n'));
  await ff(['-f', 'concat', '-safe', '0', '-i', '/tmp/clips.txt', '-c', 'copy', '/tmp/sounds.mp4']);
  console.log(clips.map((c) => `${c.scene} @${c.at.toFixed(1)}: ${c.sounds.join(', ')}`).join('\n'));
  const url = await upload('/tmp/sounds.mp4', `preview-sounds-${Date.now().toString(36)}.mp4`);
  await api({ action: 'savePreview', name: 'sounds', url, note: `The new sounds in context: ${clips.length} moments from across the episode, a few seconds around each sound.` });
  console.log('preview', url); process.exit(0);
}

// 2. segments and cards
const segEnv = { N: String(N), PLACE: ep.brief?.place || '', STATE: ep.brief?.state || 'QLD', THEME: seg.theme || 'coast', LON: String(seg.lon ?? 153.12), LAT: String(seg.lat ?? -26.68),
  HINT: seg.hint || 'Somewhere new', NEXT_DLAT: String(seg.nextDLat ?? 0), NEXT_DLON: String(seg.nextDLon ?? 0), NOTE: ep.script.notebook || '' };
// a scene on its own for the page; the stamp scene keeps its passport stamp (Jeff, 26 Dec 2026: "we've lost our cool stamp insert!")
if (one) {
  let f = files[one.id];
  if (one === scenes[stampAt]) f = await stampOver(one, f, '/tmp/stamp-scene.mp4');
  const url = await upload(f, `preview-${one.id}-${Date.now().toString(36)}.mp4`);
  await api({ action: 'savePreview', name: `scene-${one.id}`, url, note: `Scene "${one.title}", rendered on its own${one === scenes[stampAt] ? ', with the stamp' : ''}.` });
  console.log('preview', url); process.exit(0);
}
if (!PREVIEW || PREVIEW === 'ending') await Promise.all(['map'].map((k) => sh(process.execPath, [join(here, 'segments.mjs'), k, `/tmp/seg-${k}.mp4`], segEnv))); // side by side: each is one core
// the theme tune: the sung theme song when one is chosen (Studio > Theme song, Redis season_song; Jeff, 24 Dec 2026),
// else the instrumental theme (Redis season_theme). It carries the opening titles and the play-out at the end.
const themeUrl = ep.song?.chosen || ep.theme?.chosen;
const theme = themeUrl ? await get(themeUrl, '/tmp/theme.mp3') : null;
const themeLen = theme ? await dur(theme) : 0;
// the season's secret letters (claude/secret-verse.md): the end card asks if they spotted this week's, on a paper tag
async function secretTag() {
  const f = '/tmp/secret-tag.png'; if (existsSync(f)) return f;
  const { Resvg } = await import('@resvg/resvg-js');
  const fonts = ['fraunces-700.ttf', 'patrick-hand-400.ttf'].map((x) => [join(here, '../content/fonts', x), join(here, x)]).flat().filter(existsSync);
  const g = (ch, x, r) => `<g transform="translate(${x} 0) rotate(${r})"><text x="0" y="0" text-anchor="middle" font-family="Fraunces" font-size="58" fill="#e8b93a" stroke="#a8761a" stroke-width="2.4" paint-order="stroke">${ch}</text></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g transform="translate(${W / 2} ${H - 92}) rotate(-1.5)">
    <rect x="-470" y="-52" width="940" height="96" rx="20" fill="#2a1d10" opacity="0.14" transform="translate(6 8)"/>
    <rect x="-470" y="-52" width="940" height="96" rx="20" fill="#fffdf6" stroke="#e2d7bf" stroke-width="4"/>
    <g transform="translate(-388 16)">${g('?', 0, -8)}${g('?', 40, 6)}</g>
    <text x="40" y="14" text-anchor="middle" font-family="Patrick Hand" font-size="50" fill="#1a2e3a">Did you spot this week’s secret letters?</text></g></svg>`;
  writeFileSync(f, new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Patrick Hand' } }).render().asPng()); return f;
}
const SECRET = process.env.NO_SECRET ? false : (ep.secret ?? true); // an episode can opt out with ep.secret === false
const card = async (url, seconds, out, music, tag = false) => { await get(url, `${out}.png`);
  if (tag && SECRET) { const t = await secretTag(); await ff(['-i', `${out}.png`, '-i', t, '-filter_complex', `[0:v]scale=${W}:${H}[b];[b][1:v]overlay=0:0`, `${out}-tag.png`]); await ff(['-i', `${out}-tag.png`, `${out}.png`]); }
  const audio = music ? ['-ss', String(music.from), '-t', String(seconds), '-i', theme] : ['-f', 'lavfi', '-t', String(seconds), '-i', 'anullsrc=r=48000:cl=stereo'];
  const af = music ? ['-af', `aresample=48000,aformat=channel_layouts=stereo,volume=-3dB,afade=t=in:d=0.05,afade=t=out:st=${(seconds - (music.tail || 1.2)).toFixed(2)}:d=${music.tail || 1.2}`] : [];
  await ff(['-loop', '1', '-framerate', String(FPS), '-t', String(seconds), '-i', `${out}.png`, ...audio,
    '-vf', `scale=${W}:${H},format=yuv420p`, ...af, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-shortest', out]); return out; };
const outroLen = theme ? Math.min(8, themeLen) : 6;
const title = theme ? null : await card(ep.cards.title, 4, '/tmp/card-title.mp4');
const end = PREVIEW || theme ? null : await card(ep.cards.end, outroLen, '/tmp/card-end.mp4', null, true);

// the opening (Jeff, 17 Dec): the whole theme tune over Ruby's notebook (scripts/opening.mjs), then a dissolve into
// scene 1: its first frame held while the waves come up under the theme's last chord, and the narrator starts after it
const shortPlace = (ep.brief?.place || '').replace(/ (Beach|Bay|Island)$/, '');
const STATES = { QLD: 'Queensland', NSW: 'New South Wales', VIC: 'Victoria', TAS: 'Tasmania', SA: 'South Australia', WA: 'Western Australia', NT: 'Northern Territory', ACT: 'Australian Capital Territory' };
const airLong = ep.brief?.airDate ? new Date(`${ep.brief.airDate}T00:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '') : '';
let intro = null;
if (theme && needed.includes(scenes[0]) && !RUN) {
  await sh(process.execPath, [join(here, 'opening.mjs'), '/tmp/opening.mp4'], { N: String(N), PLACE: shortPlace, STATE_NAME: STATES[ep.brief?.state] || '', DATE: airLong, TITLE: ep.script.title || '',
    THEME: seg.theme || 'coast', LON: String(seg.lon ?? 153.12), LAT: String(seg.lat ?? -26.68), THEME_FILE: theme });
  const OD = await dur('/tmp/opening.mp4'), X = 1.5, LEAD = 2.2;
  const { ambienceWav } = await import('./sound.mjs');
  writeFileSync('/tmp/lead.wav', ambienceWav(ep.stage?.[scenes[0].id]?.env || ep.env || 'beach', LEAD + 0.5, []));
  await ff(['-i', '/tmp/opening.mp4', '-i', files[scenes[0].id], '-i', '/tmp/lead.wav', '-filter_complex',
    `[0:v]format=yuv420p,setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[v0];[1:v]format=yuv420p,tpad=start_mode=clone:start_duration=${LEAD},setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[v1];[v0][v1]xfade=transition=fade:duration=${X}:offset=${(OD - X).toFixed(2)}[v];` +
    `[0:a]aresample=48000,aformat=channel_layouts=stereo[a0];[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=3,afade=t=in:d=0.8,atrim=0:${LEAD + 0.4}[pad];[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(LEAD * 1000)}|${Math.round(LEAD * 1000)}[sa];[pad][sa]amix=inputs=2:duration=longest:normalize=0[a1];[a0][a1]acrossfade=d=${X}:c1=qsin:c2=qsin[a]`,
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/intro.mp4']);
  intro = { f: '/tmp/intro.mp4', title: 'Opening', scene: scenes[0], sceneAt: OD - X + LEAD, chapters: [{ off: 0, title: 'Opening' }, { off: OD - X, title: scenes[0].title }] };
  if (hook) { // the hook scene whole, its last second (van door, engine) dipping through paper into the theme
    const HD = await dur(files[hook.id]);
    await ff(['-i', files[hook.id], '-vf', `fps=${FPS},format=yuv420p,setsar=1,fade=t=out:st=${(HD - 0.35).toFixed(2)}:d=0.35:color=${PAPER}`,
      '-af', `aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${(HD - 0.3).toFixed(2)}:d=0.3`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/hook.mp4']);
    await ff(['-i', '/tmp/hook.mp4', '-i', '/tmp/intro.mp4', '-filter_complex', `[0:v]setsar=1[c];[1:v]fps=${FPS},format=yuv420p,setsar=1[i];[0:a]aresample=48000[ca];[1:a]aresample=48000[ia];[c][ca][i][ia]concat=n=2:v=1:a=1[v][a]`,
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/intro-hook.mp4']);
    intro = { ...intro, f: '/tmp/intro-hook.mp4', sceneAt: intro.sceneAt + HD, cold: { scene: hook, shift: 0, from: 0, to: hook.lines.length - 1 }, chapters: [{ off: 0, title: 'Opening' }, { off: HD + OD - X, title: scenes[0].title }] };
  } else if (cold) { // the moment, straight in, then a quick dip through paper into the theme
    const tm = ep.audio.scenes[cold.scene].timings, a = Math.max(0, tm[cold.from].start - 0.5), b = tm[cold.to].end + 0.8, CD = b - a;
    await ff(['-ss', a.toFixed(2), '-t', CD.toFixed(2), '-i', files[cold.scene], '-vf', `fps=${FPS},format=yuv420p,setsar=1,fade=t=out:st=${(CD - 0.35).toFixed(2)}:d=0.35:color=${PAPER}`,
      '-af', `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.05,afade=t=out:st=${(CD - 0.35).toFixed(2)}:d=0.35`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/cold.mp4']);
    await ff(['-i', '/tmp/cold.mp4', '-i', '/tmp/intro.mp4', '-filter_complex', `[0:v]setsar=1[c];[1:v]fps=${FPS},format=yuv420p,setsar=1[i];[0:a]aresample=48000[ca];[1:a]aresample=48000[ia];[c][ca][i][ia]concat=n=2:v=1:a=1[v][a]`,
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/intro-cold.mp4']);
    intro = { ...intro, f: '/tmp/intro-cold.mp4', sceneAt: intro.sceneAt + CD, cold: { scene: scenes.find((s) => s.id === cold.scene), shift: -a, from: cold.from, to: cold.to }, chapters: [{ off: 0, title: 'Opening' }, { off: CD + OD - X, title: scenes[0].title }] };
  }
  if (PREVIEW === 'opening') {
    const url = await upload(intro.f, `preview-opening-${Date.now().toString(36)}.mp4`);
    await api({ action: 'savePreview', name: 'opening', url, note: hook ? `Sam's big question first, then the theme in full (${Math.round(OD)}s) over Ruby's notebook, then into scene 1.` : `The theme in full (${Math.round(OD)}s) over Ruby's notebook, then into scene 1.` });
    console.log('preview', url); process.exit(0);
  }
}

// the stamp (Jeff, 17 Dec): no longer its own segment that stops the story; a passport card slides up over the live
// stamp scene and the stamp thuds onto it on the word where Gran presses it down
async function stampOver(sc, file, out) {
  const tm = ep.audio?.scenes?.[sc.id]?.timings || [], D = await dur(file);
  const cand = sc.lines.map((l, i) => ({ l, i })).filter(({ l }) => /stamp/i.test(l.text));
  const pick = cand.find(({ l }) => /press|down|stamps? it/i.test(l.text)) || cand.at(-1);
  let land = D * 0.55;
  if (pick && tm[pick.i]) {
    const words = pick.l.text.split(/\s+/), wt = tm[pick.i].words, j = words.map((w, k) => (/down|stamp/i.test(w) ? k : -1)).filter((k) => k >= 0).at(-1);
    land = wt?.length === words.length && j != null ? wt[j][1] : tm[pick.i].start + 1.2;
  }
  const start = Math.max(0, land - 1.5), len = Math.min(7.5, D - start);
  // keep the card clear of the cast (Jeff, 17 Dec): try each corner, full size then smaller, against where the cast
  // stand on screen through the card's time; least covered wins, ties go to the usual lower right
  let place = { corner: 'br', scale: 1 };
  try {
    const { planScene } = await import('./scene-core.mjs');
    await ff(['-i', file, '-vn', '-ac', '1', '-ar', '16000', '/tmp/stamp-voice.wav']);
    const { castBoxes } = planScene({ ep, sceneId: sc.id, ffmpeg: FFMPEG, voiceFile: '/tmp/stamp-voice.wav' });
    const samples = Array.from({ length: 16 }, (_, i) => castBoxes(start + 0.3 + (len - 0.9) * i / 15));
    const cardBox = (corner, s) => { const w = 640 * s, h = 470 * s, x0 = corner[1] === 'r' ? W - 70 - w : 70, y0 = corner[0] === 'b' ? H - 60 - h : 60; return { x0, y0, x1: x0 + w, y1: y0 + h }; };
    const cover = (b, q) => Math.max(0, Math.min(b.x1, q.x1) - Math.max(b.x0, q.x0)) * Math.max(0, Math.min(b.y1, q.y1) - Math.max(b.y0, q.y0)) / Math.max(1, (q.x1 - q.x0) * (q.y1 - q.y0));
    const opts = [];
    for (const scale of [1, 0.78, 0.62]) for (const corner of ['br', 'bl', 'tr', 'tl']) {
      const b = cardBox(corner, scale), cost = samples.reduce((a, boxes) => a + boxes.reduce((x, q) => x + cover(b, q), 0), 0) / samples.length;
      opts.push({ corner, scale, cost: cost + (1 - scale) * 0.25 + (corner[0] === 't' ? 0.04 : 0) + (corner === 'br' ? 0 : 0.01) });
    }
    opts.sort((a, b) => a.cost - b.cost); place = opts[0];
    console.log('stamp card', place.corner, place.scale, opts.slice(0, 4).map((o) => `${o.corner}@${o.scale}:${o.cost.toFixed(2)}`).join(' '));
  } catch (e) { console.log('stamp placement fell back to lower right:', e.message); }
  await sh(process.execPath, [join(here, 'segments.mjs'), 'stamp-overlay', '/tmp/stamp-ov.mov'], { ...segEnv, LAND: String(land - start), OV_DUR: String(len), CORNER: place.corner, OV_SCALE: String(place.scale) });
  await ff(['-i', file, '-i', '/tmp/stamp-ov.mov', '-filter_complex',
    `[1:v]setpts=PTS-STARTPTS+${start.toFixed(3)}/TB[ov];[0:v][ov]overlay=0:0:eof_action=pass,format=yuv420p[v];` +
    `aevalsrc='0.55*sin(2*PI*70*t)*exp(-14*t)+0.3*sin(2*PI*140*t)*exp(-22*t)':d=0.6:s=48000,aformat=channel_layouts=stereo,adelay=${Math.round(land * 1000)}|${Math.round(land * 1000)}[thud];[0:a]aresample=48000,aformat=channel_layouts=stereo[sa];[sa][thud]amix=inputs=2:duration=first:normalize=0[a]`,
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', out]);
  return out;
}
if (needed.includes(scenes[stampAt])) {
  files[scenes[stampAt].id] = await stampOver(scenes[stampAt], files[scenes[stampAt].id], '/tmp/stamp-scene.mp4');
  if (PREVIEW === 'stamp') {
    const url = await upload('/tmp/stamp-scene.mp4', `preview-stamp-${Date.now().toString(36)}.mp4`);
    await api({ action: 'savePreview', name: 'stamp', url, note: 'The stamp lands on a passport card over the scene, on the words "Gran presses the stamp down", and the scene carries on.' });
    console.log('preview', url); process.exit(0);
  }
}

// the play-out (Jeff, 17 Dec): the theme comes in softly under the last scene, rises after its last word, carries over
// the map to next week and the end card, and its final chord ends the episode
let outro = null;
if (theme && !RUN && (needed.includes(scenes.at(-1)) || PREVIEW === 'ending')) {
  const last = scenes.at(-1), lf = files[last.id], LD = await dur(lf), MD = await dur('/tmp/seg-map.mp4');
  const tm = ep.audio?.scenes?.[last.id]?.timings || [], lastWord = tm.length ? tm.at(-1).end : LD - 1;
  const CARD = Math.max(5, themeLen - (LD + MD) + 0.5), total = LD + MD + CARD, start = Math.max(0, total - themeLen);
  await card(ep.cards.end, CARD, '/tmp/card-end-silent.mp4', null, true);
  const up = Math.max(start, lastWord + 0.3); // full level from just after the last word
  const vol = `if(lt(t+${start.toFixed(2)},${up.toFixed(2)}),0.18,min(1,0.18+0.82*(t+${start.toFixed(2)}-${up.toFixed(2)})/1.5))`;
  await ff(['-i', lf, '-i', '/tmp/seg-map.mp4', '-i', '/tmp/card-end-silent.mp4', '-i', theme, '-filter_complex',
    `[0:v]fps=${FPS},format=yuv420p,setsar=1[v0];[1:v]fps=${FPS},format=yuv420p,scale=${W}:${H},setsar=1[v1];[2:v]fps=${FPS},format=yuv420p,setsar=1[v2];` +
    `[0:a]aresample=48000,aformat=channel_layouts=stereo[a0];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.6[a1];[2:a]aresample=48000,aformat=channel_layouts=stereo[a2];` +
    `[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][sa];` +
    `[3:a]aresample=48000,aformat=channel_layouts=stereo,volume=-3dB,volume='${vol}':eval=frame,afade=t=out:st=${(themeLen - 0.6).toFixed(2)}:d=0.6,adelay=${Math.round(start * 1000)}|${Math.round(start * 1000)}[th];[sa][th]amix=inputs=2:duration=first:normalize=0[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(total), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '/tmp/outro.mp4']);
  outro = { f: '/tmp/outro.mp4', title: last.title, scene: last, chapters: [{ off: 0, title: last.title }, { off: LD, title: 'Where to next?' }] };
  if (PREVIEW === 'ending') {
    const url = await upload('/tmp/outro.mp4', `preview-ending-${Date.now().toString(36)}.mp4`);
    await api({ action: 'savePreview', name: 'ending', url, note: 'The theme comes in softly under the last scene, rises after the last word, and plays out over the map and the end card.' });
    console.log('preview', url); process.exit(0);
  }
}

// order (Jeff, 17 Dec): opening → scenes (the stamp lands over the stamp scene) → map to next week → end card
const parts = RUN ? [] : intro ? [intro] : [{ f: title, title: null }];
// no van trips between scenes (Jeff, 18 Dec: "doesn't work at all"); scenes join with the paper dip only
// ESTABLISHING SHOTS (Jeff, 26 Dec 2026): when the story moves to a new place, 2.4 s of the place on its own first, close
// on its landmark and drifting, with its sound, before we cut to the cast (the framing differs, so the cut is clean)
const EST = process.env.NO_EST ? 0 : 2.4;
async function establishing(s, out) {
  const img = ep.images?.[s.id], st = ep.stage?.[s.id] || {}, mk = st.mark ? img?.marks?.[st.mark] : null;
  const src = await get(img.bg, `/tmp/est-${s.id}.img`);
  const n = Math.round(EST * FPS), cx = Math.min(0.75, Math.max(0.25, mk?.found ? mk.x : 0.5)), cy = Math.min(0.66, Math.max(0.38, mk?.found ? mk.y + 0.03 : 0.48));
  const Z0 = 1.42, Z1 = 1.34, BW = 3840, BH = 2160; // drawn from a 4K copy so the slow move stays smooth
  const zx = `(${Z0}-(${Z0 - Z1})*on/${n})`;
  const { ambienceWav } = await import('./sound.mjs');
  writeFileSync(`/tmp/est-${s.id}.wav`, ambienceWav(ep.env || st.env || 'beach', EST + 0.5, [], 0.8));
  await ff(['-loop', '1', '-i', src, '-i', `/tmp/est-${s.id}.wav`, '-filter_complex',
    `[0:v]scale=${BW}:${BH},zoompan=z='${zx}':x='${BW}*${cx}-(iw/${zx})/2+${BW}*0.03*on/${n}':y='${BH}*${cy}-(ih/${zx})/2':d=${n}:s=${W}x${H}:fps=${FPS},format=yuv420p[v];[1:a]loudnorm=I=-38:TP=-9,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.3[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(EST), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out]);
  return out;
}
let lastPlace = null;
if (RUN && hook && needed.includes(hook)) { parts.push({ f: files[hook.id], title: hook.title, scene: hook, noPage: true }); lastPlace = ep.images?.[hook.id]?.bg || null; }
for (const [i, s] of scenes.entries()) {
  if (RUN && !needed.includes(s)) continue;
  const place = ep.images?.[s.id]?.bg;
  if (intro && i === 0) { lastPlace = place; continue; }
  if (outro && i === scenes.length - 1) continue;
  if (EST && place && lastPlace && place !== lastPlace && !ep.script.scenes.find((x) => x.id === s.id)?.noEstablish)
    parts.push({ f: await establishing(s, `/tmp/est-${s.id}.mp4`), title: s.title, est: s.id }); // the chapter starts on the establishing shot
  const hadEst = parts.at(-1)?.est === s.id;
  lastPlace = place || lastPlace;
  parts.push({ f: files[s.id], title: hadEst ? null : s.title, scene: s });
}
if (RUN) {} else if (outro) parts.push(outro); else parts.push({ f: '/tmp/seg-map.mp4', title: 'Where to next?' }, { f: end, title: null });

// music under the scenes (Jeff, 18 Dec): each scene's mood cue (episode moods, default 'explore'; 'none' for silence),
// looped, faded in and out, well under the voices and ducked further while anyone speaks
const cueFiles = {};
for (const p of parts) {
  if (!p.scene || p === intro || p === outro) continue;
  const mood = ep.moods?.[p.scene.id] || 'explore', cue = ep.cues?.[mood];
  // the scene's own scored cue when it was composed for this recording (action 'score'), else the looping mood cue
  const scored = ep.score?.[p.scene.id]?.audio === ep.audio?.scenes?.[p.scene.id]?.url ? ep.score[p.scene.id] : null;
  if (mood === 'none' || (!cue && !scored)) continue;
  if (scored) { cueFiles[`score-${p.scene.id}`] = await get(scored.url, `/tmp/score-${p.scene.id}.mp3`); }
  else cueFiles[mood] ||= await get(cue.url, `/tmp/cue-${mood}.mp3`);
  const cueFile = scored ? cueFiles[`score-${p.scene.id}`] : cueFiles[mood];
  const d = await dur(p.f), o = p.f.replace(/\.mp4$/, '-music.mp4');
  await ff(['-i', p.f, ...(scored ? [] : ['-stream_loop', '-1']), '-i', cueFile, '-filter_complex',
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${d.toFixed(2)},volume=${MUSIC_DB}dB,afade=t=in:d=1.2,afade=t=out:st=${Math.max(0, d - 1.5).toFixed(2)}:d=1.5[m];` +
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit[v][key];[m][key]sidechaincompress=threshold=0.03:ratio=4:attack=60:release=500[md];[v][md]amix=inputs=2:duration=first:normalize=0[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', o]);
  p.f = o;
}

// every part the same shape, then joined. Between two scenes: THE PAGE TURN (Jeff, 26 Dec 2026, the show's signature):
// the last frame of a scene turns over like a page of Ruby's notebook, hinged on the left, lifting towards us and casting
// a soft shadow, to reveal the next scene, with a paper flip and the two-note hook. Elsewhere: the short dip through paper.
const PAGE = process.env.NO_PAGE ? 0 : 0.8;
const isScene = (p) => !!(p && (p.scene || p.est) && p !== intro && p !== outro && !p.noPage); // story parts: scenes and their establishing shots
async function pageTurn(aFile, bFile, out) {
  const { Resvg } = await import('@resvg/resvg-js');
  await ff(['-sseof', '-0.06', '-i', aFile, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '/tmp/pt-a.png']);
  await ff(['-ss', '0.04', '-i', bFile, '-frames:v', '1', '-vf', `scale=${W}:${H}`, '/tmp/pt-b.png']);
  const A = `data:image/png;base64,${readFileSync('/tmp/pt-a.png').toString('base64')}`, B = `data:image/png;base64,${readFileSync('/tmp/pt-b.png').toString('base64')}`;
  // a page folding back along a slanted line that sweeps right to left: the page (scene A) left of the fold, its back
  // (paper with Ruby's notebook lines) folded over on top, mirrored across the fold, scene B uncovered on the right
  const n = Math.round(PAGE * FPS), D = H * 0.16; // the fold leans: top D to the right of the bottom
  const lines = Array.from({ length: 14 }, (_, i) => `<path d="M-400 ${80 + i * 68} L${W + 400} ${80 + i * 68}" stroke="#bcd3e6" stroke-width="3"/>`).join('') + `<path d="M${W - 150} -200 L${W - 150} ${H + 200}" stroke="#e8a3a0" stroke-width="3"/>`;
  for (let f = 0; f < n; f++) {
    const k0 = (f + 0.5) / n, k = k0 < 0.5 ? 2 * k0 * k0 : 1 - Math.pow(-2 * k0 + 2, 2) / 2;
    const fc = (W + D + 40) * (1 - k) + (-D - 40) * k, xt = fc + D, xb = fc - D; // fold line from (xt, 0) to (xb, H)
    const len = Math.hypot(xb - xt, H), ux = (xb - xt) / len, uy = H / len, nx = uy, ny = -ux; // fold direction and its normal (pointing right)
    const ra = 2 * ux * ux - 1, rb = 2 * ux * uy, rd = 2 * uy * uy - 1, re = xt - (ra * xt), rf = 0 - (rb * xt); // reflection across the fold (through (xt,0))
    const left = `${-10},-10 ${xt},-10 ${xb + (xb - xt) * 0.02},${H + 10} -10,${H + 10}`;
    const right = `${xt},-10 ${W + D * 2 + 600},-10 ${W + D * 2 + 600},${H + 10} ${xb},${H + 10}`;
    const sh = Math.min(1, Math.sin(k * Math.PI) * 1.4); // shadows strongest mid-turn
    const gx1 = (xt + xb) / 2, gy1 = H / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>
      <clipPath id="L"><polygon points="${left}"/></clipPath><clipPath id="R"><polygon points="${right}"/></clipPath>
      <linearGradient id="castB" gradientUnits="userSpaceOnUse" x1="${gx1}" y1="${gy1}" x2="${gx1 + nx * 140}" y2="${gy1 + ny * 140}"><stop offset="0" stop-color="#1a1208" stop-opacity="${(0.4 * sh).toFixed(3)}"/><stop offset="1" stop-color="#1a1208" stop-opacity="0"/></linearGradient>
      <linearGradient id="back" gradientUnits="userSpaceOnUse" x1="${gx1}" y1="${gy1}" x2="${gx1 + nx * 700}" y2="${gy1 + ny * 700}"><stop offset="0" stop-color="#8a7a5c" stop-opacity="${(0.45 * sh).toFixed(3)}"/><stop offset="0.18" stop-color="#ffffff" stop-opacity="0.25"/><stop offset="1" stop-color="#6b5b3e" stop-opacity="${(0.18 * sh).toFixed(3)}"/></linearGradient>
    </defs>
      <image href="${B}" width="${W}" height="${H}"/>
      <polygon points="${right}" fill="url(#castB)"/>
      <g clip-path="url(#L)"><image href="${A}" width="${W}" height="${H}"/></g>
      <g transform="matrix(${ra.toFixed(5)} ${rb.toFixed(5)} ${rb.toFixed(5)} ${rd.toFixed(5)} ${re.toFixed(2)} ${rf.toFixed(2)})"><g clip-path="url(#R)">
        <rect x="-400" y="-400" width="${W + 1600}" height="${H + 800}" fill="#fbf6e6"/>${lines}
        <rect x="-400" y="-400" width="${W + 1600}" height="${H + 800}" fill="url(#back)"/>
        <polygon points="${right}" fill="none" stroke="#d8ccb0" stroke-width="3"/></g></g>
      <path d="M${xt} -10 L${xb} ${H + 10}" stroke="#fffaf0" stroke-opacity="${(0.7 * sh).toFixed(2)}" stroke-width="3"/></svg>`;
    writeFileSync(`/tmp/pt-${String(f).padStart(3, '0')}.png`, new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render().asPng());
  }
  const { fxWav, ambienceWav } = await import('./sound.mjs');
  writeFileSync('/tmp/pt-fx.wav', fxWav([{ t: 0.02, sound: 'pageflip' }, { t: 0.3, sound: 'page' }], PAGE + 0.6));
  writeFileSync('/tmp/pt-amb.wav', ambienceWav(ep.env || 'beach', PAGE + 0.6, [], 0.6));
  await ff(['-framerate', String(FPS), '-i', '/tmp/pt-%03d.png', '-i', '/tmp/pt-fx.wav', '-i', '/tmp/pt-amb.wav', '-filter_complex',
    `[2:a]loudnorm=I=-40:TP=-9[b];[1:a][b]amix=inputs=2:duration=first:normalize=0,aresample=48000,aformat=channel_layouts=stereo,atrim=0:${PAGE}[a]`,
    '-map', '0:v', '-map', '[a]', '-t', String(PAGE), '-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', out]);
}
const norm = [];
for (let i = 0; i < parts.length; i++) {
  const d = await dur(parts[i].f), o = `/tmp/norm-${i}.mp4`;
  const cutIn = !!parts[i - 1]?.est, cutOut = !!parts[i].est; // an establishing shot cuts straight into its scene
  const pageIn = !cutIn && PAGE && isScene(parts[i]) && isScene(parts[i - 1]), pageOut = !cutOut && PAGE && isScene(parts[i]) && isScene(parts[i + 1]);
  const vf = [`scale=${W}:${H}`, `fps=${FPS}`, 'format=yuv420p', ...(pageIn || cutIn ? [] : [`fade=t=in:d=${DIP}:color=${PAPER}`]), ...(pageOut || cutOut ? [] : [`fade=t=out:st=${(d - DIP).toFixed(2)}:d=${DIP}:color=${PAPER}`])].join(',');
  const af = `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=${pageIn || cutIn ? 0.04 : 0.15},afade=t=out:st=${(d - (pageOut || cutOut ? 0.05 : 0.2)).toFixed(2)}:d=${pageOut || cutOut ? 0.05 : 0.2}`;
  await ff(['-i', parts[i].f, '-vf', vf, '-af', af, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', o]);
  norm.push({ ...parts[i], f: o, d: await dur(o) });
  if (pageOut) { const t = `/tmp/page-${i}.mp4`; await pageTurn(o, parts[i + 1].f, t); norm.push({ f: t, d: await dur(t), join: true, title: null }); }
}
writeFileSync('/tmp/list.txt', norm.map((p) => `file '${p.f}'`).join('\n'));
await ff(['-f', 'concat', '-safe', '0', '-i', '/tmp/list.txt', '-c', 'copy', '/tmp/joined.mp4']);
// THE PLACE CARRIES ACROSS THE JOINS (Jeff, 26 Dec 2026): each scene's sound dips with the paper between scenes, which
// left a hole in the surf every time. One continuous bed of the place runs under the whole story at the scenes' own
// level, heard only around each join between two scenes (0.5 s either side), so the sea keeps rolling through the cut.
{
  const seams = []; let acc = 0;
  for (let i = 0; i < norm.length; i++) { if (i && (norm[i].scene || norm[i].join || norm[i].est) && (norm[i - 1].scene || norm[i - 1].join || norm[i - 1].est)) seams.push(acc); acc += norm[i].d; }
  if (seams.length && !process.env.NO_SEAMS) {
    const env = ep.env || ep.stage?.[scenes[0]?.id]?.env || 'beach';
    const { ambienceWav } = await import('./sound.mjs');
    writeFileSync('/tmp/seam.wav', ambienceWav(env, acc + 1, [], 0.6));
    const lu = Number(/I:\s+(-?[\d.]+) LUFS/.exec(await new Promise((res) => { const p = spawn(FFMPEG, ['-hide_banner', '-i', '/tmp/seam.wav', '-af', 'ebur128', '-f', 'null', '-']); let e = ''; p.stderr.on('data', (d) => (e += d)); p.on('close', () => res(e.slice(-800))); }))?.[1]);
    const gain = Number.isFinite(lu) && lu > -90 ? Math.pow(10, (-40 - lu) / 20) : 1;
    const env1 = seams.map((T) => `between(t,${(T - 0.6).toFixed(2)},${(T + 0.6).toFixed(2)})*(1-abs(t-${T.toFixed(2)})/0.6)`).join('+');
    await ff(['-i', '/tmp/joined.mp4', '-i', '/tmp/seam.wav', '-filter_complex',
      `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${gain.toFixed(3)},volume='min(1,1.6*(${env1}))':eval=frame[s];[0:a][s]amix=inputs=2:duration=first:normalize=0[a]`,
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '/tmp/joined-seams.mp4']);
    await ff(['-y', '-i', '/tmp/joined-seams.mp4', '-c', 'copy', '/tmp/joined.mp4']);
  }
}
await ff(['-i', '/tmp/joined.mp4', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '/tmp/episode.mp4']);
if (RUN) {
  const ids = needed.map((s) => s.id), url = await upload('/tmp/episode.mp4', `preview-run-${ids.join('-')}-${Date.now().toString(36)}.mp4`);
  await api({ action: 'savePreview', name: `run-${ids.join('-')}`, url, note: `Scenes ${needed.map((s) => ep.script.scenes.indexOf(s) + 1).join(', ')} as they'll play in the episode: places, colours, acting, music, sound and page turns (no opening or end card).` });
  console.log('preview', url, Math.round(await dur('/tmp/episode.mp4')), 's'); process.exit(0);
}

// chapters: one per scene/segment, at least 10s each (YouTube's rule), the first at 0:00
const chapters = []; let at = 0;
for (const p of norm) { if (p.chapters) p.chapters.forEach((c) => chapters.push({ at: Math.round(at + c.off), title: c.title })); else if (p.title) chapters.push({ at: Math.round(at), title: p.title }); at += p.d; }
if (chapters.length) chapters[0].at = 0;
const merged = chapters.filter((c, i) => i === 0 || c.at - chapters[i - 1].at >= 10 || false).filter((c, i, a) => i === a.length - 1 || a[i + 1].at - c.at >= 10);
// captions (.srt) from the word times: short chunks of at most ~38 characters, timed to the words themselves
const ts = (x) => { const ms = Math.max(0, Math.round(x * 1000)); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
const cues = []; let t0c = 0;
const linesOf = (p) => [...(p.cold ? [{ scene: p.cold.scene, at: p.cold.shift, keep: (li) => li >= p.cold.from && li <= p.cold.to }] : []),
  ...(p.scene ? [{ scene: p.scene, at: p.sceneAt || 0, keep: () => true }] : [])]; // the cold open's lines get captions too
for (const p of norm) {
  for (const seg of linesOf(p)) {
  const tm = ep.audio?.scenes?.[seg.scene.id]?.timings;
  if (tm) seg.scene.lines.forEach((l, li) => {
    const t = tm[li]; if (!t || !seg.keep(li)) return;
    const words = l.text.split(/\s+/).filter(Boolean), wt = t.words?.length === words.length ? t.words : null;
    const chunks = []; let cur = [];
    words.forEach((w, wi) => { if (cur.length && (cur.map((x) => words[x]).join(' ') + ' ' + w).length > 38) { chunks.push(cur); cur = []; } cur.push(wi); });
    if (cur.length) chunks.push(cur);
    chunks.forEach((c) => {
      const a = wt ? wt[c[0]][0] : t.start + (t.end - t.start) * (c[0] / words.length), b = wt ? wt[c.at(-1)][1] : t.start + (t.end - t.start) * ((c.at(-1) + 1) / words.length);
      const o = t0c + seg.at;
      cues.push([o + a, o + Math.max(b, a + 0.8), c.map((x) => words[x]).join(' ')]);
    });
  });
  }
  t0c += p.d;
}
writeFileSync('/tmp/episode.srt', cues.map(([a, b, x], i) => `${i + 1}\n${ts(a)} --> ${ts(Math.min(b, cues[i + 1]?.[0] ?? b))}\n${x}\n`).join('\n'));
const captionsUrl = cues.length ? await upload('/tmp/episode.srt', `episode-${N}.srt`) : undefined;
const mainUrl = await upload('/tmp/episode.mp4', `episode-${N}.mp4`);
await api({ action: 'saveVideo', kind: 'main', final: true, captions: captionsUrl, url: mainUrl, seconds: Math.round(await dur('/tmp/episode.mp4')), bytes: statSync('/tmp/episode.mp4').size, chapters: merged.length >= 3 ? merged : [] });
console.log('episode', mainUrl, (statSync('/tmp/episode.mp4').size / 1e6).toFixed(1), 'MB');

// 3. the Short
const shortIds = process.env.SHORT ? (ep.script.short || []).filter((id) => files[id]) : []; // the Short is cut once Jeff has approved the episode
if (shortIds.length) {
  const endShort = await get(ep.cards.endShort, '/tmp/end-short.png');
  const vparts = [];
  for (const id of shortIds) {
    const o = `/tmp/short-${id}.mp4`, d = await dur(files[id]);
    await ff(['-i', files[id], '-filter_complex', `[0:v]split[a][b];[a]scale=-2:1920,crop=1080:1920,gblur=sigma=24,eq=brightness=0.04:saturation=0.8[bg];[b]scale=1080:-2[fg];[bg][fg]overlay=0:(H-h)/2-80,fps=${FPS},format=yuv420p,fade=t=in:d=${DIP}:color=${PAPER},fade=t=out:st=${(d - DIP).toFixed(2)}:d=${DIP}:color=${PAPER}[v]`,
      '-map', '[v]', '-map', '0:a', '-af', 'aresample=48000,aformat=channel_layouts=stereo', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', o]);
    vparts.push(o);
  }
  await ff(['-loop', '1', '-framerate', String(FPS), '-t', '3', '-i', endShort, '-f', 'lavfi', '-t', '3', '-i', 'anullsrc=r=48000:cl=stereo', '-vf', 'scale=1080:1920,format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-shortest', '/tmp/short-end.mp4']);
  writeFileSync('/tmp/slist.txt', [...vparts, '/tmp/short-end.mp4'].map((f) => `file '${f}'`).join('\n'));
  await ff(['-f', 'concat', '-safe', '0', '-i', '/tmp/slist.txt', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '/tmp/short.mp4']);
  const s = await dur('/tmp/short.mp4');
  if (s > 60) console.log(`note: the Short is ${s.toFixed(0)}s; Shorts can run to 3 minutes, but under 60s works best`);
  const shortUrl = await upload('/tmp/short.mp4', `short-${N}.mp4`);
  await api({ action: 'saveVideo', kind: 'short', final: true, url: shortUrl, seconds: Math.round(s), bytes: statSync('/tmp/short.mp4').size });
  console.log('short', shortUrl);
}
await api({ action: 'renderLog', what: 'final cut', seconds: Math.round((Date.now() - t0) / 1000), vcpus: os.cpus().length }).catch(() => {});
console.log('done in', Math.round((Date.now() - t0) / 60000), 'min');
