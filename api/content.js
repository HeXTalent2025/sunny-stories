// Admin API for the content engine (the /content page uses it).
//   GET  ?action=week[&monday=YYYY-MM-DD]  the week's six posts with their packs
//   GET  ?action=locations                  every location and whether it has been posted
//   GET  ?action=cron                       Vercel cron (Sunday): plan next week
//   POST {action:'plan', monday?, force?}   plan a week now
//   POST {action:'rewrite', locId, format}  rewrite one post's pack
//   POST {action:'status', locId, status}   'posted' | 'skipped' | 'planned'
// Signed in with the browser's password prompt: any username, password = ADMIN_API_KEY.

import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { LOCATIONS, byId, mondayOf, addDays, planWeek, writePack, FORMATS } from './_content.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  const action = req.query.action || req.body?.action;

  // Vercel cron (Sunday 7pm Queensland): sends "Authorization: Bearer <CRON_SECRET>".
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization === `Bearer ${secret}`) {
    return res.json(await planWeek(redis, addDays(mondayOf(), 7)));
  }
  if (action === 'cron') return res.status(401).json({ error: 'Unauthorized' });

  if (!adminFromBasic(req)) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Sunny Stories content"');
    return res.status(401).json({ error: 'Sign in' });
  }

  if (req.method === 'GET' && action === 'week') {
    const monday = req.query.monday || mondayOf();
    const plan = (await redis.get(`content_week_${monday}`)) || [];
    const posts = await Promise.all(plan.map(async (p) => ({
      ...p,
      location: byId(p.locId),
      pack: await redis.get(`content_pack_${p.locId}`),
      status: await redis.get(`content_status_${p.locId}`),
    })));
    return res.json({ monday, posts, formats: FORMATS });
  }

  if (req.method === 'GET' && action === 'locations') {
    const statuses = await Promise.all(LOCATIONS.map((l) => redis.get(`content_status_${l.id}`)));
    return res.json(LOCATIONS.map((l, i) => ({ id: l.id, name: l.name, state: l.state, emoji: l.emoji, status: statuses[i] || null })));
  }

  if (req.method === 'POST' && action === 'plan') {
    const monday = req.body.monday || addDays(mondayOf(), 7);
    return res.json(await planWeek(redis, monday, { force: Boolean(req.body.force) }));
  }

  if (req.method === 'POST' && action === 'rewrite') {
    const loc = byId(req.body.locId);
    if (!loc || !FORMATS[req.body.format]) return res.status(400).json({ error: 'Unknown location or format' });
    const pack = await writePack(loc, req.body.format);
    await redis.set(`content_pack_${loc.id}`, pack);
    return res.json({ pack });
  }

  if (req.method === 'POST' && action === 'status') {
    const loc = byId(req.body.locId);
    if (!loc || !['posted', 'skipped', 'planned'].includes(req.body.status)) return res.status(400).json({ error: 'Bad status' });
    await redis.set(`content_status_${loc.id}`, req.body.status);
    return res.json({ ok: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
}
