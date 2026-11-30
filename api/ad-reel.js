// The Christmas ad reel for "A Year Across Australia" (admin): two ~22s versions to test on Instagram/Facebook.
//   A "The journey" — leads with the places: Christmas morning → Reef → Uluru → penguins → harbour → home.
//   B "The gift"    — leads with the giver: most presents are forgotten by January; this one is just starting.
// Same storybook look as the post reels: one child (yellow hat, red backpack) painted into real places, each picture
// checked against what the place really looks like and redrawn if wrong; narrated in the site's voice with captions.
//   GET                      → status (pictures, both videos, job)
//   POST { action: 'make' }  → draws what's missing, then makes both videos, in the background (leaving the page is fine)
//   POST { action: 'make', redraw: true } → all new pictures first
// Runs one step per invocation (each under the 5-minute limit), each step calling the next.

import ffmpegStatic from 'ffmpeg-static';
import { Redis } from '@upstash/redis';
import { waitUntil } from '@vercel/functions';
import { adminFromBasic } from './_guard.js';
import { falImage, composeReel, captionLines, coverPng, ambience, keepBlob, renderPng, el, fetchBytes, LEAD } from './_reel.js';
import { checkImage } from './_truth.js';
import { synthesize, getConfig } from './_voice.js';
import { trackEleven } from './_costs.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const config = { maxDuration: 300 };
const KEY = 'ad_reel_year';
const BASE = 'ads/year-across-australia';

const CHILD = 'one small child about six years old in a yellow bucket hat and a little red backpack, shown small in the scene, seen from behind or side-on';

// Each picture: what to paint, plus a short truth sheet the picture check holds it to.
const PICS = {
  gift: {
    prompt: `Christmas morning in a bright airy Queensland beach house, sunlight through open timber doors and louvres, a small decorated Christmas tree, ${CHILD} kneeling and opening a wrapped present, inside it a folded paper map of Australia glowing softly with a dotted path drawn on it`,
    truth: { place: 'a Sunshine Coast family home on Christmas morning', landform: 'indoors, timber floors, open doors to a sunny garden and the beach', water: 'the ocean may be visible through the doors (it is a beach house)', vegetation: 'a small Christmas tree indoors, frangipani or palms outside', wildlife: 'none', colours: 'warm morning light, white, timber, soft greens and reds', climate: 'hot sunny Australian summer morning', setting: 'coastal Queensland home', mustNot: 'snow, fireplace with snow outside, winter clothes, text', signature: 'the glowing map in the opened present' },
  },
  couch: {
    prompt: `a parent and ${CHILD.replace('seen from behind or side-on', 'curled up on the couch')} listening together to a story, an open picture book on their laps with tiny painted scenes of a coral reef and a red desert rising out of the pages like a dream, sunny Queensland living room, warm afternoon light`,
    truth: { place: 'a Sunshine Coast family living room', landform: 'indoors', water: 'none', vegetation: 'indoor plants', wildlife: 'none', colours: 'warm afternoon light, soft blues and golds', climate: 'sunny Australian summer', setting: 'coastal Queensland home', mustNot: 'snow, text, screens with writing', signature: 'the dreamlike scenes rising from the book' },
  },
  reef: {
    prompt: `the Great Barrier Reef, ${CHILD.replace('in a yellow bucket hat and a little red backpack', 'in a yellow snorkel mask and red rash vest')} snorkelling in clear turquoise shallow water over colourful branching and plate coral, a green sea turtle gliding past, small tropical fish, sunlight rippling through the water`,
    truth: { place: 'Great Barrier Reef, Queensland', landform: 'shallow coral reef under clear water', water: 'clear warm turquoise sea', vegetation: 'none (coral)', wildlife: 'green sea turtles, reef fish, coral', colours: 'turquoise, aqua, coral pinks, yellows, purples', climate: 'tropical, bright sun', setting: 'offshore reef in the Coral Sea', mustNot: 'sharks attacking, kelp forests, cold-water look, text', signature: 'coral and a sea turtle' },
  },
  uluru: {
    prompt: `Uluru at sunset glowing deep orange and red, a single enormous smooth-sided rock with vertical grooves rising from flat red sand plains, clumps of spinifex grass and a few desert oak trees, ${CHILD} standing far in front looking up at it, wide pink and gold sky`,
    truth: { place: 'Uluru, Northern Territory', landform: 'one huge isolated sandstone monolith with smooth flanks and vertical grooves, flat top, rising from flat plains', water: 'none', vegetation: 'spinifex grass, desert oaks, low desert shrubs', wildlife: 'none needed (maybe a lizard or a kangaroo far away)', colours: 'red-orange rock, red sand, pink-gold sunset sky', climate: 'hot dry desert, clear sky', setting: 'inland desert, flat in every direction', mustNot: 'water, lakes, green hills, multiple separate rocks, snow, people climbing it, text', signature: 'the single glowing red rock' },
  },
  penguins: {
    prompt: `dusk at Phillip Island in Victoria, a line of tiny little blue penguins waddling up a pale sandy beach from gentle waves towards grassy sand dunes, ${CHILD} watching quietly from behind a low timber boardwalk rail, soft violet and peach evening sky`,
    truth: { place: 'Phillip Island Penguin Parade, Victoria', landform: 'sandy beach with low grassy dunes', water: 'Bass Strait, small waves', vegetation: 'coastal grasses and low scrub on the dunes', wildlife: 'little penguins (small, blue-grey and white)', colours: 'pale sand, blue-grey sea, violet-peach dusk sky', climate: 'cool coastal evening', setting: 'southern Victorian coast', mustNot: 'large emperor or king penguins, ice, snow, icebergs, tropical palms, text', signature: 'little penguins coming ashore at dusk' },
  },
  harbour: {
    prompt: `Sydney Harbour on a bright blue day seen from a green and yellow Sydney ferry, the white shell-shaped sails of the Sydney Opera House and the arched steel Sydney Harbour Bridge behind it across sparkling blue water, ${CHILD} at the ferry rail waving`,
    truth: { place: 'Sydney Harbour, New South Wales', landform: 'harbour with the Opera House on a point and the arched Harbour Bridge', water: 'blue harbour', vegetation: 'some green parkland trees on the foreshore', wildlife: 'gulls', colours: 'white sails, blue water and sky, grey steel bridge, green and yellow ferry', climate: 'sunny', setting: 'city harbour', mustNot: 'a suspension bridge like the Golden Gate, extra opera houses, mountains, snow, text', signature: 'Opera House sails and the arched bridge' },
  },
  home: {
    prompt: `back home on a Sunshine Coast beach at golden sunset, ${CHILD} running along wet golden sand towards gentle surf, pandanus trees and green headland behind, the folded map of Australia tucked in the backpack, warm glowing sky`,
    truth: { place: 'Mooloolaba Beach, Sunshine Coast, Queensland', landform: 'long gently curving golden sand beach, low green headland at one end', water: 'gentle Pacific surf', vegetation: 'pandanus, coastal she-oaks and grasses', wildlife: 'seagulls', colours: 'golden sand, blue-green water, warm sunset sky', climate: 'warm subtropical', setting: 'coastal town beach', mustNot: 'cliffs, snow, tall mountains, text', signature: 'golden beach at sunset' },
  },
};

// Narration: one line per picture, so the pictures change with the words.
const VERSIONS = {
  A: {
    name: 'The journey',
    hook: 'A gift that arrives every week',
    lines: [
      ['gift', 'This Christmas, give a gift that keeps on arriving.'],
      ['reef', 'Every week for a year, a new story, starring the child you love. From the Reef,'],
      ['uluru', 'to the red heart of Australia.'],
      ['penguins', 'Past the little penguins,'],
      ['harbour', 'to the harbour lights.'],
      ['home', 'And all the way home again. A Year Across Australia.'],
    ],
  },
  B: {
    name: 'The gift',
    hook: 'The present that lasts all year',
    lines: [
      ['gift', 'Most presents are forgotten by January. This one is just getting started.'],
      ['couch', 'On Christmas morning, the first story arrives, starring the child you love.'],
      ['reef', 'Then every Monday, a new adventure, from you.'],
      ['uluru', 'Uluru.'],
      ['penguins', 'The penguins.'],
      ['harbour', 'The harbour. Fifty-two stories, right around Australia.'],
    ],
  },
};
const TEXT_FIX = [[/Fifty-two/g, '52']];

export const endCard = () => renderPng(el('div', { width: 1080, height: 1920, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(160deg, #1a4a78 0%, #306ca4 55%, #38a2c2 100%)', color: '#fff', padding: 90, boxSizing: 'border-box', textAlign: 'center' },
  el('div', { fontFamily: 'Jakarta', fontSize: 40, color: '#ffeebb', letterSpacing: 4 }, 'THE CHRISTMAS GIFT'),
  el('div', { fontFamily: 'Fraunces', fontSize: 108, lineHeight: 1.05, marginTop: 40, flexDirection: 'column', alignItems: 'center' }, el('div', {}, 'A Year Across'), el('div', { color: '#40dbe1' }, 'Australia')),
  el('div', { fontFamily: 'Fraunces', fontSize: 58, lineHeight: 1.25, marginTop: 70, maxWidth: 860, justifyContent: 'center' }, '52 weekly stories, starring the child you love'),
  el('div', { fontFamily: 'Jakarta', fontSize: 46, marginTop: 50, color: 'rgba(255,255,255,0.9)' }, 'Starts Christmas morning · $99'),
  el('div', { fontFamily: 'Jakarta', fontSize: 50, marginTop: 110, background: '#fff', color: '#306ca4', padding: '22px 44px', borderRadius: 60 }, 'sunnystories.co/christmas'),
  el('div', { fontFamily: 'Fraunces', fontSize: 44, marginTop: 70 }, 'Sunny ', el('span', { color: '#40dbe1', marginLeft: 12 }, 'Stories'))));

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (ffmpegStatic) process.env.FFMPEG_PATH = ffmpegStatic;
  const state = (await redis.get(KEY)) || { pics: {}, videos: {} };
  if (req.method === 'GET') return res.json(state);
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  // Handed to Muse (or undone): marks this pair of videos as with him, so the panel shows it.
  if (b.action === 'handed') {
    const made = Object.values(state.videos || {}).map((v) => v.made).join(',');
    return res.json(await save({ handed: b.undo ? null : { at: Date.now(), made } }));
  }
  if (b.action !== 'make') return res.status(400).json({ error: 'Unknown action' });

  const job = state.job || {};
  if (!b.chain && job.running && Date.now() - job.at < 6 * 60e3) return res.json({ ...state, busy: true });
  // voiceOnly: new narration on the same pictures (never redraws, even pictures the check was unsure about)
  if (!b.chain) state.job = { running: true, redraw: Boolean(b.redraw), remake: Boolean(Object.keys(state.videos || {}).length), drawn: Boolean(b.voiceOnly), at: Date.now(), startedAt: Date.now() };
  const step = nextStep(state);
  state.job = step ? { ...state.job, running: true, step, at: Date.now(), error: null } : { ...state.job, running: false, step: null, done: Date.now() };
  await redis.set(KEY, state);
  res.json(state);
  if (step) waitUntil(run(step, req));
}

function nextStep(state) {
  const job = state.job || {};
  const need = Object.keys(PICS).filter((k) => !state.pics?.[k] || (!state.pics[k].pass && !job.drawn) || (job.redraw && !job.drawn));
  if (need.length) return 'images';
  const picsAt = Math.max(...Object.values(state.pics).map((p) => p.at || 0));
  const since = job.remake ? job.startedAt : picsAt; // "Remake videos" makes both again even when the pictures haven't changed
  for (const v of Object.keys(VERSIONS)) if (!state.videos?.[v] || state.videos[v].made < Math.max(picsAt, since)) return `video${v}`;
  return null;
}

async function save(patch) {
  const latest = (await redis.get(KEY)) || { pics: {}, videos: {} };
  const next = { ...latest, ...patch };
  await redis.set(KEY, next);
  return next;
}

async function run(step, req) {
  const base = process.env.APP_URL || `https://${req.headers.host}`;
  const chain = () => fetch(`${base}/api/ad-reel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ action: 'make', chain: true }) });
  const state = await redis.get(KEY);
  try {
    if (step === 'images') {
      const job = state.job;
      const pics = { ...(state.pics || {}) };
      await Promise.all(Object.entries(PICS).map(async ([k, p]) => {
        if (pics[k]?.pass && !job.redraw) return;
        pics[k] = await draw(k, p);
      }));
      await save({ pics, job: { ...job, drawn: true, at: Date.now() } });
    } else {
      // One render at a time across all reels (renders sharing a CPU run out of time).
      const LOCK = 'reel_video_lock';
      let got = false;
      for (let i = 0; i < 20 && !got; i++) { got = await redis.set(LOCK, 'ad', { nx: true, ex: 290 }); if (!got) await new Promise((ok) => setTimeout(ok, 6000)); }
      if (!got) throw new Error('Another reel is rendering — tap Make again in a few minutes');
      try {
        const v = step.slice(-1);
        const video = await makeVideo(v, state);
        const old = (await redis.get(KEY))?.videos || {};
        // Keep the last version's links (the live ads may still use it).
        if (old[v]) video.previous = { url: old[v].url, cover: old[v].cover, script: old[v].script, made: old[v].made };
        await save({ videos: { ...old, [v]: video }, job: { ...(await redis.get(KEY)).job, at: Date.now() } });
      } finally { await redis.del(LOCK); }
    }
    await chain();
  } catch (e) {
    console.error('ad reel', step, e.message);
    const latest = (await redis.get(KEY)) || state;
    await save({ job: { ...(latest.job || {}), running: false, error: `${step}: ${e.message}`, at: Date.now() } });
  }
}

async function draw(k, p) {
  let last;
  for (let t = 0; t < 3; t++) {
    const bytes = await falImage(p.prompt + (t ? '. Show it exactly as the real place looks.' : ''));
    const check = await checkImage(bytes, p.truth, p.prompt).catch((e) => ({ pass: false, problems: [`check failed: ${e.message}`] }));
    last = { bytes, check };
    if (check.pass) break;
  }
  const url = await keepBlob(`${BASE}/${k}-${Date.now()}.jpg`, last.bytes, 'image/jpeg');
  return { url, pass: last.check.pass, problems: last.check.problems, at: Date.now() };
}

async function makeVideo(v, state) {
  const ver = VERSIONS[v];
  const text = ver.lines.map(([, line]) => line).join(' ');
  const cfg = await getConfig(redis);
  const out = await synthesize(text, cfg);
  await trackEleven('content', text.length);
  const words = out.wordAlignment;
  const audio = Buffer.from(out.audioBase64, 'base64');

  // Each picture comes in just before its line is spoken.
  let wi = 0;
  const cuts = ver.lines.map(([, line], i) => {
    const at = i === 0 ? 0 : Math.max(0, LEAD + (words[wi]?.start ?? 0) - 0.2);
    wi += line.split(/\s+/).filter(Boolean).length;
    return at;
  });
  const narr = words.at(-1)?.end || 18;
  let sfx = null;
  try { sfx = await ambience('soft summer breeze, gentle distant waves, a few birds', narr + 5); await trackEleven('content', 200); } catch { /* the sound bed is optional */ }

  const scenes = await Promise.all(ver.lines.map(([k]) => fetchBytes(state.pics[k].url)));
  const captions = captionLines(words, LEAD).map((c) => ({ ...c, text: TEXT_FIX.reduce((t, [a, b]) => t.replace(a, b), c.text) }));
  const mp4 = await composeReel({ scenes, audio, words, sfx, endCard: await endCard(), captions, minLen: 0, endLen: 3.5, cuts });
  const stamp = Date.now();
  const url = await keepBlob(`${BASE}/version-${v}-${stamp}.mp4`, mp4, 'video/mp4');
  const cover = await keepBlob(`${BASE}/cover-${v}-${stamp}.png`, await coverPng(scenes[0], ver.hook, { name: 'A Year Across Australia' }), 'image/png');
  return { url, cover, seconds: Math.round(LEAD + narr + 1 + 3.5), made: stamp, name: ver.name, script: text, sound: Boolean(sfx) };
}
