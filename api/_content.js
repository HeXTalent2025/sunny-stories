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
  return `You write Instagram posts for Sunny Stories (sunnystories.co, @sunnystoriesco): personalised audio stories for Australian kids, the child is the hero, a new real Australian place every week, narrated in a warm Australian voice. The audience is parents and gift-givers (grandparents, godparents, aunties) in Australia.

GROWTH RULES (these decide whether the post earns followers):
1. The post must work on its own: someone who never buys anything should still enjoy it, save it or share it. It is not an ad.
2. Give it a SAVE reason (a fact worth keeping, a little list, a "save this for the school holidays" moment) and a SHARE reason (something a parent would send to another parent).
3. Sell soft: at most ONE gentle line at the very end of the caption pointing to the link in bio. No prices, dollar amounts, "free", offers or discounts anywhere: not in the caption, not on a slide, not in the excerpt.
4. Never invent anything: use only the facts below. No numbers, dates, records or claims that are not in them. No reviews, testimonials, quotes or "families love" claims. No real child's name or photo; the child is "your child" in the abstract.

VOICE: warm, specific, locally proud. Short lines. Australian English and spelling. One or two emoji at most. No exclamation-mark spam.

THE PLACE (the only facts you may use):
${loc.name} — ${loc.area}, ${STATE_NAMES[loc.state] || loc.state}
Tags: ${loc.tags.join(', ')}
${loc.desc}

FORMAT: ${FORMATS[format]}

Write one post pack as JSON only (no markdown fences):
{
  "hook": "the first line of the caption and the cover line, under 10 words: the surprising true fact or the line a parent recognises",
  "caption": "3–6 short lines with line breaks: the hook; what kids find here (one or two facts from above); the save or share nudge in plain words (e.g. 'Save this for the holidays' or 'Send this to a mum who…'); then one soft closing line, e.g. 'A story set here, starring your child. Link in bio.'",
  "hashtags": ["10–14 tags: the place, the state, kids / family travel in Australia, audio stories, #SunnyStories"],
  "slides": ${format === 'carousel'
    ? '[6 slides, each {"heading": "under 8 words", "body": "under 26 words"}: 1 = the hook as a big title; 2–5 = one true thing kids find or can do here per slide (a little list worth saving); 6 = "Now imagine they\'re the hero of a story set here." with sunnystories.co (no price)]'
    : format === 'tile'
      ? '[exactly 1 slide {"heading": "one surprising, true fact from above, under 14 words", "body": "one line, under 18 words, that makes a parent want to send it to someone (no price)"}]'
      : '[]'},
  "slideAlt": ${format === 'reel' ? '[]' : '["one sentence of alt text per slide, describing what the slide shows and says, in slide order"]'},
  "excerpt": { "hero": "a common Australian first name", "age": 5, "text": "${format === 'reel'
    ? '60–80 words narrated over the pictures. The FIRST sentence is the hook, a striking true fact or image from above, said in the first two seconds. Then the child arriving, one real sensory detail from above, ending on a small moment of wonder. Reads like literature, not marketing.'
    : '60–80 words in the voice of a Sunny Stories story: the child arriving at this place, one real sensory detail from above, ending on a small moment of wonder.'}" },
  "altText": "${format === 'reel' ? '' : 'one sentence describing the first image for screen readers'}",
  "saveReason": "one short line: why someone would save this post",
  "shareReason": "one short line: who would send it to whom, and why",
  "locationTag": "the Instagram location to tag, e.g. the place's official name and town"
}`;
}

/** House rule: no prices on Instagram. Drops "from $2.99"-style phrases (the sentence keeps its full stop). */
export function noPrice(text) {
  return String(text || '').replace(/[,;]?\s*(from|only|just|for)?\s*\$\s?\d+(\.\d\d)?/gi, '').replace(/\s+\./g, '.');
}

export function parsePack(text) {
  const clean = String(text).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim();
  const pack = JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1));
  if (!pack.hook || !pack.caption || !pack.excerpt?.text) throw new Error('Pack missing hook, caption or excerpt');
  pack.slides = Array.isArray(pack.slides) ? pack.slides.filter((s) => s && (s.heading || s.body)) : [];
  pack.hashtags = (pack.hashtags || []).map((h) => (String(h).startsWith('#') ? h : `#${h}`));
  pack.slideAlt = Array.isArray(pack.slideAlt) ? pack.slideAlt.map(String).slice(0, pack.slides.length) : [];
  // Prices only in the closing line of the caption, never on a slide.
  pack.caption = noPrice(pack.caption);
  for (const sl of pack.slides) for (const k of ['heading', 'body']) if (/\$\s?\d/.test(sl[k] || '')) sl[k] = sl[k].replace(/[,.]?\s*(from|only|just)?\s*\$\s?\d+(\.\d\d)?/gi, '').trim();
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
