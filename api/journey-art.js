// Shared pictures for the illustrated Year Across Australia stories (admin): each of the 52 stops gets an "arriving"
// and a "goodbye" picture, drawn once in the reels' style and checked against the stop's Place Truth Sheet.
//   GET                                   → { total, done, stops: [{ id, name, arrive, goodbye, ok }], job }
//   POST { action: 'make' }               → draws every stop still missing, 3 at a time, in the background
//   POST { action: 'redraw', locId }      → draws one stop again
//   POST { action: 'test', locId, child } → a sample: character + this week's personal picture (nothing is saved to a gift)

import { Redis } from '@upstash/redis';
import { waitUntil } from '@vercel/functions';
import { adminFromBasic } from './_guard.js';
import { journeyArt, makeCharacter, personalPicture } from './_storyart.js';
import LOCATIONS from '../content/locations.json' with { type: 'json' };
import JOURNEY from '../content/journey.json' with { type: 'json' };

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const config = { maxDuration: 300 };
const byId = new Map(LOCATIONS.map((l) => [l.id, l]));
const STOPS = [...new Set(JOURNEY)].map((id) => byId.get(id)); // Mooloolaba is first and last: drawn once
const JOB = 'journey_art_job';

async function status() {
  const arts = await Promise.all(STOPS.map((l) => redis.get(`journey_art_${l.id}`)));
  const stops = STOPS.map((l, i) => ({ id: l.id, name: l.name, arrive: arts[i]?.arrive || null, goodbye: arts[i]?.goodbye || null, ok: Boolean(arts[i]?.arrivePass && arts[i]?.goodbyePass) }));
  return { total: stops.length, done: stops.filter((s) => s.arrive && s.goodbye).length, stops, job: (await redis.get(JOB)) || null };
}

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method === 'GET') return res.json(await status());
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};

  if (b.action === 'test') {
    const loc = byId.get(Number(b.locId)) || STOPS[0];
    const child = { name: 'Mia', age: 6, gender: 'girl', hair: 'dark-brown', interests: ['turtles'], ...(b.child || {}) };
    const token = `test-${Date.now()}`;
    const character = await makeCharacter(token, child);
    const art = await journeyArt(redis, loc);
    const sub = { children: [child], character, storyCount: 0 };
    const story = { picture: b.picture || `the child crouching to watch something to do with ${child.interests[0]} at ${loc.name}, smiling with wonder` };
    const personal = await personalPicture(token, sub, story, loc, art.truth, b.friend ? { name: 'Sam', gender: 'boy', look: 'a green cap' } : null);
    return res.json({ character: character.url, arrive: art.arrive, personal, goodbye: art.goodbye });
  }

  if (b.action === 'redraw') {
    const loc = byId.get(Number(b.locId));
    if (!loc) return res.status(400).json({ error: 'Which stop?' });
    res.json({ started: loc.name });
    waitUntil(journeyArt(redis, loc, { redraw: true }).catch((e) => console.error('journey art', loc.name, e.message)));
    return;
  }

  if (b.action === 'make') {
    const job = (await redis.get(JOB)) || {};
    if (!b.chain && job.running && Date.now() - job.at < 6 * 60e3) return res.json({ busy: true, ...(await status()) });
    const st = await status();
    const todo = st.stops.filter((s) => !s.arrive || !s.goodbye).slice(0, 3).map((s) => byId.get(s.id));
    await redis.set(JOB, todo.length ? { running: true, at: Date.now(), working: todo.map((l) => l.name), error: job.error && b.chain ? job.error : null } : { running: false, at: Date.now(), finished: Date.now() });
    res.json({ ...st, working: todo.map((l) => l.name) });
    if (!todo.length) return;
    waitUntil((async () => {
      const errors = [];
      await Promise.all(todo.map((l) => journeyArt(redis, l).catch((e) => errors.push(`${l.name}: ${e.message}`))));
      if (errors.length) { console.error('journey art', errors.join('; ')); await redis.set(JOB, { running: false, at: Date.now(), error: errors.join('; ') }); return; }
      const base = process.env.APP_URL || `https://${req.headers.host}`;
      await fetch(`${base}/api/journey-art`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ action: 'make', chain: true }) });
    })());
    return;
  }
  return res.status(400).json({ error: 'Unknown action' });
}
