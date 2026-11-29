// The Sunny Stories content engine: one Instagram post per app location, six a week.
// Modelled on On Record's weekly posts (plan the week, write each post's pack, draw the slides),
// kept to this project's stack: Redis for state, Claude for writing, /api/slide for the pictures.
//
// Redis keys
//   content_pack_{locId}   the post pack for a location (see PACK_SHAPE)
//   content_week_{monday}  [{ day, locId, format }] — the six posts planned for that week (Mon–Sat)
//   content_status_{locId} 'planned' | 'scheduled' (handed to Muse) | 'posted' | 'skipped'

import LOCATIONS from '../content/locations.json' with { type: 'json' };
import { trackClaude } from './_costs.js';
export { LOCATIONS };
export const byId = (id) => LOCATIONS.find((l) => l.id === Number(id));
export const isLocal = (l) => l.state === 'SC';

// The week (Mon–Sat, Sunday off): two Sunshine Coast posts, four from around Australia.
// carousel = 5 slides · tile = one picture · reel = storybook reel (illustrated scenes, narrated excerpt, captions) — all made for you.
export const WEEK = [
  { day: 0, format: 'carousel', local: false },
  { day: 1, format: 'reel', local: true },
  { day: 2, format: 'tile', local: false },
  { day: 3, format: 'carousel', local: true },
  { day: 4, format: 'reel', local: false },
  { day: 5, format: 'tile', local: false },
];

export const FORMATS = {
  carousel: 'Carousel — 5 slides, made for you',
  tile: 'Single tile — one picture, made for you',
  reel: 'Storybook reel — illustrated scenes, the narrated excerpt and captions, made for you',
};

const QLD = 10 * 3600_000;
/** Monday (Queensland time) of the week a date falls in, as YYYY-MM-DD. */
export function mondayOf(d = new Date()) {
  const q = new Date(d.getTime() + QLD);
  const dow = (q.getUTCDay() + 6) % 7; // Mon = 0
  return new Date(Date.UTC(q.getUTCFullYear(), q.getUTCMonth(), q.getUTCDate() - dow)).toISOString().slice(0, 10);
}
export const addDays = (ymd, n) => new Date(Date.parse(ymd) + n * 86400_000).toISOString().slice(0, 10);

/** Picks the week's locations: unused ones first, national picks rotating through the states. */
export async function pickLocations(redis, week = WEEK) {
  const statuses = await Promise.all(LOCATIONS.map((l) => redis.get(`content_status_${l.id}`)));
  const fresh = LOCATIONS.filter((_, i) => !statuses[i]);
  const pool = (local) => {
    const p = fresh.filter((l) => isLocal(l) === local);
    return p.length ? p : LOCATIONS.filter((l) => isLocal(l) === local); // everything used: go round again
  };
  const local = pool(true);
  const national = pool(false);
  // Spread national picks across states: take the next unused location from a different state each time.
  // States with the fewest places posted so far go first, so every state gets its turn.
  const usedIn = (st) => LOCATIONS.filter((l, i) => l.state === st && statuses[i]).length;
  const states = [...new Set(national.map((l) => l.state))].sort((a, b) => usedIn(a) - usedIn(b));
  const usedStates = new Set();
  const picked = [];
  for (const slot of week) {
    let loc;
    if (slot.local) loc = local.find((l) => !picked.includes(l));
    else {
      const state = states.find((s) => !usedStates.has(s) && national.some((l) => l.state === s && !picked.includes(l))) || states[0];
      usedStates.add(state);
      loc = national.find((l) => l.state === state && !picked.includes(l)) || national.find((l) => !picked.includes(l));
    }
    picked.push(loc);
  }
  return week.map((slot, i) => ({ ...slot, locId: picked[i].id }));
}

const STATE_NAMES = { NT: 'Northern Territory', NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', WA: 'Western Australia', SA: 'South Australia', TAS: 'Tasmania', ACT: 'ACT', SC: 'Sunshine Coast, QLD' };

export function packPrompt(loc, format) {
  return `You write Instagram posts for Sunny Stories (sunnystories.co, @sunnystoriesco): personalised audio stories for Australian kids, starring the child by name, set in real Australian places, narrated in a warm Australian accent. Founded by Jeff, a Sunshine Coast dad who built it for his own kids.

VOICE: warm, lyrical, locally proud. The place first, the product second. Never salesy, never "bedtime-only". Australian spelling. No exclamation-mark spam, no emoji walls (one or two at most).

THE PLACE (use only these facts — do not invent numbers, dates or claims):
${loc.name} — ${loc.area}, ${STATE_NAMES[loc.state] || loc.state}
Tags: ${loc.tags.join(', ')}
${loc.desc}

FORMAT: ${FORMATS[format]}

Write one post pack as JSON only (no markdown fences):
{
  "hook": "the first line of the caption, under 12 words, makes a parent stop scrolling",
  "caption": "4–7 short lines: hook, what kids discover at this place (one or two facts from above), a line imagining their child as the hero of a story set here, then a soft call to action — a story set here for your child, one from $2.99, link in bio. Use line breaks.",
  "hashtags": ["12–18 tags: the place, the region, Australian family travel, kids audio stories, #SunnyStories"],
  "slides": ${format === 'carousel'
    ? '[5 slides, each {"heading": "under 8 words", "body": "under 30 words"}: 1 = the hook as a big title; 2 and 3 = things kids discover here (from the facts); 4 = the hero idea, e.g. "Now imagine they\'re the hero of a story set here"; 5 = "A story set here, starring your child" with sunnystories.co]'
    : format === 'tile'
      ? '[exactly 1 slide {"heading": "one surprising, true fact from above, under 14 words", "body": "one line linking it to a story set here, under 20 words"}]'
      : '[]'},
  "excerpt": { "hero": "a common Australian first name", "age": 5, "text": "70–90 words (for a reel this is narrated over the pictures, about 30 seconds) in the voice of a Sunny Stories story: the child arriving at this place, one real sensory detail from above, ending on a small moment of wonder. Reads like literature, not marketing." },
  "altText": "one sentence describing the post image for screen readers"
}`;
}

export function parsePack(text) {
  const clean = String(text).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim();
  const pack = JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1));
  if (!pack.hook || !pack.caption || !pack.excerpt?.text) throw new Error('Pack missing hook, caption or excerpt');
  pack.slides = Array.isArray(pack.slides) ? pack.slides.filter((s) => s && (s.heading || s.body)) : [];
  pack.hashtags = (pack.hashtags || []).map((h) => (String(h).startsWith('#') ? h : `#${h}`));
  return pack;
}

export async function writePack(loc, format) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 2000, messages: [{ role: 'user', content: packPrompt(loc, format) }] }),
  });
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const data = await r.json();
  await trackClaude('content', 'claude-sonnet-4-6', data.usage);
  return { ...parsePack(data.content?.[0]?.text || ''), locId: loc.id, format, createdAt: Date.now() };
}

/** Plans a week: picks the locations, writes each pack, marks them planned. Skips a week already planned. */
export async function planWeek(redis, monday, { force = false } = {}) {
  const key = `content_week_${monday}`;
  const existing = await redis.get(key);
  if (existing && !force) return { monday, skipped: 'already planned' };
  // Rewriting a week: its unposted places go back in the pool.
  for (const p of existing || []) {
    if ((await redis.get(`content_status_${p.locId}`)) !== 'posted') await redis.del(`content_status_${p.locId}`);
  }
  const plan = await pickLocations(redis);
  const results = [];
  for (const slot of plan) {
    const loc = byId(slot.locId);
    try {
      const pack = await writePack(loc, slot.format);
      await redis.set(`content_pack_${loc.id}`, pack);
      await redis.set(`content_status_${loc.id}`, 'planned');
      results.push({ ...slot, ok: true });
    } catch (e) {
      results.push({ ...slot, ok: false, error: e.message });
    }
  }
  await redis.set(key, plan.map((p) => ({ ...p, date: addDays(monday, p.day) })));
  return { monday, results };
}

/** Adds one post on a given date (e.g. today, to start posting straight away) to that date's week. */
export async function addPost(redis, date, format, local) {
  const loc = (await pickLocations(redis, [{ day: 0, format, local }]))[0];
  const place = byId(loc.locId);
  const pack = await writePack(place, format);
  await redis.set(`content_pack_${place.id}`, pack);
  await redis.set(`content_status_${place.id}`, 'planned');
  const monday = mondayOf(new Date(`${date}T02:00:00Z`));
  const key = `content_week_${monday}`;
  const plan = ((await redis.get(key)) || []).filter((p) => p.date !== date || p.locId === place.id);
  const day = Math.round((Date.parse(date) - Date.parse(monday)) / 86400_000);
  plan.push({ day, format, local, locId: place.id, date });
  plan.sort((a, b) => a.date.localeCompare(b.date));
  await redis.set(key, plan);
  return { date, locId: place.id, name: place.name, format };
}

/** Posts handed to Muse count as posted once their day has passed (Queensland time). */
export async function settleScheduled(redis, posts) {
  const today = new Date(Date.now() + 10 * 3600_000).toISOString().slice(0, 10);
  for (const p of posts) {
    if (p.status === 'scheduled' && p.date < today) { await redis.set(`content_status_${p.locId}`, 'posted'); p.status = 'posted'; }
  }
  return posts;
}
