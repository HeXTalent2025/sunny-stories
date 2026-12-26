// Season 1 episodes (admin): one place, one story with the cast, made in steps so each can be checked before the next.
//   GET  ?n=1                         → the episode as it stands (Redis episode_{n})
//   POST { action:'truth', n }        → research the real place (Place Truth Sheet, same as the reels)
//   POST { action:'script', n }       → Claude writes the episode: scenes, who is in each, every spoken line
//   POST { action:'audio', n, only? } → each scene voiced by the cast (api/_cast.js, shared room), plus a sound bed
//   POST { action:'images', n, only? }→ each scene drawn from the approved cast pictures (season_cast) in the cast's look,
//                                       checked against the truth sheet, redrawn once if it fails
//   POST { action:'cards', n }        → title and end cards (16:9 and 9:16)
//   POST { action:'uploadToken', n }  → a short-lived Blob upload token, so a renderer elsewhere can put the video back
//   POST { action:'saveVideo', n, kind:'main'|'short', url, seconds }
// The video itself is rendered outside Vercel's 5-minute limit by scripts/render-episode.mjs (ffmpeg).
import { Redis } from '@upstash/redis';
import { put } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { readFile } from 'node:fs/promises';
import { adminFromBasic } from './_guard.js';
import { castMix, speak } from './_cast.js';
import { researchPlace, placeAnchor, checkImage } from './_truth.js';
import { ambience, renderPng, el } from './_reel.js';
import { track, trackClaude, trackEleven, costScope } from './_costs.js';
import { Resend } from 'resend';
import ffmpegStatic from 'ffmpeg-static';
import { writeFile as writeFileP } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
if (ffmpegStatic) process.env.FFMPEG_PATH = ffmpegStatic;

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const config = { maxDuration: 300 };

const MODEL = 'claude-sonnet-4-6';
const STORY_MODEL = 'claude-opus-5-5'; // the story editor: the strongest writer (falls back to MODEL)
import { SEASON } from './_season-mail.js';
import { allPosts, savePost, stampChange } from './_posts-store.js';
const KEY = (n) => `episode_${n}`;
const brief = async (n) => JSON.parse(await readFile(new URL(`../content/episodes/${String(n).padStart(2, '0')}-${(await slugFor(n))}.json`, import.meta.url), 'utf8'));
const SLUGS = { 1: 'mooloolaba' };
const slugFor = async (n) => SLUGS[n] || (() => { throw new Error(`No brief for episode ${n}`); })();

// The cast as the show knows them. Voices are found by name in the ElevenLabs library (added when they were cast).
export const CAST = {
  narrator: { name: 'Narrator', voice: 'wally', role: 'narrator' },
  gran: { name: 'Gran', voice: 'julieanne', role: 'elder', about: 'about 70, warm, adventurous, a little cheeky; she has a paper map and stories for everywhere' },
  ruby: { name: 'Ruby', voice: 'ruby roo', role: 'teen', about: '8, curious and thoughtful, the one who asks why; writes things down in her green notebook' },
  sam: { name: 'Sam', voice: 'tilly', role: 'child', about: '6, animal-mad and brave, big gap-toothed grin, binoculars round his neck; says what he sees, often funny' },
  // Mum and Dad (Jeff, 17 Dec): at home while Gran takes the kids round Australia; they call in on Gran's phone
  mum: { name: 'Mum', voice: '', role: 'parent', about: "Ruby and Sam's mum, at home, warm and funny, misses them" },
  dad: { name: 'Dad', voice: '', role: 'parent', about: "Ruby and Sam's dad, at home, a dad-joke teller, proud of them" },
};
const DRAWN = ['ruby', 'sam', 'gran', 'sunny'];

async function claude(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, ...body }), // body.model overrides
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Claude ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  await trackClaude('content', body.model || MODEL, j.usage).catch(() => {});
  return j;
}
// The first complete JSON object in the reply (the model sometimes adds a note after it).
const jsonOf = (j) => {
  const t = j.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const start = t.indexOf('{');
  let depth = 0, str = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error('No JSON in the reply');
};

// ---------- script ----------
async function writeScript(b, truth) {
  const ask = `You write Gran's Van, a Sunny Stories series, for Australian children aged 5 to 11 and their families. Each episode visits one real Australian place. Children learn something true about the place inside a warm story; families watch on YouTube, often together.

THIS EPISODE: Episode ${b.n}, ${b.place} (${b.area}).
${b.premise}

THE CAST
- Narrator: warm, lyrical, unhurried; sets scenes in a few vivid words, never lectures.
${['gran', 'ruby', 'sam'].map((k) => `- ${CAST[k].name}: ${CAST[k].about}`).join('\n')}
- Gran's van: an old butter-yellow campervan with a sun painted on the side door. Call it "Gran's van" or "the van" (Jeff, 17 Dec 2026: never "Sunny", so it isn't confused with Sunny Stories), in lines and in scene titles. It does not talk.

TRUE THINGS TO USE (use at least four, worded simply, said by a character or the narrator as part of the story, never as a list). Use ONLY these for facts about the place; do not add any other dates, numbers, names or claims:
${b.facts.map((f) => `- ${f}`).join('\n')}

FIRST PEOPLES (Gran says this, plainly and respectfully${b.countryLines?.length ? '' : ', in her own words but without adding anything'}; no invented Aboriginal words, stories, ceremonies or meanings):
${b.countryLines?.length ? `Gran says these lines EXACTLY, word for word, in this order (Jeff's approved wording; other characters may speak between them):\n${b.countryLines.map((f) => `- "${f}"`).join('\n')}` : b.country.map((f) => `- ${f}`).join('\n')}

WHAT THE PLACE LOOKS LIKE (for scene settings and the narrator's descriptions; nothing outside this):
${['landform', 'water', 'vegetation', 'wildlife', 'colours', 'setting'].map((k) => `${k}: ${truth?.[k] || 'see facts'}`).join('\n')}

THE STORY (Jeff, 26 Dec 2026: "the quality of the best animated studios in the world"). A tour of facts is not a story. Every episode is a small, complete story that the facts live inside:
- A WANT: one of the children wants something specific and kid-sized from today (to find something, to prove something, to get something just right). Set it up in the first two scenes, in their own words. The hook question can be it.
- A SNAG: the want doesn't go smoothly (the answer isn't simple, a plan goes wrong, the two children want different things, a worry gets in the way).
- A RUNNER: one comic thread that comes back at least three times and pays off near the end with a twist (a catchphrase, a running search, a running disagreement). Callbacks are the reward for watching closely.
- A HEART MOMENT: one quiet beat of real feeling (a worry said out loud, a kindness between brother and sister, Gran's steadiness), earned, never preachy, then a laugh to come out of it.
- A PAYOFF: the want is resolved in a surprising but fair way that grows out of the place and the true things, ideally through the children helping each other.
- CHARACTER: Ruby (8) is careful, a planner, loves getting things right, writes everything down; Sam (6) is all-in, funny without trying, literal, brave on the outside; Gran is warm, dry, unflappable, asks questions back instead of lecturing ("What do you think?"), and her catchphrase is "Only one way to find out!". Each line should only be sayable by that character.
- COMEDY: specific beats over generic jokes: kid logic, deadpan replies, a rule of three, a callback. Short lines. Let some lines land with one word.
- SHOW, DON'T TELL: feelings come through what they do and say, not by naming them.

THE SHAPE OF EVERY EPISODE (the same beats each week, so children know what comes next; one or more scenes each, in this order):
0. The hook: Sam's big question to camera (it sets up the want or the runner) and Gran: "Only one way to find out!"
1. Arrive: the narrator sets the place in a few vivid words; the want is set up.
2. Explore: the children discover what the place looks like and what lives here.
3. A close look: someone finds or notices one real thing from the place up close (only something in the facts or the place description).
4. First Peoples: Gran shares the First Peoples lines below.
5. Sam's big question about the place; Gran or Ruby answers it from the true things.
6. The heart moment and the payoff.
7. The stamp in the paper passport.
8. Calling home: Mum and Dad on a video call to Gran's phone (they are at home; the children tell them one thing from today, a callback lands, and Gran gives one clue about next week, never the name).
9. One for you: Gran asks the children watching one "talk about it" question to camera; Ruby and Sam each answer in a word or two.
10. Stamp and away: the van rolls on. ${b.next}

RULES
- 850 to 1050 spoken words in total (about 7 minutes). Short lines. Kids sound like real kids, not adults.
- 10 to 13 scenes, each one picture. Every scene has 2 to 14 lines.
- Mum and Dad only speak in the calling home scene.
- Warm, funny in places, a little wonder. Never preachy, never bedtime framing, no brand or product talk, no prices.
- Australian English and Australian everyday words.
- Nothing unsafe as fun (no climbing rocks, no swimming outside the flags, no taking shellfish).
- Each scene's "picture" describes ONE still illustration in plain words: where we are (from the place description), who is in it (only cast members listed in "in"), what they are doing, time of day and light. No text, signs or logos. No other people up close.

Reply with JSON only:
{"title": "episode title, a few words", "logline": "one sentence for YouTube", "scenes": [{"id": "s1", "title": "short", "in": ["ruby","sam","gran","sunny" (the van, only where it is parked or driving on a road)], "picture": "…", "lines": [{"who": "narrator|gran|ruby|sam|mum|dad", "text": "…"}]}], "short": ["scene ids, 1 or 2 consecutive scenes that make a strong standalone 40 to 55 second YouTube Short"], "notebook": "what Ruby writes: one true thing, 12 words or fewer, from the list", "question": "Sam's big question, as he asks it", "closeLook": {"scene": "id", "what": "one of ${PROPS.join(', ')}, or null if none of them is true to the place"}, "factsUsed": ["each true thing used, copied exactly from the list"], "story": {"want": "…", "snag": "…", "runner": "…", "heart": "…", "payoff": "…"}}`;
  const j = await claude({ max_tokens: 8000, messages: [{ role: 'user', content: ask }] });
  return jsonOf(j);
}

// STORY EDITOR (Jeff, 26 Dec 2026): a second pass by a story editor against the story rules: it rewrites lines to
// sharpen the want, the runner, the heart and the payoff and the comedy, keeping every fact and the First Peoples lines.
const STORY_RULES = 'a want set up early, a snag, a comic runner that returns at least three times and pays off with a twist, one earned heart moment followed by a laugh, a payoff that grows from the place and the children helping each other, lines only that character could say, specific comedy (kid logic, deadpan, rule of three, callbacks), feelings shown not told';
async function storyEdit(script, b, notes = '') {
  const ask = `You are the story editor on Gran's Van, a children's series (ages 5–11) aiming for the craft of the best children's animation in the world. Improve this episode script against the story rules: ${STORY_RULES}.
${notes ? `Jeff's notes (follow them closely; they come first): ${notes}\n` : ''}Keep: the same scene ids, order, titles unless a better title helps, each scene's "in", "picture" and any other fields; the hook scene's question and Gran's "Only one way to find out!"; every true fact exactly as true (no new facts, dates, numbers, names or meanings: only these are allowed: ${[...b.facts, ...b.country].join(' | ')});${b.countryLines?.length ? ` these First Peoples lines word for word: ${b.countryLines.map((l) => `"${l}"`).join(' ')};` : ''} the "One for You" question word for word; safety (nothing unsafe as fun; leave animals and shellfish be). Keep lines that already work: change only what makes the story better, and keep the length within 10%.
Reply with JSON only: the whole script in the same shape, plus "story": {"want","snag","runner","heart","payoff"} and "changed": ["scene ids whose lines changed"].

SCRIPT:
${JSON.stringify(script)}`;
  const j = await claude({ model: STORY_MODEL, max_tokens: 12000, messages: [{ role: 'user', content: ask }] }).catch(() => claude({ max_tokens: 12000, messages: [{ role: 'user', content: ask }] }));
  const out = jsonOf(j);
  return out?.scenes?.length ? out : script;
}

// THE ACTING PASS (Jeff, 26 Dec 2026): an animation director reads each scene and plans the performance: a face for
// the speaker where the line has a feeling, listeners reacting (side-eye, giggle, eye-roll, a grin), gestures from the
// bank, at least one moment of physical play, and the little noises listeners make. Saved as stage[id].acting.
const ACT_KINDS = ['smirk', 'proud', 'grin', 'giggle', 'unsure', 'eyeroll', 'sideeye', 'sad', 'wow', 'think', 'laugh', 'nod', 'shrug', 'cheer', 'jump', 'crouch', 'lookup', 'lookdown', 'wave', 'binoculars', 'open', 'run', 'walkto', 'react'];
async function draftActing(scene, st, timings) {
  const lines = scene.lines.map((l, i) => `${i}. ${l.who}${timings?.[i] ? ` (${timings[i].start.toFixed(1)}–${timings[i].end.toFixed(1)}s)` : ''}: ${l.text}`).join('\n');
  const cast = Object.entries(st?.cast || {}).map(([k, c]) => `${k} at x ${(+c.x).toFixed(2)} facing ${c.facing > 0 ? 'right' : 'left'}`).join('; ');
  const ask = `You are the animation director on Gran's Van, a cut-paper puppet series for children, aiming for the acting of the best animated shows in the world (Bluey, Hey Duggee). Plan the performance for one scene.

The van is always called "Gran's van" (never Sunny). Characters: Gran (warm, dry, unflappable: small, precise reactions; a proud look, a dry smirk, a slow nod), Ruby (8, careful, earnest, a planner: thinks, writes, rolls her eyes at Sam, unsure then proud), Sam (6, all-in, physical, funny without trying: runs ahead, jumps, crouches to look, grins, giggles, big wows).
Who is on stage: ${cast || 'see the lines'}. x runs 0 (left) to 1 (right) of the picture; keep everyone between 0.1 and 0.9 and at least 0.12 apart.
Existing staged moves (keep in mind, don't repeat): ${JSON.stringify((st?.moves || []).filter((m) => !['word', 'secret'].includes(m.kind)))}

Scene: ${scene.title}
Lines (numbered${timings ? ', with times' : ''}):
${lines}

Moves you can use (each {who, kind, from, to} with line numbers, or {who, kind, at, dur} in seconds when times are given):
- faces: smirk (cheeky), proud, grin (delighted), giggle (happy eyes, shaking), unsure, eyeroll, sideeye (a suspicious look at whoever talks), sad, wow, think, laugh
- body: nod, shrug, cheer, jump, crouch (ONLY when a line is about something on the ground they pick up or look at closely; never just for variety), lookup, lookdown, wave, open (present the place), binoculars (Sam only)
- physical play: run {who, kind:'run', at|from, toX} (a dash; Sam mostly) or walkto {who, kind:'walkto', at|from, toX, dur}; if someone runs off, bring them back later or let them stay where it makes sense
- react {who, kind:'react', sound: laugh|giggle|ooh|gasp|hmm|aww, at|from}: a small noise a LISTENER makes (never the speaker), only on a real moment (a joke, a discovery, a tender line); at most 3 a scene

Rules: every line with a feeling gets a face for the speaker; on every joke or surprise at least one listener reacts; at least one moment of physical play in the scene, motivated by the lines (never during the First Peoples lines: there everyone listens still and respectfully, nods at most); no move longer than its line(s); nothing unsafe (no touching animals or shellfish, no running into the water). Fewer, stronger choices beat many small ones.
Reply with JSON only: {"acting": [moves], "why": "one sentence"}`;
  const j = await claude({ model: STORY_MODEL, max_tokens: 3000, messages: [{ role: 'user', content: ask }] }).catch(() => claude({ max_tokens: 3000, messages: [{ role: 'user', content: ask }] }));
  const out = jsonOf(j);
  const who = new Set(Object.keys(st?.cast || {}));
  const acting = (out.acting || []).filter((m) => m && ACT_KINDS.includes(m.kind) && (!who.size || who.has(m.who)) && (m.from != null || m.at != null))
    .map((m) => ({ ...m, ...(m.toX != null ? { toX: Math.min(0.9, Math.max(0.1, +m.toX)) } : {}), ...(m.dur != null ? { dur: Math.min(8, Math.max(0.3, +m.dur)) } : {}) }));
  return { acting, why: String(out.why || '').replace(/\bSunny\b(?! Stories)/g, "Gran's van") };
}

/** Second read: every claim about the place must be one of the given facts. Returns problems (empty = clean). */
async function checkScript(script, b) {
  const words = script.scenes.flatMap((s) => s.lines.map((l) => `${l.who}: ${l.text}`)).join('\n');
  const j = await claude({ max_tokens: 1500, messages: [{ role: 'user', content: `Fact-check a children's episode script. The ONLY allowed facts about the place and its people are:\n${[...b.facts, ...b.country].map((f) => `- ${f}`).join('\n')}\n\nSCRIPT:\n${words}\n\nList every line that states something factual about the place, its history, its name, its animals or its First Peoples that is NOT supported by the allowed facts (made-up dates, numbers, word meanings, stories, species). Ordinary story events and feelings are fine. Also list anything unsafe shown as fun. List only real problems: leave out any line you checked and found fine. Reply as JSON only: {"problems": [{"line": "…", "why": "…"}]}` }] });
  return (jsonOf(j).problems || []).filter((p) => !/no (factual )?error|is fine|no issue|is supported|this line is supported|skipping|acceptable|not inaccurate|adds nothing false|not an? (factual )?(error|problem)|borderline|minor note|consistent with|not a problem/i.test(p.why || ''));
}

// ---------- voices ----------
async function voices() {
  const saved = await redis.get('season_voices');
  if (saved?.narrator) return saved;
  const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY } });
  const list = (await r.json()).voices || [];
  const out = {};
  for (const [k, c] of Object.entries(CAST)) {
    if (!c.voice) continue; // cast later by audition (Mum, Dad)
    const v = list.find((x) => x.name.toLowerCase().startsWith(c.voice)) || list.find((x) => x.name.toLowerCase().includes(c.voice));
    if (!v) throw new Error(`Voice for ${c.name} ("${c.voice}") is not in the ElevenLabs library`);
    out[k] = v.voice_id;
  }
  await redis.set('season_voices', out);
  return out;
}

// ---------- pictures ----------
async function fal(endpoint, body) {
  let r;
  for (let a = 0; ; a++) {
    r = await fetch(`https://fal.run/${endpoint}`, { method: 'POST', headers: { Authorization: `Key ${process.env.FAL_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(150000) });
    if (r.status !== 429 || a >= 6) break;
    await new Promise((ok) => setTimeout(ok, 5000 + Math.random() * 5000));
  }
  if (!r.ok) throw Object.assign(new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`), { status: r.status });
  const url = (await r.json()).images?.[0]?.url;
  if (!url) throw new Error('fal returned no image');
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

// Two stages, so the place stays true: first the empty place (text only, checked against the truth sheet, redrawn
// until it passes), then the cast painted into that picture from their approved drawings (Kontext multi: picture 1 is
// the place, the rest are the characters). Drawing cast and place in one go let the model's habits in (coconut palms
// on every Queensland beach).
// The approved drawings side by side on one sheet (ffmpeg), cached in Blob.
const sheets = new Map();
async function castSheet(urls) {
  const key = urls.join('|');
  if (sheets.has(key)) return sheets.get(key);
  const { mkdtemp, writeFile: wf, readFile: rf, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawn } = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'sheet-'));
  try {
    const files = await Promise.all(urls.map(async (u, i) => { const f = join(dir, `c${i}`); await wf(f, Buffer.from(await (await fetch(u)).arrayBuffer())); return f; }));
    const out = join(dir, 'sheet.jpg');
    const fc = files.map((_, i) => `[${i}:v]scale=-2:900,pad=iw+40:900:20:0:white[c${i}]`).join(';') + `;${files.map((_, i) => `[c${i}]`).join('')}hstack=inputs=${files.length}[o]`;
    await new Promise((ok, no) => { const p = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', fc, '-map', '[o]', '-q:v', '3', out]); let e = ''; p.stderr.on('data', (d) => { e = (e + d).slice(-800); }); p.on('close', (c) => (c ? no(new Error(e)) : ok())); });
    const url = (await put(`episodes/cast-sheet-${Date.now().toString(36)}.jpg`, await rf(out), { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true })).url;
    sheets.set(key, url);
    return url;
  } finally { await rm(dir, { recursive: true, force: true }); }
}
const WHO_SAYS = { ruby: 'Ruby (the girl in the teal shirt)', sam: 'Sam (the small boy in the khaki hat)', gran: 'Gran (the grandmother)', sunny: "Gran's yellow campervan" };
// the places in the cast's own look (Jeff, 18 Dec: painted grainy places didn't belong with the flat paper cast)
// Place looks (Jeff, 26 Dec: "paper" can still read too like a photo, so these redraw rather than trace).
// SIMPLIFY looks keep the layout but may drop detail: fewer, bigger shapes, so the place reads as a cartoon.
const SIMPLIFY = ['bold', 'diorama', 'storybook', 'shapes'];
const cleanSky = (s) => s && Number.isInteger(s.w) && Number.isInteger(s.h) && s.w <= 128 && s.h <= 72 && Array.isArray(s.rows) && s.rows.length === s.h && s.rows.every((r) => typeof r === 'string' && r.length === s.w && /^[01]+$/.test(r)) ? { w: s.w, h: s.h, rows: s.rows } : null;
const PLACE_LOOKS = {
  // style words only: naming things (trees, paths, buildings) made the model put them into views that have none
  bold: 'Bold, simple cut-paper cartoon style for a TV show for young children: big simple shapes only, about ten flat colours in all, no small detail, no texture, no gradients, no outlines; each paper layer casts a small soft shadow on the one behind it.',
  diorama: 'A handmade layered paper diorama, like a stage set built from thick coloured card in five or six layers from front to back, each layer cut as one simple shape with slightly hand-cut edges and a clear soft shadow behind it. A faint card fibre texture. Simplified, slightly playful shapes; no small details, no photographic texture. Warm, bright, friendly colours.',
  storybook: 'A modern flat picture-book painting for young children: simplified shapes, flat areas of colour in matte gouache with a soft visible brush texture, no outlines, no photographic detail. Warm, bright and calm.',
  shapes: 'A clean, flat, geometric cartoon style like a modern animated TV show for preschoolers: everything built from simple geometric shapes with crisp edges, about eight flat colours, a soft gradient in the sky only, no texture, no outlines, no small detail.',
  paper: 'Flat cut-paper collage, made of layered sheets of smooth coloured card. Every area is one solid flat colour: no texture, no grain, no gradients, no brush marks, no outlines. Shapes are simplified into clean cut edges, and each layer (sky, sea, sand, headland, trees, buildings) casts a small soft shadow onto the layer behind it, like paper stacked a few millimetres apart. Bright, warm, clear colours: deep sky blue, teal sea, pale warm sand, leafy greens, crisp white foam. The style of a modern cut-paper animated TV show for kids.',
};
async function drawScene(scene, cast, truth, tries = 3, trees = '', photo = null, lookKey = null, aspect = '16:9') {
  const refs = (scene.in || []).filter((w) => DRAWN.includes(w) && cast[w]?.chosen);
  const look = PLACE_LOOKS[lookKey] || cast.look?.look || 'Soft watercolour with coloured-pencil texture and light pencil outlines, on textured paper.';
  const place = `${truth.place}, Australia. ${String(truth.landform || '').split('. ')[0]}. Colours: ${String(truth.colours || '').slice(0, 120)}.${trees ? ` The only trees: ${trees}.` : ''}`;
  // 1. the place on its own. From a real photo of this exact view when there is one (the model has never seen most
  // places, so text alone gives a generic beach); each retry stays closer to the photo.
  let bg, bgCheck, photoBytes;
  if (photo) {
    photoBytes = Buffer.from(await (await fetch(photo)).arrayBuffer());
    for (let t = 0; t < tries; t++) {
      // Kontext restyles the photo by instruction, so the layout stays put (plain image-to-image either drifted —
      // lighthouse gone, headland reshaped — or stayed a photo).
      bg = await fal('fal-ai/flux-pro/kontext', { image_url: photo, guidance_scale: 3.5 + t, num_images: 1, output_format: 'jpeg', safety_tolerance: '2', aspect_ratio: aspect,
        prompt: aspect === '9:16'
          // the tall version for reels (Jeff, 21 Dec: reels made for the phone, not cut down from the episode): the same
          // flat paper picture, recomposed upright, nothing new in it
          ? `Make a tall upright version of this flat cut-paper picture. Keep exactly the same style, colours and shapes, and the same view: the horizon, the shoreline, the water and any buildings stay as they are, centred. Fill the extra height with more of the same plain sky above and more of the same ground below. Do not add anything that is not in the picture: no lighthouse, no village, no houses, no hills, no boats, no plants, no people, no text.`
          : SIMPLIFY.includes(lookKey)
          ? `Redraw this picture as a cartoon background. ${look} Keep exactly what is in this picture and where it is: the same kind of place (if it is a beach, the sea and the sand stay; if it is a park, the grass stays), the horizon, the shoreline, the skyline and everything big in the view. Only simplify: merge small things into bigger shapes and leave out small details, cars, signs and clutter. Do not add anything that is not in the picture: no new trees, paths, houses, hills or buildings. Remove all people. No text.`
          : lookKey
          // naming landmarks in the prompt made Kontext add them (a lighthouse and village on views that have none), so the
          // flat look traces only what is in the picture
          ? `Turn this picture into a flat cut-paper illustration, tracing exactly what is in it and nothing more. ${look} Every shape stays in the same place and size: the horizon, the shoreline, the water, the sand and its ripples, any buildings and the skyline exactly as they appear. Do not add anything that is not in the picture: no lighthouse, no village, no houses, no hills, no boats, no plants. Remove all people.`
          : `Repaint this photo as a hand-made children's picture-book illustration: ${look} Keep everything exactly where it is: the shoreline, the headland and its shape, the lighthouse, every building, the skyline, the hills on the horizon, every tree and its kind. Change only the medium, not the place. Remove all people.` });
      await track('content', 'fal', 0.04, 1);
      bgCheck = await checkImage(bg, truth, scene.setting || scene.picture, photoBytes).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] }));
      if (bgCheck.pass) break;
    }
  }
  for (let t = 0; !photo && t < tries; t++) {
    const prompt = `${look} A wide 16:9 picture-book landscape with no people in it. ${scene.setting || scene.picture} ${place} Leave open space in the foreground for characters. No text, letters, signs or logos.`;
    bg = await fal('fal-ai/flux-pro/v1.1', { prompt, image_size: { width: 1920, height: 1088 }, num_images: 1, safety_tolerance: '2' });
    await track('content', 'fal', 0.05, 1);
    bgCheck = await checkImage(bg, truth, scene.setting || scene.picture).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] }));
    if (bgCheck.pass) break;
  }
  if (!refs.length) return { bytes: bg, check: bgCheck, via: 'place only' };
  if (photo) { // the place stays exactly as painted from the photo; the cast is laid on top
    const plan = await staging(scene, refs);
    const parts = await Promise.all(plan.map(async (c) => ({ who: c.who, x: c.x, stance: c.stance, png: await cutout(c.who, c.pose, cast) })));
    const bytes = await composite(bg, parts);
    return { bytes, check: bgCheck, via: 'photo, cast cut-outs', background: bgCheck };
  }
  const bgUrl = (await put(`episodes/tmp/bg-${Date.now().toString(36)}.jpg`, bg, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true })).url;
  // 2. the cast into the place. Kontext multi takes at most four pictures, so the characters go in as one cast sheet.
  const sheetUrl = refs.length > 1 ? await castSheet(refs.map((w) => cast[w].chosen)) : cast[refs[0]].chosen;
  const prompt = `Keep the first picture exactly as it is: the same place, trees, sea, sky, colours, paint style and composition. Into it, paint these characters from the second picture (a sheet showing each of them side by side), keeping their faces, hair, clothes and proportions exactly: ${refs.map((w) => WHO_SAYS[w]).join(', ')}. What they are doing: ${scene.picture} They are small in the scene so the place is the star. No text or logos.`;
  let bytes, via;
  try {
    bytes = await fal('fal-ai/flux-pro/kontext/multi', { prompt, image_urls: [bgUrl, sheetUrl], aspect_ratio: '16:9', guidance_scale: 3.5, num_images: 1, output_format: 'jpeg', safety_tolerance: '2' });
    via = 'kontext multi';
  } catch (e) {
    if (e.status !== 404 && e.status !== 422) throw e;
    console.error('episode kontext multi unavailable', e.message);
    bytes = await fal('fal-ai/flux-pro/kontext', { prompt: prompt.replace('from the second picture (a sheet showing each of them side by side)', ''), image_url: bgUrl, aspect_ratio: '16:9', guidance_scale: 3.5, num_images: 1, output_format: 'jpeg', safety_tolerance: '2' });
    via = 'kontext (no cast refs)';
  }
  await track('content', 'fal', 0.04, 1);
  const check = photo ? await checkImage(bytes, truth, scene.picture, photoBytes).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] })) : await checkImage(bytes, truth, scene.picture).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] }));
  return { bytes, check, via: photo ? `${via}, from photo` : via, background: bgCheck };
}



// ---------- cast cut-outs (photo scenes) ----------
// Painting the cast into a scene with an image model repainted the place too (palms, trees, roads, extra vans).
// For photo scenes the place is left untouched: each character is drawn in this scene's pose from their approved
// picture (Kontext, plain background), cut out (BiRefNet), and laid onto the painted place at its own scale.
// Standing height as a share of the frame: Gran tallest, Ruby (8) clearly taller than Sam (6). Crouching or sitting
// figures are drawn shorter in proportion, so a kneeling Sam never ends up taller than a standing Ruby.
const HEIGHT = { gran: 0.46, ruby: 0.37, sam: 0.30, sunny: 0.40 };
// The van is only drawn where the photo shows a road or car park (scene pictures say so); see the brief's scenes.
const STANCE = { standing: 1, walking: 1, crouching: 0.62, kneeling: 0.62, sitting: 0.6 };
async function alphaBox(file, spawn) {
  const run = (args) => new Promise((ok) => { const q = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args); const out = []; let e = ''; q.stdout.on('data', (d) => out.push(d)); q.stderr.on('data', (d) => { e += d; }); q.on('close', () => ok({ out: Buffer.concat(out), err: e })); });
  const info = await run(['-i', file]);
  const m = /, (\d+)x(\d+)/.exec(info.err); if (!m) return null;
  const W = +m[1], H = +m[2];
  const { out } = await run(['-v', 'error', '-i', file, '-vf', 'alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  if (out.length < W * H) return null;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (out[y * W + x] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = (x1 - x0 + 1) & ~1, h = (y1 - y0 + 1) & ~1;
  return `crop=${w}:${h}:${x0}:${y0}`;
}
async function falImage(endpoint, body) { // endpoints that return { image } rather than { images: [] }
  const r = await fetch(`https://fal.run/${endpoint}`, { method: 'POST', headers: { Authorization: `Key ${process.env.FAL_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const url = (await r.json()).image?.url;
  if (!url) throw new Error('fal returned no image');
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}
async function staging(scene, who) {
  const j = await claude({ max_tokens: 600, messages: [{ role: 'user', content: `A still illustration for a children's episode. Scene: ${scene.picture}
Characters in it: ${who.map((w) => WHO_SAYS[w]).join(', ')}.
For each character give a short pose to draw them in on their own (one action, full body, which way they face; nobody touching or holding anyone else, nothing to sit or lean on, no tables, benches or furniture: sitting means sitting on the sand), their stance (standing, walking, crouching, kneeling or sitting), and where they stand across the picture (x from 0 = left edge to 1 = right edge, spread out so nobody overlaps, kept between 0.15 and 0.85).
Reply as JSON only: {"cast": [{"who": "ruby|sam|gran|sunny", "pose": "…", "stance": "standing", "x": 0.0}]}` }] });
  return (jsonOf(j).cast || []).filter((c) => who.includes(c.who));
}
// Each pose is checked before it goes in: one figure only (no second Ruby, no extra children), whole body with both
// arms and legs, nothing added (no tables, benches, people in the van), and still the same character.
const kindOf = (b) => b.slice(0, 4).toString('hex') === '89504e47' ? 'image/png' : b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : 'image/jpeg';
async function checkCutout(png, who, ref) {
  const refBytes = Buffer.from(await (await fetch(ref)).arrayBuffer());
  const j = await claude({ max_tokens: 400, messages: [{ role: 'user', content: [
    { type: 'text', text: 'Reference picture of the character:' }, { type: 'image', source: { type: 'base64', media_type: kindOf(refBytes), data: refBytes.toString('base64') } },
    { type: 'text', text: 'New picture to check:' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } },
    { type: 'text', text: who === 'sunny'
      ? 'Is the new picture exactly one campervan, the same van as the reference (colours, sun on the side), whole van in frame, with nobody inside or around it, no other objects, no badges, logos or number-plate text? Reply JSON only: {"pass": true|false, "problems": ["…"]}'
      : 'Is the new picture exactly one person, clearly the same character as the reference (face, hair, clothes, age), with the whole body in frame, two arms, two hands, two legs, nothing missing or doubled, no other people or animals, and no furniture or objects apart from small things they hold (a notebook, binoculars, a map)? Reply JSON only: {"pass": true|false, "problems": ["…"]}' },
  ] }] });
  return jsonOf(j);
}
async function cutout(who, pose, cast, tries = 3) {
  let png;
  for (let t = 0; t < tries; t++) {
    const drawn = await fal('fal-ai/flux-pro/kontext', { image_url: cast[who].chosen, guidance_scale: 3.5 + t * 0.5, num_images: 1, output_format: 'jpeg', safety_tolerance: '2',
      prompt: who === 'sunny'
        ? `The same campervan, drawn in exactly the same style, colours and details. Now: ${pose}. The whole van in frame, empty with nobody inside, no badges, logos or number plate text, on a plain white background, nothing else in the picture, no shadow.`
        : `The same character, alone, drawn in exactly the same style, with the same face, hair, clothes and proportions. Now: ${pose}. Only this one person, with two arms and two legs, the whole body in frame, on a plain white background, no other people, no furniture, nothing else in the picture, no shadow, no text.` });
    await track('content', 'fal', 0.04, 1);
    const tmp = (await put(`episodes/tmp/pose-${who}-${Date.now().toString(36)}.jpg`, drawn, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true })).url;
    png = await falImage('fal-ai/birefnet/v2', { image_url: tmp, output_format: 'png', refine_foreground: true });
    const ok = await checkCutout(png, who, cast[who].chosen).catch((e) => { console.error('cutout check failed', who, e.message); return { pass: true }; });
    console.log('cutout check', who, ok.pass, (ok.problems || []).join('; ').slice(0, 200));
    if (ok.pass) return png;
    console.error('cutout redraw', who, (ok.problems || []).join('; '));
  }
  return png;
}
async function composite(bg, parts) {
  const { mkdtemp, writeFile: wf, readFile: rf, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawn } = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'comp-'));
  try {
    await wf(join(dir, 'bg.jpg'), bg);
    const ins = ['-i', join(dir, 'bg.jpg')];
    let fc = '[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1[b0]';
    parts.sort((a, b) => (a.who === 'sunny' ? -1 : 0) - (b.who === 'sunny' ? -1 : 0)); // the van behind the people
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      await wf(join(dir, `c${i}.png`), p.png);
      ins.push('-i', join(dir, `c${i}.png`));
      // The cut-out keeps the drawing's whole canvas. Find the figure's own box from its alpha (every pixel read, so it
      // can't silently fail the way cropdetect did), so each figure is scaled by its own height and its feet sit on the ground.
      const box = await alphaBox(join(dir, `c${i}.png`), spawn);
      const h = Math.round(1080 * (HEIGHT[p.who] || 0.36) * (p.who === 'sunny' ? 1 : STANCE[p.stance] || 1)), base = 1080 * (0.95 - (p.who === 'sunny' ? 0.05 : 0.02 * (i % 2)));
      const x = `${Math.round(1920 * Math.min(0.88, Math.max(0.12, Number(p.x) || 0.5)))}-w/2`, y = `${Math.round(base)}-h`;
      fc += `;[${i + 1}:v]format=rgba,${box ? box + ',' : ''}scale=-2:${h}[f${i}];[f${i}]split[s${i}][g${i}]`;
      fc += `;[s${i}]colorchannelmixer=rr=0:gg=0:bb=0:aa=0.28,scale=iw:ih/9,gblur=sigma=8[sh${i}]`;
      fc += `;[b${i}][sh${i}]overlay=x='${x}':y='${Math.round(base)}-h*0.6'[t${i}];[t${i}][g${i}]overlay=x='${x}':y='${y}'[b${i + 1}]`;
    }
    const out = join(dir, 'out.jpg');
    await new Promise((ok, no) => { const p = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-y', ...ins, '-filter_complex', fc, '-map', `[b${parts.length}]`, '-q:v', '2', out]); let e = ''; p.stderr.on('data', (d) => { e = (e + d).slice(-1500); }); p.on('close', (c) => (c ? no(new Error(e)) : ok())); });
    return await rf(out);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// ---------- freely licensed photos (Wikimedia Commons) ----------
const UA = { 'User-Agent': 'SunnyStoriesEpisodeBuilder/1.0 (https://sunnystories.co)' };
const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function commonsCandidates(cats, searches = []) {
  const out = [];
  // categories, and plain searches ("search:Mooloolaba Esplanade") for views a category doesn't cover, like a street
  for (const c of [...cats, ...searches.map((q) => `search:${q}`)]) {
    const u = c.startsWith('search:')
      ? `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=40&gsrsearch=${encodeURIComponent(c.slice(7))}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1920`
      : `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&gcmtitle=Category:${encodeURIComponent(c)}&gcmtype=file&gcmlimit=200&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1920`;
    const j = await (await fetch(u, { headers: UA })).json();
    for (const p of Object.values(j.query?.pages || {})) {
      const i = p.imageinfo?.[0]; if (!i) continue;
      const m = i.extmetadata || {}, lic = strip(m.LicenseShortName?.value);
      if (i.width < 1600 || i.width < i.height * 1.25) continue;           // landscape, big enough
      if (!/CC BY|CC0|Public domain/i.test(lic) || /NC|ND/i.test(lic)) continue; // free for commercial use, edits allowed
      if (out.some((o) => o.title === p.title)) continue;
      out.push({ title: p.title, big: i.thumburl, small: i.thumburl.replace(/\/1920px-/, '/500px-'), source: i.descriptionurl, license: lic, author: strip(m.Artist?.value).slice(0, 120) || 'Wikimedia Commons contributor' });
    }
  }
  return out;
}

/** Claude looks at the candidates and picks one photo per scene that shows that scene's view. */
async function pickPhotos(cands, scenes, place) {
  const content = [];
  // Wikimedia only serves its standard thumbnail widths; anything that doesn't come back as a JPEG is skipped.
  const imgs = await Promise.all(cands.map(async (c) => { const r = await fetch(c.small, { headers: UA }); const b = Buffer.from(await r.arrayBuffer()); return r.ok && b[0] === 0xff && b[1] === 0xd8 ? b : null; }));
  for (let i = cands.length - 1; i >= 0; i--) if (!imgs[i]) { cands.splice(i, 1); imgs.splice(i, 1); }
  cands.forEach((c, i) => { content.push({ type: 'text', text: `Photo ${i + 1}` }); content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imgs[i].toString('base64') } }); });
  content.push({ type: 'text', text: `These are freely licensed photos of ${place}. Each scene of a children's episode will be painted from one photo, so the photo must show the scene's view: the right landmarks, shoreline and trees, in daylight, without people close up, crowds, cars filling the frame or text. A photo can serve several scenes.
SCENES:
${scenes.map((s) => `${s.id}: ${s.setting || s.picture}`).join('\n')}
Reply as JSON only: {"picks": {"<scene id>": {"photo": n or null, "why": "a few words on what the photo shows"}}}. Use null when no photo fits well; a wrong view is worse than none.` });
  const j = await claude({ max_tokens: 1500, messages: [{ role: 'user', content }] });
  return jsonOf(j).picks || {};
}


// ---------- voice auditions ----------
// New candidates for a role from the ElevenLabs voice library (Australian accent, young), each reading that
// character's own lines from this episode, mixed exactly like the episode (same dry room), so they can be compared fairly.
const elevenApi = async (path, opts = {}) => {
  const r = await fetch(`https://api.elevenlabs.io${path}`, { ...opts, headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.json();
};
const AUDITION = {
  // Jeff is happy for Sam and Ruby to sound like young adults (ElevenLabs won't design voices that sound like children).
  sam: { gender: 'male', words: /\b(child|kid|kids|boy|little|cute|cartoon|animation|character|young|youthful|playful|energetic)\b/i,
    design: 'A young adult man in his early twenties with a light, bright, playful voice, quick and bouncy delivery, full of excitement, a friendly Australian accent from Queensland, ideal for an animated character. Clear close studio recording with no room echo.' },
  ruby: { gender: 'female', words: /\b(child|kid|kids|girl|little|cute|cartoon|animation|character|teen|youth|young|youthful|curious)\b/i,
    design: 'A young adult woman in her early twenties with a warm, bright, curious voice, thoughtful and gentle, a friendly Australian accent from Queensland, ideal for an animated character. Clear close studio recording with no room echo.' },
  mum: { gender: 'female', words: /./, queries: ['', 'warm', 'mum', 'friendly'], age: 'middle_aged',
    design: 'A woman in her late thirties with a warm, natural, smiling voice and a gentle sense of humour, a friendly everyday Australian accent from Queensland, talking to her kids on a video call. Clear close studio recording with no room echo.' },
  dad: { gender: 'male', words: /./, queries: ['', 'warm', 'dad', 'friendly'], age: 'middle_aged',
    design: 'A man around forty with a warm, relaxed, cheerful voice, a bit of a dad-joke teller, a friendly everyday Australian accent from Queensland, talking to his kids on a video call. Clear close studio recording with no room echo.' },
};
async function audition(role, script, current = []) {
  const A = AUDITION[role];
  const seen = new Map();
  for (const q of A.queries || ['', A.gender === 'male' ? 'boy' : 'girl', 'kid', 'child']) {
    const qs = new URLSearchParams({ page_size: '40', gender: A.gender, accent: 'australian', sort: 'cloned_by_count' });
    if (q) qs.set('search', q); else qs.set('age', A.age || 'young');
    const j = await elevenApi(`/v1/shared-voices?${qs}`).catch(() => ({ voices: [] }));
    for (const v of j.voices || []) if (!seen.has(v.voice_id) && !current.includes(v.voice_id)) seen.set(v.voice_id, v);
  }
  // Library voices only if they are described as a child or a cartoon character (adult "young" voices don't count).
  const lib = [...seen.values()].filter((v) => A.words.test(`${v.name} ${v.descriptive} ${v.use_case} ${v.description}`))
    .sort((a, b) => (b.cloned_by_count || 0) - (a.cloned_by_count || 0)).slice(0, 3);
  const lines = script.scenes.flatMap((s) => s.lines.filter((l) => l.who === role)).slice(0, 4);
  const cands = [];
  for (const v of lib) {
    const added = await elevenApi(`/v1/voices/add/${v.public_owner_id}/${v.voice_id}`, { method: 'POST', body: JSON.stringify({ new_name: `${role} audition ${v.name}`.slice(0, 60) }) }).catch(() => ({ voice_id: v.voice_id }));
    cands.push({ voiceId: added.voice_id || v.voice_id, name: v.name, about: [v.descriptive, v.use_case].filter(Boolean).join(', ').replace(/_/g, ' ') });
  }
  // Designed voices: made for this character from a description (ElevenLabs Voice Design), saved so they can be used.
  try {
    const text = lines.map((l) => l.text).join(' ').padEnd(110, ' Look at that, Gran! Can we go and see?').slice(0, 900);
    const d = await elevenApi('/v1/text-to-voice/design', { method: 'POST', body: JSON.stringify({ voice_description: A.design, text, model_id: 'eleven_ttv_v3', guidance_scale: 6 }) });
    let k = 0;
    for (const p of (d.previews || []).slice(0, 3)) {
      k++;
      const made = await elevenApi('/v1/text-to-voice', { method: 'POST', body: JSON.stringify({ voice_name: `${CAST[role].name} designed ${Date.now().toString(36)}${k}`, voice_description: A.design, generated_voice_id: p.generated_voice_id }) });
      cands.push({ voiceId: made.voice_id, name: `Designed for ${CAST[role].name} (${k})`, about: 'made from a description of the character' });
    }
  } catch (e) { console.error('voice design', role, e.message); }
  const out = [];
  for (const v of cands) {
    const voiceId = v.voiceId;
    const mix = await castMix(lines.map((l) => ({ text: l.text, voiceId, role: CAST[role].role, who: role })), 'eleven_v4', { room: true }).catch((e) => { console.error('audition', v.name, e.message); return null; });
    if (!mix) continue;
    trackEleven('content', lines.reduce((t, l) => t + l.text.length, 0)).catch(() => {});
    const url = (await put(`episodes/auditions/${role}-${voiceId}.mp3`, mix.mp3, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false, allowOverwrite: true })).url;
    out.push({ voiceId, name: v.name, about: v.about, url });
  }
  return out;
}


// The beach sound at a fixed loudness well under the voices (voices master at about -16 LUFS; the bed sits at -36,
// 20 dB below, there but never in the way). The renderer and the review page both play it as it is.
const BED_LUFS = -40; // Jeff: a touch lower than -36
async function levelBed(bytes) {
  const { mkdtemp, writeFile: wf, readFile: rf, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawn } = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'bed-'));
  try {
    await wf(join(dir, 'in.mp3'), bytes);
    await new Promise((ok, no) => { const p = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-y', '-i', join(dir, 'in.mp3'), '-af', `loudnorm=I=${BED_LUFS}:TP=-9:LRA=7,aresample=44100`, '-b:a', '128k', join(dir, 'out.mp3')]); let e = ''; p.stderr.on('data', (d) => { e = (e + d).slice(-800); }); p.on('close', (c) => (c ? no(new Error(e)) : ok())); });
    return await rf(join(dir, 'out.mp3'));
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// ---------- cards ----------
const C = { deep: '#306ca4', ocean: '#38a2c2', bright: '#40dbe1', ink: '#1a2e3a', paper: '#f5fbfd' };
function card(w, hgt, top, big, small, foot = '') {
  return renderPng(el('div', { width: w, height: hgt, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: `linear-gradient(160deg, #1a4a78 0%, ${C.deep} 55%, ${C.ocean} 100%)`, color: '#fff', padding: 90, boxSizing: 'border-box', textAlign: 'center' },
    el('div', { fontFamily: 'Jakarta', fontSize: w > hgt ? 34 : 44, color: C.bright, letterSpacing: 1 }, top),
    el('div', { fontFamily: 'Fraunces', fontSize: w > hgt ? 110 : 120, lineHeight: 1.05, marginTop: 30, maxWidth: w * 0.8, justifyContent: 'center' }, big),
    el('div', { fontFamily: 'Jakarta', fontSize: w > hgt ? 36 : 46, marginTop: 40, color: 'rgba(255,255,255,0.88)' }, small),
    foot ? el('div', { fontFamily: 'Jakarta', fontSize: w > hgt ? 22 : 28, marginTop: 70, maxWidth: w * 0.8, justifyContent: 'center', color: 'rgba(255,255,255,0.7)' }, foot) : null), w, hgt);
}


// Where a landmark sits in a picture. One look can be well off, so three looks and the middle answer of each.
async function locate(bg, what) {
  const bytes = Buffer.from(await (await fetch(bg)).arrayBuffer());
  const ask = () => claude({ max_tokens: 300, messages: [{ role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type: kindOf(bytes), data: bytes.toString('base64') } },
    { type: 'text', text: `Find ${what} in this picture. Reply JSON only: {"found": true|false, "x": 0.0, "y": 0.0, "groundY": 0.0, "horizonY": 0.0, "shoreY": 0.0} where x and y are the centre of it as fractions of the picture width and height (0,0 top left), groundY is the height (fraction) of open sand or ground near the bottom where people could stand, horizonY is where the sea meets the sky (null if no sea), and shoreY is where the water meets the sand (null if no sea).` },
  ] }] }).then(jsonOf);
  const looks = (await Promise.all([ask(), ask(), ask()].map((p) => p.catch(() => null)))).filter((l) => l?.found);
  const mid = (k) => { const v = looks.map((l) => l[k]).filter((n) => typeof n === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  return looks.length ? { found: true, x: mid('x'), y: mid('y'), groundY: mid('groundY'), horizonY: mid('horizonY'), shoreY: mid('shoreY'), looks: looks.length, spread: +(Math.max(...looks.map((l) => l.x)) - Math.min(...looks.map((l) => l.x))).toFixed(3) } : { found: false };
}

// Storyboard stills for one scene, drawn here (no render machine): one per camera shot, a little way into it.
async function drawBoard(ep, sceneId, n) {
  // loaded only here, so nothing in the storyboard path can stop the rest of this function from starting
  const { Resvg } = await import('@resvg/resvg-js');
  const { planScene, W: SW, H: SH } = await import('../scripts/scene-core.mjs');
  const { defs: puppetDefs } = await import('../scripts/puppets.mjs');
  const FF = process.env.FFMPEG_PATH || 'ffmpeg';
  const img = ep.images?.[sceneId], voice = ep.audio?.scenes?.[sceneId];
  if (!img?.bg || !voice?.url) throw new Error(`Scene ${sceneId} needs its painted place and its voices first`);
  const tag = `${sceneId}-${Date.now().toString(36)}`, bgRaw = `/tmp/bg-${tag}`, bgS = `/tmp/bgs-${tag}.jpg`, bgB = `/tmp/bgb-${tag}.jpg`, vo = `/tmp/vo-${tag}.mp3`;
  await writeFileP(bgRaw, Buffer.from(await (await fetch(img.bg)).arrayBuffer()));
  await writeFileP(vo, Buffer.from(await (await fetch(voice.url)).arrayBuffer()));
  execFileSync(FF, ['-y', '-loglevel', 'error', '-i', bgRaw, '-vf', `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH}`, '-q:v', '3', bgS]);
  execFileSync(FF, ['-y', '-loglevel', 'error', '-i', bgS, '-vf', `gblur=sigma=${ep.images?.[sceneId]?.look ? 1.2 : 7}`, '-q:v', '4', bgB]);
  const S = `data:image/jpeg;base64,${(await readFile(bgS)).toString('base64')}`, B = `data:image/jpeg;base64,${(await readFile(bgB)).toString('base64')}`;
  const { shots, camAt, compose, choices } = planScene({ ep, sceneId, ffmpeg: FF, voiceFile: vo });
  const stills = [];
  stills.choices = choices; // the scene's gestures and listener sounds, for the in/out list on the page
  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i], t = +(sh.from + Math.min(1.2, (sh.to - sh.from) / 2)).toFixed(2), c = camAt(t);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs>${puppetDefs()}</defs>${compose(t, Math.round(t * 25), c, { sharp: S, soft: B }).replace(/ filter="url\(#paper\)"/g, '')}</svg>`;
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: 960 }, font: { fontFiles: ['fraunces-700.ttf', 'patrick-hand-400.ttf'].map((f) => new URL(`../content/fonts/${f}`, import.meta.url).pathname), loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
    const pf = `/tmp/st-${tag}-${i}.png`, jf = `/tmp/st-${tag}-${i}.jpg`;
    await writeFileP(pf, png);
    execFileSync(FF, ['-y', '-loglevel', 'error', '-i', pf, '-q:v', '4', jf]);
    const url = (await put(`episodes/${n}/board-${sceneId}-${tag}-${i}.jpg`, await readFile(jf), { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false })).url;
    stills.push({ url, t, kind: sh.kind });
  }
  return stills;
}

// The YouTube thumbnail: a close-up of one of the kids from a storyboarded scene, with the place's name big and clear.
// EPISODES IN MUSE'S FEED (Muse brief, 26 Dec 2026): the episode becomes a post on Content (ep{n}-youtube), so Jeff
// approves it there and Muse reads it from the feed like everything else: title, description with chapters, tags,
// thumbnail, captions file, 6:00 am Monday, playlist, and the related Short. A new render or new words send an
// approved episode back to Jeff for a fresh OK (Muse sees it as withdrawn until then).
async function episodeToFeed(ep, b, n, thumb) {
  const yt = youtubeText(ep, b, n), posts = await allPosts(), id = `ep${n}-youtube`, shortId = `ep${n}-short`;
  const prev = posts.find((p) => p.id === id), short = posts.find((p) => p.id === shortId);
  const v = ep.video.main;
  const files = [{ label: 'Episode MP4', url: v.url }, thumb && { label: 'Thumbnail', url: thumb }, v.captions && { label: 'Captions .srt', url: v.captions }].filter(Boolean);
  const now = Date.now();
  let next = {
    ...(prev || { id, createdAt: now, contentAt: now, status: 'needs_ok', adEligible: false }),
    where: ['youtube'], kind: 'episode', type: 'episode', episode: n,
    title: `Episode ${n}: ${b.place}`, files, cover: thumb || null,
    caption: yt.description, youtubeTitle: yt.title, tags: yt.tags,
    date: airDate(n), time: '06:00', playlist: "Gran's Van: Season 1", relatedShort: short ? shortId : null, alt: '',
    notes: `Made for kids. Upload the captions file in YouTube Studio: Subtitles, English, Upload file, With timing.${short ? ' Link the Short to this as its related video.' : ''}`,
    updatedAt: now,
  };
  next = stampChange(prev, next, 'claude');
  if (prev && next.contentAt !== prev.contentAt && !['needs_ok', 'posted'].includes(prev.status)) { next.status = 'needs_ok'; next.changedSinceOk = true; }
  await savePost(next);
  if (short && short.relatedEpisode !== id) await savePost({ ...short, relatedEpisode: id, updatedAt: now });
  return next;
}

async function thumbnail(ep, b, n) {
  const { Resvg } = await import('@resvg/resvg-js');
  const { planScene, W: SW, H: SH } = await import('../scripts/scene-core.mjs');
  const { defs: puppetDefs } = await import('../scripts/puppets.mjs');
  const FF = process.env.FFMPEG_PATH || 'ffmpeg';
  const ids = ep.script.scenes.map((s) => s.id).filter((id) => ep.board?.[id]?.stills?.length && ep.images?.[id]?.bg && ep.audio?.scenes?.[id]);
  let pick = null;
  for (const want of [/^close:(sam|ruby)/, /^close:/, /^mid:/, /./]) { for (const id of ids) { const st = ep.board[id].stills.find((x) => want.test(x.kind)); if (st) { pick = { id, t: st.t }; break; } } if (pick) break; }
  if (!pick) throw new Error('No storyboard to take a thumbnail from');
  const tag = `th-${Date.now().toString(36)}`, bgRaw = `/tmp/${tag}-bg`, bgS = `/tmp/${tag}-s.jpg`, bgB = `/tmp/${tag}-b.jpg`, vo = `/tmp/${tag}.mp3`;
  await writeFileP(bgRaw, Buffer.from(await (await fetch(ep.images[pick.id].bg)).arrayBuffer()));
  await writeFileP(vo, Buffer.from(await (await fetch(ep.audio.scenes[pick.id].url)).arrayBuffer()));
  execFileSync(FF, ['-y', '-loglevel', 'error', '-i', bgRaw, '-vf', `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH}`, '-q:v', '3', bgS]);
  execFileSync(FF, ['-y', '-loglevel', 'error', '-i', bgS, '-vf', `gblur=sigma=${ep.images?.[pick.id]?.look ? 1.2 : 7}`, '-q:v', '4', bgB]);
  const S = `data:image/jpeg;base64,${(await readFile(bgS)).toString('base64')}`, B = `data:image/jpeg;base64,${(await readFile(bgB)).toString('base64')}`;
  const { camAt, compose } = planScene({ ep, sceneId: pick.id, ffmpeg: FF, voiceFile: vo });
  const font = new URL('../content/fonts/fraunces-700.ttf', import.meta.url).pathname;
  const name = escX(b.place.replace(/ Beach$/, ''));
  const size = name.length > 14 ? 150 : 190;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs>${puppetDefs()}<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#1a2e3a" stop-opacity="0"/><stop offset="1" stop-color="#1a2e3a" stop-opacity="0.75"/></linearGradient></defs>
    ${compose(pick.t, Math.round(pick.t * 25), camAt(pick.t), { sharp: S, soft: B }).replace(/ filter="url\(#paper\)"/g, '')}
    <rect width="${SW}" height="${SH}" fill="url(#fade)"/>
    <text x="90" y="${SH - 120}" font-family="Fraunces" font-size="${size}" fill="#fff" stroke="#1a2e3a" stroke-width="10" paint-order="stroke" letter-spacing="-2">${name}</text>
    <rect x="90" y="70" rx="34" width="440" height="80" fill="#f2d58a"/><text x="310" y="124" text-anchor="middle" font-family="Fraunces" font-size="44" fill="#1a2e3a">Gran's Van · Ep ${n}</text></svg>`;
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1280 }, font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
  const pf = `/tmp/${tag}.png`, jf = `/tmp/${tag}.jpg`;
  await writeFileP(pf, png);
  execFileSync(FF, ['-y', '-loglevel', 'error', '-i', pf, '-q:v', '2', jf]); // YouTube asks for under 2 MB
  return (await put(`episodes/${n}/thumbnail.jpg`, await readFile(jf), { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false, allowOverwrite: true })).url;
}
const escX = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Staging for one scene, drafted by Claude from the painted place and the lines (reviewed by Jeff before anything renders).
const PEOPLE = ['gran', 'ruby', 'sam'];
const PROPS = ['turtle', 'shell', 'leaf', 'fish', 'feather', 'crab', 'starfish', 'flower', 'banksia', 'rock']; // scripts/scenery.mjs
const MOVE_KINDS = ['prop', 'point', 'open', 'wave', 'cheer', 'shrug', 'nod', 'write', 'binoculars', 'wow', 'think', 'laugh', 'jump', 'crouch', 'lookup', 'lookdown', 'shiver', 'walkin', 'walkto', 'walkout', 'turn', 'drive'];
const SETTINGS = ['beach', 'river', 'bush', 'rainforest', 'desert', 'snow', 'rain', 'night', 'city', 'indoor', 'lookout'];
async function draftStage(scene, bgUrl, note = '') {
  const bytes = Buffer.from(await (await fetch(bgUrl)).arrayBuffer());
  const lines = scene.lines.map((l, i) => `${i}. ${l.who}: ${l.text}`).join('\n');
  const j = jsonOf(await claude({ max_tokens: 1500, messages: [{ role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type: kindOf(bytes), data: bytes.toString('base64') } },
    { type: 'text', text: `You stage a scene of a children's cut-paper puppet show over this painted background (a real place). The cast: Gran (grandmother), Ruby (8), Sam (6), and Gran's butter-yellow campervan ("sunny", only if the scene describes the van, and only where it can sit on a road or car park in the picture, never on sand or grass).

Scene: ${scene.title}. ${scene.picture || ''}${note ? `\nJeff's notes on the last staging (follow them): ${note}` : ''}
Lines (numbered):
${lines}

Decide:
- who is in shot (anyone who speaks, plus anyone the picture description includes; narration alone needs nobody unless the description says so)
- where each stands: x as a fraction of the width (0.08 to 0.92), people at least 0.1 apart, all standing on the open ground in the foreground; facing 1 = looking right, -1 = looking left (towards each other or towards what they talk about)
- the van, if in the scene: x of its centre (it is about 0.5 of the width long, keep it clear of the people) and facing; it can "drive" (moves away along the road)
- mark: if a line talks about something visible in the picture (a lighthouse, a river mouth, the headland, the pines), a short description of that thing as it looks in this picture, else null. Stand anyone who points at it so the thing is in front of them, with people on either side of it where possible
- setting: one of beach, river, bush, rainforest, desert, snow, rain, night, city, indoor, lookout (it adds that place's own life: sea sparkle and gulls, falling leaves and butterflies, drips, dust and a hawk, snowfall, rain, stars and fireflies, dust in the light)
- groundY: where their feet should stand, as a fraction of the height (0.86 to 0.97), on the nearest open ground: a path, a lookout platform, sand, a floor. Never on water, a wall or a cliff edge
- size: 1 normally; 0.8 if the open ground is far off and people would look too big; 1.15 for a close, intimate place
- moves, by line number (from, to):
  gestures: point (at the mark, only when the words point at it), open (an open-arm "this place" gesture), wave (hello or goodbye), cheer (delight), shrug (not sure), nod (agreeing), write (Ruby writing in her notebook), binoculars (Sam looking at something far off)
  faces and bodies: wow (amazed), think (wondering), laugh, jump (excited), crouch (ONLY to pick up or look closely at something on the ground that the lines mention; never just to vary the staging), lookup (something tall or in the sky), lookdown, shiver (cold or wet)
  close-ups: prop (a close look at a real thing from the place while a line talks about it: what = one of ${PROPS.join(', ')}; only when that thing is true to this place and in the words; at most one per scene)${scene.closeLook ? `. The script asks for a close look at a ${scene.closeLook} in this scene` : ''}
  moving: walkin (arriving at the start: fromX where they walk in from, at seconds, dur seconds), walkto (from a line, walk to toX), walkout (from a line, leave the frame), turn (from a line, face the other way: facing 1 or -1), drive (the van leaving: at seconds from the start, dur seconds)
- life: far-off background life, ONLY where this picture really shows it (look carefully; null for anything not clearly there): {"boatY": the height (fraction) of a visible open-sea horizon line where sea meets SKY directly (null if the horizon is hidden behind land, headlands, trees or buildings, or there is no open sea), "surfer": {"x","y"} a point well inside open water, away from any shore or sand (null if none)}. When unsure, null.
Pick moves that fit the words and the place, and give each of the three their own reactions. Keep it natural: one or two moves on most lines that have any, never a busy scene, and at most one walk per person.

Reply JSON only: {"cast": {"gran": {"x": 0.3, "facing": 1}}, "van": null or {"x": 0.6, "facing": -1}, "mark": "…" or null, "setting": "beach", "groundY": 0.95, "size": 1, "moves": [{"who": "sam", "kind": "walkin", "fromX": 0.9, "at": 0.2, "dur": 2.4}, {"who": "gran", "kind": "point", "from": 4, "to": 6}, {"who": "ruby", "kind": "wow", "from": 5}], "life": {"boatY": null, "surfer": null}, "why": "one sentence on the staging"}` },
  ] }] }));
  // tidy: only known cast, sensible numbers
  const cast = {};
  for (const [w, c] of Object.entries(j.cast || {})) if (PEOPLE.includes(w)) cast[w] = { x: Math.min(0.92, Math.max(0.08, Number(c.x) || 0.5)), facing: c.facing < 0 ? -1 : 1 };
  const n = scene.lines.length;
  const moves = (j.moves || []).filter((m) => (m.kind === 'prop' ? PROPS.includes(m.what) : (cast[m.who] || (m.who === 'sunny' && j.van))) && MOVE_KINDS.includes(m.kind)
      && !(m.kind === 'binoculars' && m.who !== 'sam') && !(m.kind === 'write' && m.who !== 'ruby'))
    .map((m) => ['walkin', 'drive'].includes(m.kind) ? m : { ...m, from: Math.max(0, Math.min(n - 1, m.from | 0)), to: Math.max(0, Math.min(n - 1, (m.to ?? m.from) | 0)),
      ...(m.toX != null ? { toX: Math.min(1.2, Math.max(-0.2, Number(m.toX) || 0.5)) } : {}) });
  const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return { cast, van: j.van ? { x: Math.min(0.85, Math.max(0.15, Number(j.van.x) || 0.5)), facing: j.van.facing < 0 ? -1 : 1 } : null, mark: j.mark || null, moves,
    life: (() => { const L = j.life || {}, f = (v) => (Number.isFinite(Number(v)) && v !== null ? Math.min(0.95, Math.max(0.05, Number(v))) : null);
      const out = { boatY: f(L.boatY), surfer: L.surfer && f(L.surfer.x) != null && f(L.surfer.y) != null ? { x: f(L.surfer.x), y: f(L.surfer.y) } : null };
      return out.boatY == null && !out.surfer ? false : out; })(),
    env: SETTINGS.includes(j.setting) ? j.setting : 'none', groundY: num(j.groundY, 0.86, 0.97, 0.955), size: num(j.size, 0.75, 1.2, 1), why: j.why || '' };
}

// ---------- lip sync: where each line really is in a scene's voice track ----------
// ElevenLabs speech-to-text gives every word with its time; the words are matched to the script's lines in order,
// so each line gets its true start and end (and its words, for mouths that close between words).
const normW = (w) => String(w).toLowerCase().replace(/[^a-z0-9']/g, '');
async function alignScene(audioUrl, lines) {
  const bytes = Buffer.from(await (await fetch(audioUrl)).arrayBuffer());
  const fd = new FormData();
  fd.append('model_id', 'scribe_v1'); fd.append('timestamps_granularity', 'word'); fd.append('tag_audio_events', 'false'); fd.append('language_code', 'en');
  fd.append('file', new Blob([bytes], { type: 'audio/mpeg' }), 'scene.mp3');
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
  if (!r.ok) throw new Error(`ElevenLabs speech-to-text ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const words = ((await r.json()).words || []).filter((w) => w.type === 'word' && normW(w.text));
  const secs = words.length ? words.at(-1).end : 0;
  await track('content', 'eleven-stt', (secs / 3600) * 0.4, Math.round(secs)).catch(() => {});
  // walk the heard words and the script's words together; each script word claims the best match a short way ahead
  const want = lines.map((l) => l.text.split(/\s+/).map(normW).filter(Boolean));
  let k = 0; const out = [];
  for (let i = 0; i < lines.length; i++) {
    const hit = [];
    for (let q = 0; q < want[i].length; q++) {
      const w = want[i][q];
      let found = -1;
      for (let j = k; j < Math.min(words.length, k + 6); j++) if (normW(words[j].text) === w) { found = j; break; }
      // heard differently ("east" as "yeast"): take the next heard word if it isn't the script's next word
      if (found < 0 && k < words.length && normW(words[k].text) !== want[i][q + 1] && words[k].start - (hit.at(-1)?.end ?? words[k].start) < 1.2) found = k;
      if (found >= 0) { hit.push({ ...words[found], said: w }); k = found + 1; }
    }
    // a line nobody matched keeps the gap between its neighbours
    out.push({ who: lines[i].who, start: hit[0]?.start ?? null, end: hit.at(-1)?.end ?? null, words: hit.map((w) => [+w.start.toFixed(3), +w.end.toFixed(3), w.said]), matched: hit.length / Math.max(1, want[i].length) });
  }
  out.forEach((t, i) => { if (t.start == null) { t.start = out[i - 1]?.end ?? 0; t.end = out.slice(i + 1).find((x) => x.start != null)?.start ?? secs; } });
  return out;
}

// ---------- redo one line: three new takes, then the chosen take spliced into the scene's voice track ----------
const FFX = () => process.env.FFMPEG_PATH || 'ffmpeg';
const ffx = (args) => execFileSync(FFX(), ['-y', '-hide_banner', '-loglevel', 'error', ...args]);
const loud = (file, from, to) => { // integrated loudness of part of a file
  const out = execFileSync('bash', ['-c', `"${FFX()}" -hide_banner ${from != null ? `-ss ${from} -to ${to}` : ''} -i "${file}" -af ebur128 -f null - 2>&1 | tail -12`], { encoding: 'utf8' });
  return Number(/I:\s+(-?[\d.]+) LUFS/.exec(out)?.[1]);
};
const durOf = (file) => { const o = execFileSync('bash', ['-c', `"${FFX()}" -hide_banner -i "${file}" 2>&1 | grep Duration || true`], { encoding: 'utf8' });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(o); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
async function lineTakes(ep, n, sceneId, i, text, texts) {
  const sc = ep.script.scenes.find((x) => x.id === sceneId), l = sc?.lines?.[i];
  if (!l) throw new Error('No such line');
  const v = await voices();
  // texts: up to three different spellings, one take each, to compare how a word is said
  const says = (Array.isArray(texts) && texts.length ? texts.slice(0, 3) : [text || l.text, text || l.text, text || l.text]).map((x) => String(x || l.text).slice(0, 600));
  const say = says[0];
  const takes = await Promise.all(says.map(async (say, k) => {
    const out = await castMix([{ text: say, voiceId: v[l.who] || v.narrator, role: CAST[l.who]?.role || 'narrator', who: l.who }], 'eleven_v4', { room: true });
    return { url: (await put(`episodes/${n}/take-${sceneId}-${i}-${Date.now().toString(36)}${k}.mp3`, out.mp3, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url, text: say };
  }));
  trackEleven('content', says.join('').length).catch(() => {});
  return takes;
}
async function spliceTake(ep, n, sceneId, i, takeUrl, redo) {
  const cur = ep.audio.scenes[sceneId], sc = ep.script.scenes.find((x) => x.id === sceneId);
  // redo: start again from the recording before any splice, so an earlier splice's edges never stay in
  const baseUrl = redo && cur.prev ? cur.prev : cur.url;
  const timings = redo && cur.prev ? (await alignScene(baseUrl, sc.lines)).map(({ who, start, end, words }) => ({ who, start, end, words })) : cur.timings;
  const t = timings?.[i];
  if (!t) throw new Error('Time the scene first (action align)');
  const tag = `/tmp/sp-${Date.now().toString(36)}`;
  await writeFileP(`${tag}-o.mp3`, Buffer.from(await (await fetch(baseUrl)).arrayBuffer()));
  await writeFileP(`${tag}-t.mp3`, Buffer.from(await (await fetch(takeUrl)).arrayBuffer()));
  // cut the whole gap around the old line, not just its timed words: word timings start late on soft
  // sounds (an "s", an "f"), and a leftover start of the old line before the new take sounds like a stutter
  const prevT = timings[i - 1], next = timings[i + 1];
  const from = Math.max(0, prevT ? Math.max(prevT.end + 0.08, t.start - 0.35) : t.start - 0.35);
  const to = Math.min(next ? next.start - 0.08 : durOf(`${tag}-o.mp3`), t.end + 0.25);
  const gapBefore = Math.max(0.12, t.start - from), gapAfter = Math.max(0.12, to - t.end);
  // the take, trimmed to its speech, faded at its edges, padded to keep the old pauses, matched in loudness
  ffx(['-i', `${tag}-t.mp3`, '-af', `silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse,aresample=44100,afade=t=in:d=0.012,areverse,afade=t=in:d=0.02,areverse,adelay=${Math.round(gapBefore * 1000)}:all=1,apad=pad_dur=${gapAfter.toFixed(3)}`, '-ac', '2', `${tag}-t.wav`]);
  const want = loud(`${tag}-o.mp3`, t.start, t.end), have = loud(`${tag}-t.wav`);
  const gain = Number.isFinite(want) && Number.isFinite(have) ? Math.max(-12, Math.min(12, want - have)) : 0;
  ffx(['-i', `${tag}-o.mp3`, '-i', `${tag}-t.wav`, '-filter_complex',
    `[0:a]aresample=44100,aformat=channel_layouts=stereo,asplit[a][b];[a]atrim=0:${from},asetpts=N/SR/TB,areverse,afade=t=in:d=0.012,areverse[pre];[b]atrim=${to},asetpts=N/SR/TB,afade=t=in:d=0.012[post];[1:a]volume=${gain.toFixed(2)}dB,aformat=channel_layouts=stereo[mid];[pre][mid][post]concat=n=3:v=0:a=1[o]`,
    '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '192k', `${tag}-n.mp3`]);
  const url = (await put(`episodes/${n}/audio-${sceneId}-${Date.now().toString(36)}.mp3`, await readFile(`${tag}-n.mp3`), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
  const heard = await alignScene(url, sc.lines);
  return { ...cur, url, seconds: +durOf(`${tag}-n.mp3`).toFixed(1), prev: baseUrl, take: { ...(cur.take || {}), [i]: takeUrl }, timings: heard.map(({ who, start, end, words }) => ({ who, start, end, words })), aligned: Date.now() };
}

// The five stages Jeff and Claude work through for every episode (the tracker on /episode), and which actions belong to each.
const STAGE_OF = { truth: 'brief', script: 'script', lines: 'script', audio: 'voices', align: 'voices', lineTakes: 'voices', useTake: 'voices', audition: 'voices', useVoice: 'voices', levelBed: 'voices', setAudio: 'voices',
  backgrounds: 'storyboard', readNote: 'storyboard', editBackground: 'storyboard', mark: 'storyboard', stage: 'storyboard', setStage: 'storyboard', board: 'storyboard', photo: 'storyboard', commonsPhotos: 'storyboard', look: 'storyboard', images: 'storyboard',
  cards: 'cut', savePreview: 'cut', episodeSettings: 'cut', saveVideo: 'cut', saveSceneVideo: 'cut', renderLog: 'cut', museHandover: 'muse', museStatus: 'muse', toFeed: 'muse', act: 'storyboard', undoStage: 'storyboard', chooseLook: 'storyboard', useAlt: 'storyboard', addTake: 'voices', setPlace: 'storyboard', setSky: 'storyboard', undoContinuity: 'storyboard', setPalette: 'storyboard', reactions: 'voices', score: 'cut' };
const firstMonday = '2027-01-04';
const airDate = (n) => { const d = new Date(`${firstMonday}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7 * (n - 1)); return d.toISOString().slice(0, 10); };
const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// The YouTube words for Muse: title, description (with chapters and photo credits), tags. No prices, no offers.
function youtubeText(ep, b, n) {
  const sc = ep.script || {}, place = b.place, credits = ep.cards?.credits || [];
  const title = `${sc.title || place} | Gran's Van, Episode ${n} | Sunny Stories`.slice(0, 100);
  const chapters = (ep.video?.main?.chapters || []).map((c) => `${mmss(c.at)} ${c.title}`);
  const description = [
    sc.logline || '',
    '',
    `Place ${n} of 52: ${place}, ${b.state}. Gran, Ruby and Sam visit a real Australian place every Monday, and learn something true about it.`,
    sc.notebook ? `\nRuby's notebook this week: ${sc.notebook}` : '',
    '',
    `Learn the place with your kids, with facts for ages 5 to 7 and 8 to 11 and a printable activity page: https://sunnystories.co`,
    chapters.length ? `\nChapters\n${chapters.join('\n')}` : '',
    credits.length ? `\nPaintings based on photos by ${credits.join(', ')}, Wikimedia Commons.` : '',
    '\nNew episode every Monday.',
  ].filter((x) => x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const tags = ["Gran's Van", 'Sunny Stories', 'kids', 'Australia', 'learning for kids', 'Australian places', place, b.area, b.state, 'Gran Ruby and Sam', 'family'].filter(Boolean);
  const shortTitle = `${place}: ${sc.question || sc.title || 'a new place every Monday'}`.slice(0, 95) + ' #Shorts';
  return { title, description, tags, shortTitle, shortDescription: `${sc.logline || ''}\nFull episode on our channel. New place every Monday.\nhttps://sunnystories.co`.trim() };
}

// Admin > Episodes: every week of the season with where its episode is (the same six stages as the tracker on /episode).
function stageOf(e) {
  if (!e) return { key: 'brief', label: 'Not started', state: 'wait' };
  const sc = e.script, ids = sc?.scenes?.map((s) => s.id) || [], ap = e.approvals || {}, m = e.muse || {};
  const audio = ids.length && ids.every((id) => e.audio?.scenes?.[id]);
  const boards = ids.filter((id) => e.board?.[id]).length, okd = ids.filter((id) => e.stage?.[id]?.ok).length;
  const later = (k, x) => ap[k]?.ok || (ap[k] === undefined && x);
  if (!e.truth) return { key: 'brief', label: 'Brief with Claude', state: 'claude' };
  if (!sc) return { key: 'script', label: 'Script being written', state: 'claude' };
  if (!later('script', audio)) return ap.script?.note ? { key: 'script', label: 'Script: rewriting', state: 'claude' } : { key: 'script', label: 'Read the script', state: 'you' };
  if (!audio) return { key: 'voices', label: 'Recording voices', state: 'claude' };
  if (!later('voices', boards > 0)) return ap.voices?.note ? { key: 'voices', label: 'Redoing lines', state: 'claude' } : { key: 'voices', label: 'Listen to the voices', state: 'you' };
  const cut = e.video?.main?.final;
  if (!cut && okd < ids.length) return boards < ids.length ? { key: 'storyboard', label: `Storyboard ${boards} of ${ids.length}`, state: 'claude' } : { key: 'storyboard', label: `Storyboard: ${okd} of ${ids.length} approved`, state: 'you' };
  if (!cut) return { key: 'cut', label: 'Rendering', state: 'claude' };
  if (!ap.cut?.ok) return ap.cut?.note ? { key: 'cut', label: 'Fixing the cut', state: 'claude' } : { key: 'cut', label: 'Watch the final cut', state: 'you' };
  if (m.liveAt) return { key: 'done', label: 'Live on YouTube', state: 'done' };
  return { key: 'muse', label: m.scheduledAt ? 'Scheduled by Muse' : m.handedAt ? 'With Muse' : 'Hand to Muse', state: m.handedAt ? 'claude' : 'you' };
}
async function seasonList() {
  const keys = SEASON.map((p) => KEY(p.n));
  const eps = await redis.mget(...keys);
  return SEASON.map((p, i) => ({ n: p.n, name: p.name, state: p.state, leg: p.leg, date: p.date, ready: !!SLUGS[p.n], started: !!eps[i], stage: stageOf(eps[i]), youtube: eps[i]?.muse?.youtube || null }));
}

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method === 'GET' && req.query.list) return res.json({ episodes: await seasonList() });
  const n = Number(req.query.n || req.body?.n || 1);
  const ep = (await redis.get(KEY(n))) || { n };
  // Steps can run side by side (audio and pictures), so each save merges only its own fields into the latest copy.
  const save = async (patch) => { Object.assign(ep, patch); const now = (await redis.get(KEY(n))) || { n }; await redis.set(KEY(n), { ...now, ...patch, updatedAt: Date.now() }); };
  if (req.method === 'GET') return res.json({ ...ep, voices: (await redis.get('season_voices')) || {}, auditions: (await redis.get('season_auditions')) || {}, theme: (await redis.get('season_theme')) || null, song: (await redis.get('season_song')) || null, cues: (await redis.get('season_cues')) || {}, reactions: (await redis.get('season_reactions')) || {}, costs: (await redis.hgetall(`episode_cost_${n}`).catch(() => null)) || {}, brief: await brief(n).then((x) => ({ place: x.place, state: x.state, area: x.area, segments: x.segments || null, airDate: airDate(n) })).catch(() => null) });
  const { action, only } = req.body || {};
  // every paid call made while this runs also counts towards this episode's stage (shown on the tracker)
  return costScope.run({ key: `episode_cost_${n}`, stage: STAGE_OF[action] || 'other' }, async () => {
  try {
    const b = await brief(n);
    if (action === 'truth') {
      const truth = await researchPlace({ name: b.place, area: b.area, state: b.state, desc: b.premise });
      await save({ truth });
      return res.json({ truth });
    }
    if (action === 'script') {
      if (!ep.truth) return res.status(409).json({ error: 'Research the place first' });
      const notes = req.body.notes ? String(req.body.notes).slice(0, 2000) : '';
      // notes on a script that exists: the story editor revises it (keeping what works); otherwise a fresh draft, then the editor's pass
      let script = notes && ep.script && !req.body.fresh ? ep.script : await writeScript(b, ep.truth);
      script = await storyEdit(script, b, notes);
      let problems = await checkScript(script, b);
      if (problems.length) { // one rewrite with the problems named
        script = await storyEdit(script, b, `Fix these fact or safety problems, changing as little as possible: ${problems.map((p) => `"${p.line}": ${p.why}`).join('; ')}`);
        problems = await checkScript(script, b);
      }
      const cl = script.closeLook; if (cl?.what && PROPS.includes(cl.what)) { const sc = script.scenes.find((x) => x.id === cl.scene); if (sc) sc.closeLook = cl.what; }
      const words = script.scenes.reduce((t, s) => t + s.lines.reduce((u, l) => u + l.text.split(/\s+/).length, 0), 0);
      // a revision keeps what still fits: the places (scene ids carry over) and the recordings of scenes whose lines didn't change
      const same = (a, c) => JSON.stringify((a?.lines || []).map((l) => [l.who, l.text])) === JSON.stringify((c?.lines || []).map((l) => [l.who, l.text]));
      const keepAudio = ep.audio ? { ...ep.audio, scenes: Object.fromEntries(Object.entries(ep.audio.scenes || {}).filter(([id]) => same(ep.script?.scenes.find((x) => x.id === id), script.scenes.find((x) => x.id === id)))) } : null;
      await save({ script, scriptPrev: ep.script || null, scriptCheck: { problems, words, story: script.story || null, at: Date.now() }, audio: keepAudio, images: ep.images || null, approvals: { ...(ep.approvals || {}), script: null, voices: null, cut: null } });
      return res.json({ script, problems, words });
    }
    if (action === 'lines') { // an edited script: replace the spoken lines (and title/logline) of named scenes
      if (!ep.script) return res.status(409).json({ error: 'Write the script first' });
      const { scenes = [], title, logline, story, review } = req.body;
      const before = JSON.parse(JSON.stringify(ep.script)), changed = [];
      for (const e of scenes) {
        const s = ep.script.scenes.find((x) => x.id === e.id);
        if (s && Array.isArray(e.lines) && JSON.stringify(s.lines.map((l) => [l.who, l.text])) !== JSON.stringify(e.lines.map((l) => [l.who, l.text]))) changed.push(s.id);
        if (s && Array.isArray(e.lines)) s.lines = e.lines.filter((l) => CAST[l.who] && l.text).map((l) => ({ who: l.who, text: String(l.text).slice(0, 600) }));
        if (s && e.picture) s.picture = String(e.picture).slice(0, 800);
        if (s && e.title && e.title !== s.title) { // a renamed scene: its YouTube chapter follows, no re-render needed
          const was = s.title; s.title = String(e.title).slice(0, 80);
          const ch = ep.video?.main?.chapters; if (ch) for (const c of ch) if (c.title === was) c.title = s.title;
        }
      }
      if (title) ep.script.title = title;
      if (logline) ep.script.logline = logline;
      const problems = await checkScript(ep.script, b);
      const words = ep.script.scenes.reduce((t, s) => t + s.lines.reduce((u, l) => u + l.text.split(/\s+/).length, 0), 0);
      // changed lines need new recordings (the rest keep theirs); review:true sends the script back to Jeff to read
      const audio = ep.audio && changed.length ? { ...ep.audio, scenes: Object.fromEntries(Object.entries(ep.audio.scenes || {}).filter(([id]) => !changed.includes(id))) } : ep.audio;
      const approvals = review ? { ...(ep.approvals || {}), script: null, voices: null, cut: null } : ep.approvals;
      await save({ script: ep.script, scriptPrev: changed.length ? before : ep.scriptPrev || null, scriptCheck: { problems, words, edited: true, changed: changed.length ? changed : ep.scriptCheck?.changed || [], story: story || ep.scriptCheck?.story || null, at: Date.now() }, ...(audio ? { audio } : {}), ...(approvals ? { approvals } : {}), ...(ep.video ? { video: ep.video } : {}) });
      return res.json({ problems, words, changed });
    }
    if (action === 'audio') {
      if (!ep.script) return res.status(409).json({ error: 'Write the script first' });
      const v = await voices();
      const audio = ep.audio || { scenes: {} };
      const todo = ep.script.scenes.filter((s) => !only || only.includes(s.id));
      for (const s of todo) {
        const lines = s.lines.map((l) => ({ text: l.text, voiceId: v[l.who] || v.narrator, role: CAST[l.who]?.role || 'narrator', who: l.who }));
        const out = await castMix(lines, 'eleven_v4', { room: true });
        trackEleven('content', lines.reduce((t, l) => t + l.text.length, 0)).catch(() => {});
        const url = (await put(`episodes/${n}/audio-${s.id}-${Date.now().toString(36)}.mp3`, out.mp3, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
        // the mixer knows where it put each line; speech-to-text then pins each word, for exact lip sync
        const heard = await alignScene(url, s.lines).catch((e) => { console.error('align', s.id, e.message); return null; });
        audio.scenes[s.id] = { url, seconds: out.seconds, master: out.master, report: out.report, timings: heard ? heard.map(({ who, start, end, words }) => ({ who, start, end, words })) : out.timings };
        await save({ audio });
      }
      if (!audio.bed) {
        const bed = await ambience(`${b.place}: small waves on a sandy beach at a river mouth, a few seagulls far off, light sea breeze`, 22).catch((e) => { console.error('episode bed', e.message); return null; });
        if (bed) audio.bed = (await put(`episodes/${n}/bed-${Date.now().toString(36)}.mp3`, await levelBed(bed), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false, allowOverwrite: true })).url;
      }
      await save({ audio });
      return res.json({ audio });
    }
    if (action === 'images') {
      if (!ep.script || !ep.truth) return res.status(409).json({ error: 'Script and truth sheet first' });
      const cast = (await redis.get('season_cast')) || {};
      if (!DRAWN.every((w) => cast[w]?.chosen)) return res.status(409).json({ error: 'Approve the cast first' });
      const images = ep.images || {};
      const todo = ep.script.scenes.filter((s) => !only || only.includes(s.id));
      let i = 0;
      const worker = async () => { while (i < todo.length) { const s = todo[i++];
        const { bytes, check, via, background } = await drawScene(s, cast, ep.truth, 3, b.trees, ep.photos?.[s.id]?.url);
        const url = (await put(`episodes/${n}/scene-${s.id}-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false })).url;
        images[s.id] = { url, pass: check.pass, problems: check.problems, via, backgroundPass: background?.pass };
      } };
      await Promise.all([worker(), worker(), worker(), worker()]);
      await save({ images });
      return res.json({ images });
    }
    if (action === 'backgrounds') { // the place alone (painted from its photo), for the puppet renderer
      if (!ep.script || !ep.truth) return res.status(409).json({ error: 'Script and truth sheet first' });
      const images = ep.images || {};
      // look: a place style from PLACE_LOOKS (else the season's painted look); trial: keep it beside the current
      // background (images[id].alt[look]) to compare, without changing what renders
      const { look: lookKey, trial } = req.body;
      if (lookKey && !PLACE_LOOKS[lookKey]) return res.status(400).json({ error: `look: ${Object.keys(PLACE_LOOKS).join(', ')}` });
      const todo = ep.script.scenes.filter((s) => !only || only.includes(s.id));
      await Promise.all(todo.map(async (s) => {
        // src {sceneId: url}: restyle from that picture instead of the scene photo (e.g. the approved painting, whose layout is already right)
        const src = req.body.src?.[s.id] && /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(req.body.src[s.id]) ? req.body.src[s.id] : ep.photos?.[s.id]?.url;
        const tall = req.body.aspect === '9:16'; // images[id].tall: the upright place for reels, made from the approved flat picture
        const { bytes, check } = await drawScene({ ...s, in: [] }, {}, ep.truth, 3, b.trees, tall ? (req.body.src?.[s.id] ? src : images[s.id]?.bg) : src, lookKey, tall ? '9:16' : '16:9');
        const bg = (await put(`episodes/${n}/bg-${s.id}-${tall ? 'tall' : lookKey || 'paint'}-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false })).url;
        const cur = images[s.id] || {};
        images[s.id] = tall ? { ...cur, tall: { bg, pass: check?.pass, problems: check?.problems, at: Date.now() } } : trial ? { ...cur, alt: { ...(cur.alt || {}), [lookKey || 'paint']: { bg, pass: check?.pass, problems: check?.problems, at: Date.now() } } }
          : { ...cur, bg, bgPass: check?.pass, bgProblems: check?.problems, look: lookKey || null, preContinuity: undefined, matchedAt: undefined, sky: undefined };
      }));
      await save({ images });
      return res.json({ images });
    }
    if (action === 'themeTry') { // the show's theme: instrumental options from ElevenLabs music, kept for the season (Redis season_theme)
      const { prompt, seconds = 30, count = 2 } = req.body;
      const brief = String(prompt || '').slice(0, 1500);
      if (!brief) return res.status(400).json({ error: 'A brief for the music' });
      const made = await Promise.all(Array.from({ length: Math.min(2, Number(count) || 2) }, async (_, k) => {
        const r = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: brief, music_length_ms: Math.round(Math.min(60, Math.max(10, Number(seconds))) * 1000), force_instrumental: true }) });
        if (!r.ok) throw new Error(`ElevenLabs music ${r.status}: ${(await r.text()).slice(0, 200)}`);
        const buf = Buffer.from(await r.arrayBuffer());
        return { url: (await put(`season/theme-${Date.now().toString(36)}${k}.mp3`, buf, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url, prompt: brief, seconds: Number(seconds), at: Date.now() };
      }));
      const all = (await redis.get('season_theme')) || { options: [] };
      all.options = [...made, ...(all.options || [])].slice(0, 20);
      await redis.set('season_theme', all);
      return res.json({ made });
    }
    if (action === 'cueTry') { // music under the scenes (Jeff, 18 Dec): one quiet looping cue per mood, kept for the season (Redis season_cues)
      const { mood, prompt, seconds = 45 } = req.body;
      if (!/^[a-z]{3,20}$/.test(mood || '') || !prompt) return res.status(400).json({ error: 'mood and prompt' });
      const r = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: String(prompt).slice(0, 1500), music_length_ms: Math.round(Math.min(90, Math.max(15, Number(seconds))) * 1000), force_instrumental: true }) });
      if (!r.ok) throw new Error(`ElevenLabs music ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const url = (await put(`season/cue-${mood}-${Date.now().toString(36)}.mp3`, Buffer.from(await r.arrayBuffer()), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
      const cues = (await redis.get('season_cues')) || {};
      cues[mood] = { url, prompt: String(prompt).slice(0, 1500), at: Date.now() };
      await redis.set('season_cues', cues);
      return res.json({ mood, url });
    }
    if (action === 'songUpload') { // the theme SONG (Jeff, 24 Dec): store the chosen instrumental theme with ElevenLabs so songs can start from it and stay close to it
      if (req.body.url) { // any of our Blob files (e.g. a song take), so a new take can reuse its audio
        const url = String(req.body.url);
        if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url)) return res.status(400).json({ error: 'A Blob url' });
        const song = (await redis.get('season_song')) || { options: [] };
        if (song.uploads?.[url]) return res.json({ songId: song.uploads[url] });
        const fd = new FormData(); fd.append('file', new Blob([await fetch(url).then((r) => r.arrayBuffer())], { type: 'audio/mpeg' }), 'take.mp3');
        const r = await fetch('https://api.elevenlabs.io/v1/music/upload', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
        if (!r.ok) throw new Error(`ElevenLabs upload ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const { song_id } = await r.json();
        await redis.set('season_song', { ...song, uploads: { ...(song.uploads || {}), [url]: song_id } });
        return res.json({ songId: song_id });
      }
      const all = (await redis.get('season_theme')) || {};
      if (!all.chosen) return res.status(400).json({ error: 'Choose the theme first' });
      if (all.songId && all.songIdFor === all.chosen && !req.body.force) return res.json({ songId: all.songId });
      const audio = await fetch(all.chosen).then((r) => r.arrayBuffer());
      const fd = new FormData(); fd.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'theme.mp3');
      const r = await fetch('https://api.elevenlabs.io/v1/music/upload', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
      if (!r.ok) throw new Error(`ElevenLabs upload ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const { song_id } = await r.json();
      await redis.set('season_theme', { ...all, songId: song_id, songIdFor: all.chosen });
      return res.json({ songId: song_id });
    }
    if (action === 'songTry') { // a sung version: composition plan chunks (music_v2_5); song_id "THEME" means the uploaded theme
      const { chunks, label, lyrics } = req.body;
      const theme = (await redis.get('season_theme')) || {};
      if (!Array.isArray(chunks) || !chunks.length || chunks.length > 30) return res.status(400).json({ error: 'chunks' });
      const fix = (c) => JSON.parse(JSON.stringify(c).replaceAll('"THEME"', JSON.stringify(theme.songId || 'THEME')));
      if (JSON.stringify(chunks).includes('"THEME"') && !theme.songId) return res.status(400).json({ error: 'Run songUpload first' });
      const r = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: 'music_v2_5', composition_plan: { chunks: chunks.map(fix) } }) });
      if (!r.ok) throw new Error(`ElevenLabs music ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const url = (await put(`season/song-${Date.now().toString(36)}.mp3`, Buffer.from(await r.arrayBuffer()), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
      const made = { url, label: String(label || '').slice(0, 120), lyrics: String(lyrics || '').slice(0, 3000), at: Date.now() };
      for (let i = 0; i < 40 && !(await redis.set('season_song_lock', 1, { nx: true, ex: 10 })); i++) await new Promise((r) => setTimeout(r, 250)); // two takes finishing together must not overwrite each other
      try { const all = (await redis.get('season_song')) || { options: [] }; all.options = [made, ...(all.options || [])].slice(0, 30); await redis.set('season_song', all); }
      finally { await redis.del('season_song_lock'); }
      return res.json({ made });
    }
    if (action === 'songAdd') { // a take put together outside (e.g. our whistle spliced onto an earlier take's singing), added to the choices
      const { url, label, lyrics } = req.body;
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '')) return res.status(400).json({ error: 'A Blob url' });
      const all = (await redis.get('season_song')) || { options: [] };
      all.options = [{ url, label: String(label || '').slice(0, 120), lyrics: String(lyrics || '').slice(0, 3000), at: Date.now() }, ...(all.options || [])].slice(0, 30);
      await redis.set('season_song', all);
      return res.json({ ok: true });
    }
    if (action === 'stems') { // split one of our audio files into stems (ElevenLabs stem separation); the zip goes to Blob for a sandbox to mix
      const url = String(req.body.url || ''), variation = req.body.variation === 'two_stems_v1' ? 'two_stems_v1' : 'six_stems_v1';
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url)) return res.status(400).json({ error: 'A Blob url' });
      const fd = new FormData(); fd.append('file', new Blob([await fetch(url).then((r) => r.arrayBuffer())], { type: 'audio/mpeg' }), 'in.mp3'); fd.append('stem_variation_id', variation);
      const r = await fetch('https://api.elevenlabs.io/v1/music/stem-separation?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
      if (!r.ok) throw new Error(`ElevenLabs stems ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const zip = (await put(`season/stems-${Date.now().toString(36)}.zip`, Buffer.from(await r.arrayBuffer()), { access: 'public', contentType: 'application/zip', addRandomSuffix: true })).url;
      return res.json({ zip });
    }
    if (action === 'songFull') { // the full-length theme song (music video, YouTube, playlists); the short chosen take stays the episode theme
      const url = String(req.body.url || '');
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url)) return res.status(400).json({ error: 'A Blob url' });
      const all = (await redis.get('season_song')) || { options: [] };
      if (!all.options.some((o) => o.url === url)) all.options = [{ url, label: String(req.body.label || 'Full song').slice(0, 120), lyrics: String(req.body.lyrics || '').slice(0, 3000), at: Date.now() }, ...all.options].slice(0, 30);
      all.full = url; await redis.set('season_song', all);
      return res.json({ ok: true });
    }
    if (action === 'songWords') { // every sung word with its time (ElevenLabs speech-to-text on a vocal stem), for the music video's sing-along lyrics
      const url = String(req.body.url || '');
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url)) return res.status(400).json({ error: 'A Blob url' });
      const fd = new FormData();
      fd.append('model_id', 'scribe_v1'); fd.append('timestamps_granularity', 'word'); fd.append('tag_audio_events', 'false'); fd.append('language_code', 'en');
      fd.append('file', new Blob([await fetch(url).then((r) => r.arrayBuffer())], { type: 'audio/mpeg' }), 'vocals.mp3');
      const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, body: fd });
      if (!r.ok) throw new Error(`ElevenLabs speech-to-text ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const words = ((await r.json()).words || []).filter((w) => w.type === 'word').map((w) => ({ text: w.text, start: w.start, end: w.end }));
      return res.json({ words });
    }
    if (action === 'songChoose') {
      const all = (await redis.get('season_song')) || { options: [] };
      if (!all.options.some((o) => o.url === req.body.url)) return res.status(400).json({ error: 'Unknown option' });
      all.chosen = req.body.url; await redis.set('season_song', all);
      return res.json({ ok: true });
    }
    if (action === 'themeAdd') { // a version made outside (e.g. a softened mix of an option), added to the choices
      const { url, note } = req.body;
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '')) return res.status(400).json({ error: 'A Blob url' });
      const all = (await redis.get('season_theme')) || { options: [] };
      all.options = [{ url, prompt: String(note || '').slice(0, 500), at: Date.now() }, ...(all.options || [])].slice(0, 20);
      await redis.set('season_theme', all);
      return res.json({ ok: true });
    }
    if (action === 'themeChoose') {
      const all = (await redis.get('season_theme')) || { options: [] };
      if (!all.options.some((o) => o.url === req.body.url)) return res.status(400).json({ error: 'Unknown option' });
      all.chosen = req.body.url; await redis.set('season_theme', all);
      return res.json({ ok: true });
    }
    if (action === 'lineTakes') { // three new takes of one line (optionally with new wording or a spelling that guides the accent)
      const { sceneId, line, text, texts, lineText } = req.body; // lineText: the line's new words when it is reworded (text may be a respelling; texts = one respelling per take)
      const takes = (await lineTakes(ep, n, sceneId, Number(line), text, texts)).map((t) => (lineText ? { ...t, lineText: String(lineText).slice(0, 600) } : t));
      // new takes join the list (newest first) so a favourite from an earlier round stays to compare
      const all = [...takes, ...((ep.takes || {})[`${sceneId}:${line}`] || [])].slice(0, 12);
      await save({ takes: { ...(ep.takes || {}), [`${sceneId}:${line}`]: all } });
      return res.json({ takes: all });
    }
    if (action === 'addTake') { // a take made outside ElevenLabs (e.g. trimmed from an earlier take), offered beside the others
      const { sceneId, line, url, text, lineText } = req.body, k = `${sceneId}:${line}`;
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '') || !ep.script.scenes.find((x) => x.id === sceneId)?.lines?.[Number(line)]) return res.status(400).json({ error: 'scene, line and a Blob url' });
      const t = { url, text: String(text || '').slice(0, 600), ...(lineText ? { lineText: String(lineText).slice(0, 600) } : {}) };
      await save({ takes: { ...(ep.takes || {}), [k]: [t, ...((ep.takes || {})[k] || [])].slice(0, 12) } });
      return res.json({ ok: true });
    }
    if (action === 'useTake') { // splice a take into the scene; the rest of the scene's voices stay exactly as approved
      const { sceneId, line, url, redo } = req.body;
      if (!(ep.takes?.[`${sceneId}:${line}`] || []).some((x) => x.url === url)) return res.status(400).json({ error: 'Unknown take' });
      const scene = await spliceTake(ep, n, sceneId, Number(line), url, !!redo);
      const patch = { audio: { ...ep.audio, scenes: { ...ep.audio.scenes, [sceneId]: scene } } };
      // a reworded line (not just a respelling for the accent): the script, captions and lip sync follow the new words
      const lineText = req.body.lineText || (ep.takes[`${sceneId}:${line}`].find((x) => x.url === url) || {}).lineText;
      if (typeof lineText === 'string' && lineText.trim()) {
        patch.script = { ...ep.script, scenes: ep.script.scenes.map((s) => (s.id !== sceneId ? s : { ...s, lines: s.lines.map((l, k) => (k === Number(line) ? { ...l, text: lineText.trim().slice(0, 600) } : l)) })) };
      }
      await save(patch);
      return res.json({ scene });
    }
    if (action === 'align') { // lip sync: find each line's true place in the voice track (scenes voiced before the mixer kept timings)
      const audio = ep.audio || { scenes: {} }, report = {};
      const todo = ep.script.scenes.filter((s) => (!only || only.includes(s.id)) && audio.scenes?.[s.id]?.url);
      await Promise.all(todo.map(async (s) => {
        const t = await alignScene(audio.scenes[s.id].url, s.lines);
        audio.scenes[s.id] = { ...audio.scenes[s.id], timings: t.map(({ who, start, end, words }) => ({ who, start, end, words })), aligned: Date.now() };
        report[s.id] = t.map((x) => Math.round(x.matched * 100));
      }));
      await save({ audio });
      return res.json({ report });
    }
    if (action === 'episodeSettings') { // episode-wide: the setting for scenes staged without one, and Ruby's notebook line
      const { env, notebook, coldOpen } = req.body, patch = {};
      if (env && SETTINGS.includes(env)) patch.env = env;
      // the cold open: a few seconds of one scene (line numbers from..to) before the theme
      if (req.body.moods && typeof req.body.moods === 'object') patch.moods = Object.fromEntries(Object.entries(req.body.moods).filter(([k, v]) => ep.script?.scenes.some((s) => s.id === k) && /^[a-z]{3,20}$/.test(v)));
      // the hook (Jeff, 18 Dec, replaces the cold open): a short scene of its own (Sam's big question) played before the theme
      if ('hook' in req.body) patch.hook = ep.script?.scenes.some((s) => s.id === req.body.hook) ? req.body.hook : null;
      if (coldOpen === null) patch.coldOpen = null;
      if (coldOpen && ep.script?.scenes.some((s) => s.id === coldOpen.scene) && Number.isInteger(coldOpen.from) && Number.isInteger(coldOpen.to)) patch.coldOpen = { scene: coldOpen.scene, from: coldOpen.from, to: coldOpen.to };
      if (typeof notebook === 'string' && ep.script) patch.script = { ...ep.script, notebook: notebook.slice(0, 120) };
      await save(patch);
      return res.json({ ok: true, ...patch.env ? { env: patch.env } : {} });
    }
    if (action === 'chooseLook') { // Jeff's pick from the place-look trials; Claude then redraws every place in it
      const { look } = req.body;
      if (!PLACE_LOOKS[look]) return res.status(400).json({ error: `look: ${Object.keys(PLACE_LOOKS).join(', ')}` });
      await save({ placeLook: look, placeLookAt: Date.now() });
      return res.json({ ok: true });
    }
    if (action === 'setPlace') { // the colour continuity pass (scripts/continuity.mjs): a matched picture for scenes sharing a place; the original is kept, so the pass can always start again from it
      const { scenes, bg, from } = req.body, ok = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//, sky = cleanSky(req.body.sky);
      if (!Array.isArray(scenes) || !scenes.length || !ok.test(bg || '') || scenes.some((id) => !ep.images?.[id])) return res.status(400).json({ error: 'scenes with places, and a Blob url' });
      const images = { ...ep.images };
      const clear = req.body.clear && ok.test(req.body.clear.url || '') ? { url: req.body.clear.url, from: String(req.body.clear.from || '') } : req.body.clear === null ? undefined : undefined;
      for (const id of scenes) images[id] = { ...images[id], preContinuity: images[id].preContinuity || from || images[id].bg, bg, matchedAt: Date.now(), ...(sky ? { sky } : {}), ...('clear' in req.body ? { clearSky: clear } : {}) };
      await save({ images, continuityAt: Date.now() });
      return res.json({ ok: true });
    }
    if (action === 'undoContinuity') { // back to the places as drawn, before the colour pass
      const images = { ...ep.images }; let n2 = 0;
      for (const id of Object.keys(images)) if (images[id]?.preContinuity) { images[id] = { ...images[id], bg: images[id].preContinuity, preContinuity: undefined, matchedAt: undefined }; n2++; }
      await save({ images, continuityAt: null });
      return res.json({ ok: true, restored: n2 });
    }
    if (action === 'setSky') { // where the open sky is in a place's picture (scripts/continuity.mjs SKY_ONLY): clouds and gulls stay in it
      const { scenes } = req.body, sky = cleanSky(req.body.sky);
      if (!sky || !Array.isArray(scenes) || scenes.some((id) => !ep.images?.[id])) return res.status(400).json({ error: 'scenes with places, and a sky map' });
      const images = { ...ep.images }; for (const id of scenes) images[id] = { ...images[id], sky };
      await save({ images }); return res.json({ ok: true });
    }
    if (action === 'setPalette') { // the episode's shared palette (OKLab); episode 1's is the season's reference
      const pal = (req.body.palette || []).filter((c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite)).slice(0, 24);
      if (!pal.length) return res.status(400).json({ error: 'palette' });
      await save({ palette: pal });
      return res.json({ ok: true });
    }
    if (action === 'useAlt') { // put a trial look into use for a scene (the version Jeff saw when he chose)
      const { sceneId, look } = req.body, a = ep.images?.[sceneId]?.alt?.[look];
      if (!a?.bg) return res.status(400).json({ error: 'No such trial' });
      const cur = ep.images[sceneId];
      await save({ images: { ...ep.images, [sceneId]: { ...cur, bg: a.bg, bgPass: a.pass, bgProblems: a.problems, look, alt: { ...(cur.alt || {}), [cur.look || 'paint']: { bg: cur.bg, pass: cur.bgPass, at: Date.now() } } } } });
      return res.json({ ok: true });
    }
    if (action === 'undoStage') { // put back the staging from before the last restage (the current one is kept in the history too)
      const { sceneId } = req.body, h = ep.stageHist?.[sceneId] || [];
      if (!h.length) return res.status(400).json({ error: 'No earlier staging kept for that scene' });
      const [back, ...rest] = h, cur = ep.stage?.[sceneId];
      await save({ stage: { ...ep.stage, [sceneId]: { ...back, ok: false, note: '', at: Date.now() } }, stageHist: { ...ep.stageHist, [sceneId]: [...rest, ...(cur ? [{ ...cur, replacedAt: Date.now() }] : [])].slice(0, 5) } });
      return res.json({ ok: true });
    }
    if (action === 'readNote') { // Jeff's storyboard note: is it about the painted place, the staging, or both?
      const { sceneId } = req.body, note = ep.stage?.[sceneId]?.note;
      if (!note) return res.status(400).json({ error: 'No note on that scene' });
      const j = await claude({ max_tokens: 400, messages: [{ role: 'user', content: `A storyboard note on one scene of a children's cartoon: "${note}"\nThe scene is a painted background (the place) with cut-paper characters staged on top (where they stand, what they do, the camera).\nReply JSON only: {"picture": "an instruction for editing the painted background, in plain words, or null if the note isn't about the background", "keepPicture": true if the note likes the picture and wants it changed rather than repainted, "staging": true if the note is about the characters, their positions, moves or the camera, "voice": true if the note is about how a line is spoken, pronounced, timed or recorded}` }] });
      const r = jsonOf(j);
      // a note only about the voices is not a staging note: it joins the voice notes and the scene's staging stays as it is
      if (r.voice && !r.picture && !r.staging) {
        const v = ep.approvals?.voices || {}, title = ep.script.scenes.find((x) => x.id === sceneId)?.title || sceneId;
        await save({ approvals: { ...(ep.approvals || {}), voices: { ok: false, note: [v.note, `${title}: ${note}`].filter(Boolean).join('\n'), at: Date.now() } }, stage: { ...ep.stage, [sceneId]: { ...ep.stage[sceneId], note: '' } } });
      }
      return res.json({ picture: r.picture || null, keepPicture: r.keepPicture !== false, staging: !!r.staging, voice: !!r.voice && !r.picture && !r.staging });
    }
    if (action === 'clearSky') { // the one-sky pass (scripts/continuity.mjs): the same picture with its painted clouds taken out; not saved here, the script checks nothing else moved first
      const { url } = req.body, ok = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//;
      if (!ok.test(url || '')) return res.status(400).json({ error: 'A Blob url' });
      const bytes = await fal('fal-ai/flux-pro/kontext', { image_url: url, guidance_scale: 3.5, num_images: 1, output_format: 'jpeg', safety_tolerance: '2',
        prompt: 'Remove every cloud from the sky, leaving a clear, empty blue sky. Change nothing else at all: keep every shape, colour, edge and position of the land, sea, sand, trees, buildings and horizon exactly as they are.' });
      await track('content', 'fal', 0.04, 1);
      const out = (await put(`episodes/${n}/clearsky-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false })).url;
      return res.json({ url: out });
    }
    if (action === 'editBackground') { // change the painted place by instruction, keeping everything else as it is
      const { sceneId, instruction } = req.body;
      const img = ep.images?.[sceneId];
      if (!img?.bg || !instruction) return res.status(400).json({ error: 'Scene with a painted place, and an instruction' });
      const bytes = await fal('fal-ai/flux-pro/kontext', { image_url: img.bg, guidance_scale: 4, num_images: 1, output_format: 'jpeg', safety_tolerance: '2', aspect_ratio: '16:9',
        prompt: `Edit this picture-book illustration: ${String(instruction).slice(0, 600)}. Keep everything else exactly the same: the painting style, colours, light, sky, sand, water and composition. No people, no text.` });
      await track('content', 'fal', 0.04, 1);
      const bg = (await put(`episodes/${n}/bg-${sceneId}-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false })).url;
      const images = { ...(ep.images || {}), [sceneId]: { ...img, bg, bgPrev: img.bg, bgEdit: instruction, marks: {} } };
      // landmarks found in the old picture may be gone now: drop the mark, keep the people where they stand
      const stage = ep.stage?.[sceneId] ? { ...ep.stage, [sceneId]: { ...ep.stage[sceneId], mark: null, moves: (ep.stage[sceneId].moves || []).map((m) => (m.kind === 'point' ? { ...m, kind: 'open' } : m)) } } : ep.stage;
      await save({ images, stage });
      return res.json({ bg });
    }
    if (action === 'mark') { // where a named landmark sits in a scene's background, as fractions of the frame
      const { sceneId, what, manual } = req.body;
      const bg = ep.images?.[sceneId]?.bg;
      if (!bg || !what) return res.status(400).json({ error: 'Background and what first' });
      if (manual) { // positions read off a rendered frame by a person: kept as given
        const images = ep.images || {};
        const keep = Object.fromEntries(['x', 'y', 'groundY', 'horizonY', 'shoreY'].filter((k) => typeof manual[k] === 'number').map((k) => [k, manual[k]]));
        images[sceneId] = { ...(images[sceneId] || {}), marks: { ...(images[sceneId]?.marks || {}), [what]: { found: true, ...keep, manual: true } } };
        await save({ images });
        return res.json(images[sceneId].marks[what]);
      }
      const j = await locate(bg, what);
      const images = ep.images || {};
      images[sceneId] = { ...(images[sceneId] || {}), marks: { ...(images[sceneId]?.marks || {}), [what]: j } };
      await save({ images });
      return res.json(j);
    }
    if (action === 'stage') { // draft staging for scenes that have a painted background; find their landmark
      const todo = ep.script.scenes.filter((s) => (!only || only.includes(s.id)) && ep.images?.[s.id]?.bg);
      const stage = { ...(ep.stage || {}) }, images = { ...(ep.images || {}) }, stageHist = { ...(ep.stageHist || {}) };
      await Promise.all(todo.map(async (s) => {
        const st = await draftStage(s, images[s.id].bg, stage[s.id]?.ok ? '' : stage[s.id]?.note || '');
        if (st.mark) {
          const m = await locate(images[s.id].bg, st.mark).catch(() => ({ found: false }));
          images[s.id] = { ...images[s.id], marks: { ...(images[s.id].marks || {}), [st.mark]: m } };
          if (m.found) for (const mv of st.moves.filter((x) => x.kind === 'point')) { const c = st.cast[mv.who]; if (c) c.facing = m.x >= c.x ? 1 : -1; } // pointers face the thing
        }
        // words on screen and the hidden secret letters are placed by hand: a restage keeps them
        const keep = (stage[s.id]?.moves || []).filter((m) => m.kind === 'word' || m.kind === 'secret' || m.kind === 'prop' || (m.kind === 'wave' && m.cam) || (m.kind === 'write' && m.at != null)); // + prop close-ups (Jeff, 26 Dec 2026: a restage lost the pelicans) // placed by hand: word cards, secret letters, hello cuts, timed writes
        if (stage[s.id]?.cast) stageHist[s.id] = [{ ...stage[s.id], replacedAt: Date.now() }, ...(stageHist[s.id] || [])].slice(0, 5);
        stage[s.id] = { ...st, moves: [...st.moves, ...keep], ...(stage[s.id]?.acting && !req.body.freshActing ? { acting: stage[s.id].acting } : {}), ...(stage[s.id]?.pick ? { pick: stage[s.id].pick } : {}), ...(stage[s.id]?.extras?.length ? { extras: stage[s.id].extras } : {}), at: Date.now(), ok: false, note: stage[s.id]?.note || '' };
      }));
      await save({ stage, images, stageHist });
      return res.json({ stage });
    }
    if (action === 'copyPlace') { // a new scene set in the same place as another (Calling Home beside the van): its painting and photo
      const { from, to } = req.body;
      if (!ep.images?.[from] || !ep.script.scenes.some((s) => s.id === to)) return res.status(400).json({ error: 'from (a painted scene) and to (a scene) needed' });
      await save({ images: { ...ep.images, [to]: { ...ep.images[from] } }, ...(ep.photos?.[from] ? { photos: { ...ep.photos, [to]: ep.photos[from] } } : {}) });
      return res.json({ ok: true });
    }
    if (action === 'score') { // MUSIC SCORED TO PICTURE (Jeff, 26 Dec 2026): each scene's own cue, composed to its exact length, its sections
      // changing on the scene's moments (a discovery lifts, a joke gets a light sparkle, the heart moment goes soft). One at a time (ElevenLabs allows 2).
      const ids = (req.body.only || ep.script.scenes.map((x) => x.id)).filter((id) => ep.audio?.scenes?.[id]?.timings && id !== ep.hook);
      const score = { ...(ep.score || {}) }, done = {};
      for (const id of ids) {
        const sc = ep.script.scenes.find((x) => x.id === id), tm = ep.audio.scenes[id].timings, dur = ep.audio.scenes[id].seconds || tm.at(-1).end + 1;
        if ((ep.moods || {})[id] === 'none') continue;
        const acting = (ep.stage?.[id]?.acting || []).filter((m) => ['react', 'wow', 'laugh', 'giggle', 'grin', 'sad', 'proud', 'run', 'jump', 'cheer'].includes(m.kind)).map((m) => `${m.who} ${m.kind}${m.sound ? ' ' + m.sound : ''} at line ${m.from ?? '?'}`).join('; ');
        const lines = sc.lines.map((l, i) => `${i}. ${tm[i] ? `${tm[i].start.toFixed(1)}–${tm[i].end.toFixed(1)}s` : ''} ${l.who}: ${l.text}`).join('\n');
        const plan = jsonOf(await claude({ max_tokens: 1500, messages: [{ role: 'user', content: `You are the composer for Gran's Van, a gentle cut-paper children's series (think the warmth of the best kids' TV scores). Plan the underscore for one scene, ${dur.toFixed(1)} seconds long, by splitting it into 2 to 6 sections whose boundaries fall on the scene's real moments (a discovery, a joke landing, the heart moment, an arrival). Each section at least 4 seconds. Music sits UNDER dialogue: sparse, light, never busy while people talk; small accents ({a soft glockenspiel sparkle}, {a gentle ukulele strum}, {a warm held chord}) only at section starts.
Scene: ${sc.title}
Lines with times:
${lines}
Acting beats: ${acting || 'none'}
Reply JSON only: {"sections": [{"name": "short name", "start": seconds, "styles": ["2 to 4 short musical descriptions for this part, e.g. 'playful pizzicato', 'soft and still', 'gentle lift'"], "accent": "{…} or empty"}]} (starts ascending, first 0).` }] }));
        const secs = (plan.sections || []).filter((q) => Number.isFinite(+q.start)).sort((a, b) => a.start - b.start);
        if (!secs.length || secs[0].start > 0.5) secs.unshift({ name: 'Start', start: 0, styles: ['gentle', 'warm'] });
        const chunks = [];
        secs.forEach((q, i) => { const a = i ? +q.start : 0, b = i < secs.length - 1 ? +secs[i + 1].start : dur; const d = Math.round((b - a) * 1000);
          if (d < 3000 && chunks.length) { chunks.at(-1).duration_ms += d; return; }
          chunks.push({ text: `[${String(q.name || 'Section').slice(0, 40)}]${q.accent ? `\n${String(q.accent).slice(0, 80)}` : ''}`, duration_ms: Math.max(3000, d),
            positive_styles: [...(i === 0 ? ['instrumental children\'s TV underscore', 'ukulele and glockenspiel', 'soft upright bass', 'light brushed percussion', 'D major', '84 bpm', 'warm and gentle', 'sparse, leaves room for dialogue'] : []), ...(q.styles || []).slice(0, 4).map((x) => String(x).slice(0, 60))],
            negative_styles: ['vocals', 'singing', 'loud drums', 'electric guitar', 'busy', 'dramatic'], context_adherence: 'high' }); });
        const r = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model_id: 'music_v2_5', composition_plan: { chunks } }) });
        if (!r.ok) { done[id] = `music ${r.status}: ${(await r.text()).slice(0, 160)}`; continue; }
        const url = (await put(`episodes/${n}/score-${id}-${Date.now().toString(36)}.mp3`, Buffer.from(await r.arrayBuffer()), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
        trackEleven('content', chunks.reduce((t, c) => t + c.duration_ms, 0) / 1000 * 10).catch(() => {});
        score[id] = { url, seconds: dur, sections: secs.map((q) => ({ name: q.name, start: q.start, styles: q.styles })), audio: ep.audio.scenes[id].url, at: Date.now() };
        done[id] = 'ok';
        await save({ score });
      }
      return res.json({ done });
    }
    if (action === 'reactions') { // LISTENER NOISES (Jeff, 26 Dec 2026): each character's little sounds in their own voice, made once for the season (Redis season_reactions)
      const v = await voices(), FF = ffmpegStatic || 'ffmpeg';
      const SAY = { laugh: 'Ha ha ha!', giggle: 'Hee hee hee!', ooh: 'Ooooh!', gasp: 'Oh!', hmm: 'Hmmm.', aww: 'Awww.' };
      const who = req.body.who || ['gran', 'ruby', 'sam'], sounds = req.body.sounds || Object.keys(SAY);
      const bank = (await redis.get('season_reactions')) || {};
      for (const w of who) for (const k of sounds) {
        if (!v[w] || !SAY[k] || (bank[w]?.[k] && !req.body.redo)) continue;
        const raw = await speak(SAY[k], v[w], 'eleven_v4', CAST[w]?.role || 'narrator');
        trackEleven('content', SAY[k].length).catch(() => {});
        await writeFileP('/tmp/react-in.mp3', raw);
        // trim the silence either side, so it lands exactly where it's placed
        execFileSync(FF, ['-y', '-loglevel', 'error', '-i', '/tmp/react-in.mp3', '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse', '-c:a', 'libmp3lame', '-b:a', '160k', '/tmp/react-out.mp3']);
        const url = (await put(`season/react-${w}-${k}-${Date.now().toString(36)}.mp3`, await readFile('/tmp/react-out.mp3'), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
        (bank[w] ||= {})[k] = url;
        await redis.set('season_reactions', bank);
      }
      return res.json({ bank });
    }
    if (action === 'act') { // the acting pass for named scenes (or every staged scene): stage[id].acting; boards redrawn after
      const ids = (req.body.only || ep.script.scenes.map((x) => x.id)).filter((id) => ep.stage?.[id]);
      const stage = { ...(ep.stage || {}) }, done = {};
      for (const id of ids) {
        const sc = ep.script.scenes.find((x) => x.id === id);
        const { acting, why } = await draftActing(sc, stage[id], ep.audio?.scenes?.[id]?.timings);
        stage[id] = { ...stage[id], acting, actingWhy: why, ok: false };
        done[id] = acting.length;
        await save({ stage });
      }
      return res.json({ done });
    }
    if (action === 'setStage') {
      const { sceneId, stage: st } = req.body;
      if (!ep.script.scenes.some((s) => s.id === sceneId) || !st?.cast) return res.status(400).json({ error: 'Scene and stage needed' });
      await save({ stage: { ...(ep.stage || {}), [sceneId]: { ...st, at: Date.now(), ok: false } } });
      return res.json({ ok: true });
    }
    if (action === 'board') { // redraw storyboard stills for scenes (after a new photo or new staging)
      const todo = ep.script.scenes.filter((s) => !only || only.includes(s.id));
      const board = { ...(ep.board || {}) }, errors = {};
      for (const s of todo) { try { const st = await drawBoard(ep, s.id, n); board[s.id] = { stills: st, choices: st.choices || [], at: Date.now() }; } catch (e) { errors[s.id] = e.message; console.error('board', s.id, e.message); } }
      await save({ board });
      return res.json({ board, errors });
    }
    if (action === 'saveBoard') { // storyboard stills from the renderer: one per camera shot
      const { sceneId, stills } = req.body;
      if (!Array.isArray(stills) || !stills.every((x) => /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(x.url || ''))) return res.status(400).json({ error: 'Blob urls needed' });
      await save({ board: { ...(ep.board || {}), [sceneId]: { stills: stills.map((x) => ({ url: x.url, t: +x.t || 0, kind: String(x.kind || '').slice(0, 40) })), at: Date.now() } } });
      return res.json({ ok: true });
    }
    if (action === 'pick') { // IN OR OUT (Jeff, 26 Dec 2026): one gesture or listener sound in a scene kept in, taken out, or back to the default
      const { sceneId, id, v } = req.body;
      if (!ep.stage?.[sceneId] || typeof id !== 'string' || id.length > 120) return res.status(400).json({ error: 'Scene and id' });
      const pick = { ...(ep.stage[sceneId].pick || {}) };
      if (v === 'in' || v === 'out') pick[id] = v; else delete pick[id];
      const board = ep.board?.[sceneId] ? { ...ep.board, [sceneId]: { ...ep.board[sceneId], choices: (ep.board[sceneId].choices || []).map((c) => (c.id === id ? { ...c, state: v === 'out' ? 'out' : v === 'in' ? 'in' : c.state === 'out' && !c.picked ? 'off' : c.state, picked: v || '' } : c)) } } : ep.board;
      await save({ stage: { ...ep.stage, [sceneId]: { ...ep.stage[sceneId], pick } }, board });
      return res.json({ ok: true, pick });
    }
    if (action === 'boardReview') { // Jeff's yes, or his notes, per scene
      const { sceneId, ok, note } = req.body;
      if (!ep.stage?.[sceneId]) return res.status(400).json({ error: 'No staging for that scene' });
      await save({ stage: { ...ep.stage, [sceneId]: { ...ep.stage[sceneId], ok: !!ok, note: String(note || '').slice(0, 1000) } } });
      return res.json({ ok: true });
    }
    if (action === 'look') { // a second pair of eyes on a rendered frame (admin checks of puppet renders)
      const { url, question } = req.body;
      if (!/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '') || !question) return res.status(400).json({ error: 'Blob url and question needed' });
      const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
      const j = await claude({ max_tokens: 700, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: kindOf(bytes), data: bytes.toString('base64') } },
        { type: 'text', text: question },
      ] }] });
      return res.json({ answer: j });
    }
    if (action === 'photo') { // a real photo of a scene's view (resized on the phone, location data already gone)
      const { sceneId, data, clear, credit } = req.body; // credit: { title, author, license, source } for freely licensed photos
      if (!ep.script?.scenes.some((x) => x.id === sceneId)) return res.status(400).json({ error: 'Unknown scene' });
      const photos = ep.photos || {};
      if (clear) delete photos[sceneId];
      else {
        const bytes = Buffer.from(String(data || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64');
        if (bytes.length < 20000 || bytes.length > 4e6 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return res.status(400).json({ error: 'A JPEG photo is needed' });
        const url = (await put(`episodes/${n}/photos/${sceneId}-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true })).url;
        photos[sceneId] = { url, at: Date.now(), ...(credit ? { credit: { title: String(credit.title || '').slice(0, 200), author: String(credit.author || '').slice(0, 200), license: String(credit.license || '').slice(0, 60), source: String(credit.source || '').slice(0, 300) } } : {}) };
      }
      await save({ photos });
      return res.json({ photos });
    }
    if (action === 'commonsPhotos') { // pick a freely licensed photo per scene from the brief's Commons categories
      if (!ep.script) return res.status(409).json({ error: 'Write the script first' });
      let cands = await commonsCandidates(req.body.only && req.body.search ? [] : b.commons || [], req.body.search || b.commonsSearch || []);
      // spread the picks across categories, at most 24 photos to look at
      const byCat = {}; for (const c of cands) (byCat[c.title.split(' ')[0]] ||= []).push(c);
      cands = cands.filter((_, i) => i % Math.max(1, Math.ceil(cands.length / 24)) === 0).slice(0, 24);
      const only = req.body.only;
      const picks = await pickPhotos(cands, ep.script.scenes.filter((x) => !only || only.includes(x.id)), b.place);
      const photos = ep.photos || {};
      const chosen = {};
      for (const [id, pk] of Object.entries(picks)) {
        const c = cands[Number(pk?.photo) - 1];
        if (!c || !ep.script.scenes.some((x) => x.id === id)) continue;
        const bytes = Buffer.from(await (await fetch(c.big, { headers: UA })).arrayBuffer());
        const url = (await put(`episodes/${n}/photos/${id}-commons-${Date.now().toString(36)}.jpg`, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: true })).url;
        photos[id] = { url, at: Date.now(), why: pk.why, credit: { title: c.title.replace(/^File:/, ''), author: c.author, license: c.license, source: c.source } };
        chosen[id] = { why: pk.why, title: c.title, license: c.license };
      }
      await save({ photos });
      return res.json({ looked: cands.length, chosen });
    }
    if (action === 'addScene') { // a new scene in an approved script (e.g. Calling Home after s9); lines checked like any edit
      if (!ep.script) return res.status(409).json({ error: 'Write the script first' });
      const { after, id, title, lines, picture } = req.body;
      if (!/^s\d+[a-z]?$/.test(id || '') || ep.script.scenes.some((x) => x.id === id) || !Array.isArray(lines) || !lines.length) return res.status(400).json({ error: 'a new id like s9b and lines needed' });
      const at = after === '^' ? -1 : ep.script.scenes.findIndex((x) => x.id === after); // '^' = before the first scene (the hook)
      if (at < 0 && after !== '^') return res.status(400).json({ error: 'after: an existing scene id, or ^ for the very start' });
      ep.script.scenes.splice(at + 1, 0, { id, title: String(title || '').slice(0, 80), picture: String(picture || '').slice(0, 800),
        lines: lines.filter((l) => CAST[l.who] && l.text).map((l) => ({ who: l.who, text: String(l.text).slice(0, 600) })) });
      const problems = await checkScript(ep.script, b);
      await save({ script: ep.script, scriptCheck: { problems, edited: true, at: Date.now() } });
      return res.json({ problems, scenes: ep.script.scenes.map((x) => x.id) });
    }
    if (action === 'audition') { // new voice candidates for a cast member (Sam, Ruby, Mum, Dad)
      const { role } = req.body;
      if (!AUDITION[role] || !ep.script) return res.status(400).json({ error: 'role sam, ruby, mum or dad, and a script' });
      const v = await voices();
      const tried = ((await redis.get('season_auditions')) || {})[role] || [];
      const list = await audition(role, ep.script, [v[role], ...tried.map((t) => t.voiceId)]);
      const all = (await redis.get('season_auditions')) || {};
      all[role] = [...(all[role] || []), ...list].slice(-12); // keep earlier candidates to compare against
      await redis.set('season_auditions', all);
      return res.json({ [role]: list });
    }
    if (action === 'useVoice') { // make an auditioned voice the character's voice for the season
      const { role, voiceId } = req.body;
      if (!CAST[role] || !/^[A-Za-z0-9]{10,40}$/.test(voiceId || '')) return res.status(400).json({ error: 'role and voiceId needed' });
      const v = await voices();
      await redis.set('season_voices', { ...v, [role]: voiceId });
      return res.json({ ok: true });
    }
    if (action === 'levelBed') { // bring an existing beach sound down to the bed level
      if (!ep.audio?.bed) return res.status(409).json({ error: 'No sound bed yet' });
      const leveled = await levelBed(Buffer.from(await (await fetch(ep.audio.bed)).arrayBuffer()));
      const url = (await put(`episodes/${n}/bed-${Date.now().toString(36)}.mp3`, leveled, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false })).url;
      await save({ audio: { ...ep.audio, bed: url, bedLufs: BED_LUFS } });
      return res.json({ bed: url });
    }
    if (action === 'setAudio') { // put back scene audio already made (Blob URLs only), e.g. after a lost save
      const a = req.body.audio;
      const ok = a && a.scenes && Object.values(a.scenes).every((x) => /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/episodes\//.test(x.url));
      if (!ok) return res.status(400).json({ error: 'audio with Blob urls needed' });
      await save({ audio: a });
      return res.json({ ok: true, scenes: Object.keys(a.scenes).length });
    }
    if (action === 'cards') {
      const t = ep.script?.title || b.place;
      const top = `Season 1  ·  Episode ${n}`;
      // Credits for freely licensed photos the paintings were made from (CC BY asks for the author and licence).
      const credits = [...new Set(Object.values(ep.photos || {}).filter((p) => p.credit).map((p) => `${p.credit.author} (${p.credit.license})`))];
      const foot = credits.length ? `Paintings based on photos by ${credits.join(', ')}, Wikimedia Commons` : '';
      const [title, end, endShort] = await Promise.all([
        card(1920, 1080, top, t, b.place),
        card(1920, 1080, 'Sunny Stories', "Gran's Van", 'A new place every Monday · sunnystories.co', foot),
        card(1080, 1920, 'Sunny Stories', "Gran's Van", 'A new place every Monday'),
      ]);
      const keep = (name, bytes) => put(`episodes/${n}/${name}.png`, bytes, { access: 'public', contentType: 'image/png', addRandomSuffix: false, allowOverwrite: true }).then((x) => x.url);
      const cards = { title: await keep('title', title), end: await keep('end', end), endShort: await keep('end-short', endShort), credits };
      await save({ cards });
      return res.json({ cards });
    }
    if (action === 'uploadToken') {
      const token = await generateClientTokenFromReadWriteToken({ token: process.env.BLOB_READ_WRITE_TOKEN, pathname: `episodes/${n}/${String(req.body.name || 'episode.mp4').replace(/[^a-z0-9.-]/gi, '')}`, allowOverwrite: true, validUntil: Date.now() + 3600e3 });
      return res.json({ token });
    }
    if (action === 'saveVideo') {
      const { kind, url, seconds, chapters, bytes, captions } = req.body;
      if (!['main', 'short'].includes(kind) || !/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '')) return res.status(400).json({ error: 'kind and a Blob url needed' });
      const ch = Array.isArray(chapters) ? chapters.slice(0, 30).map((c) => ({ at: Number(c.at) || 0, title: String(c.title || '').slice(0, 80) })) : undefined;
      await save({ video: { ...(ep.video || {}), [kind]: { url, seconds, bytes: Number(bytes) || undefined, chapters: ch, final: !!req.body.final, captions: /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(captions || '') ? captions : undefined, at: Date.now() } }, approvals: { ...(ep.approvals || {}), cut: null } });
      return res.json({ ok: true });
    }
    if (action === 'savePreview') { // a short preview of one part of the episode (e.g. the opening), for Jeff to watch on the page
      const { name, url, note } = req.body;
      if (!/^[a-z0-9-]{2,30}$/.test(name || '') || !/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '')) return res.status(400).json({ error: 'name and a Blob url' });
      await save({ previews: { ...(ep.previews || {}), [name]: { url, note: String(note || '').slice(0, 300), at: Date.now() } } });
      return res.json({ ok: true });
    }
    if (action === 'saveSceneVideo') { // one rendered scene, kept so a fix only re-renders that scene
      const { sceneId, url, hash, seconds } = req.body;
      if (!ep.script?.scenes?.some((x) => x.id === sceneId) || !/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//.test(url || '')) return res.status(400).json({ error: 'scene and a Blob url needed' });
      await save({ sceneVideos: { ...(ep.sceneVideos || {}), [sceneId]: { url, hash: String(hash || ''), seconds: Number(seconds) || 0, at: Date.now() } } });
      return res.json({ ok: true });
    }
    if (action === 'approve') { // Jeff's yes (or notes) on a stage: script, voices, cut
      const { stage, ok, note } = req.body;
      if (!['script', 'voices', 'cut'].includes(stage)) return res.status(400).json({ error: 'Stage must be script, voices or cut' });
      await save({ approvals: { ...(ep.approvals || {}), [stage]: { ok: !!ok, note: String(note || '').slice(0, 2000), at: Date.now() } } });
      return res.json({ ok: true });
    }
    if (action === 'renderLog') { // the renderer reports how long it took (sandbox time is billed by Vercel, not counted above)
      const { what, seconds, vcpus } = req.body;
      await save({ renders: [...(ep.renders || []).slice(-60), { what: String(what || '').slice(0, 40), seconds: Number(seconds) || 0, vcpus: Number(vcpus) || 0, at: Date.now() }] });
      return res.json({ ok: true });
    }
    if (action === 'museHandover') { // everything Muse needs to put the episode and its Short on YouTube
      if (!ep.video?.main?.final) return res.status(409).json({ error: 'Make the final cut first' });
      const yt = youtubeText(ep, b, n), date = airDate(n);
      const thumb = await thumbnail(ep, b, n).catch((e) => { console.error('thumbnail', e.message); return null; });
      const md = `# Gran's Van, Episode ${n}: ${b.place}

Post on YouTube on **${longDate(date)}, 6:00 am Queensland time** (Brisbane, AEST).

## Settings for both videos
- Audience: **Yes, it's made for kids** (required: this is a children's show)
- Category: Education
- Playlist: Gran's Van: Season 1
- Comments: off (YouTube turns them off for made-for-kids videos)

## Episode
- Video: ${ep.video.main.url}
- Thumbnail: ${thumb || '(make one from a still on the episode page)'}${ep.video.main.captions ? `
- Subtitles: ${ep.video.main.captions} (upload in YouTube Studio → Subtitles → English → Upload file → With timing)` : ''}
- Title: ${yt.title}
- Tags: ${yt.tags.join(', ')}

Description:

${yt.description}

## Short${ep.video?.short?.url ? `
- Video: ${ep.video.short.url}
- Title: ${yt.shortTitle}
- Post it the same day, a few hours after the episode, and link it to the episode as the related video.

Description:

${yt.shortDescription}` : '\n- Not made yet.'}
`;
      const feedPost = await episodeToFeed(ep, b, n, thumb).catch((e) => { console.error('toFeed', e.message); return null; });
      const mdUrl = (await put(`episodes/${n}/youtube-episode-${n}.md`, md, { access: 'public', contentType: 'text/markdown; charset=utf-8', addRandomSuffix: false, allowOverwrite: true })).url;
      const muse = { ...(ep.muse || {}), md: mdUrl, thumb, yt, date, builtAt: Date.now() };
      await save({ muse });
      const to = process.env.CONTENT_EMAIL; // the same inbox as the weekly Muse pack, set in Vercel
      if (to && process.env.RESEND_API_KEY && req.body.email !== false) await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: 'Sunny Stories <stories@sunnystories.co>', to, subject: `YouTube pack ready: Gran's Van, Episode ${n}, ${b.place} (${longDate(date)})`,
        html: `<p>Episode ${n} is ready for Muse to put on YouTube on ${longDate(date)}, 6:00 am Queensland time.</p>
          <p><a href="${mdUrl}">Instructions, title and description</a><br><a href="${ep.video.main.url}">The episode</a>${ep.video.short?.url ? `<br><a href="${ep.video.short.url}">The Short</a>` : ''}${thumb ? `<br><a href="${thumb}">The thumbnail</a>` : ''}</p>
          <p>Pass it to Muse, then tap <b>Handed to Muse</b> on sunnystories.co/episode?n=${n}.</p>`,
      }).catch((e) => console.error('muse email', e.message));
      return res.json({ muse, feedPost });
    }
    if (action === 'toFeed') { // put (or refresh) the episode in Muse's feed as a post waiting for Jeff's OK
      if (!ep.video?.main?.final) return res.status(409).json({ error: 'Make the final cut first' });
      const posts = await allPosts(), had = posts.find((p) => p.id === `ep${n}-youtube`);
      const thumb = ep.muse?.thumb || had?.cover || await thumbnail(ep, b, n).catch(() => null);
      return res.json({ post: await episodeToFeed(ep, b, n, thumb) });
    }
    if (action === 'museStatus') { // handed → scheduled → live, and the YouTube links once it's up
      const { step, youtube, short } = req.body;
      const m = { ...(ep.muse || {}) };
      if (['handed', 'scheduled', 'live'].includes(step)) m[`${step}At`] = Date.now();
      if (step === 'undo') { delete m.handedAt; delete m.scheduledAt; delete m.liveAt; }
      const yt = (u) => (/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u || '') ? u : undefined);
      if (yt(youtube)) m.youtube = youtube; if (yt(short)) m.youtubeShort = short;
      await save({ muse: m });
      return res.json({ muse: m });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error('episode', action, e);
    return res.status(500).json({ error: e.message });
  }
  });
}
