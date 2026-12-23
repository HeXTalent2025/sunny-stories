// Admin > Follow (see _follow.js). x-admin-key on every call.
//   GET                          → every account with its messages, plus today's pace
//   POST {action:'import', text} → adds pasted rows (handle, name, segment, region, followers, notes); existing ones keep their progress
//   POST {action:'mark', handle, followed|back|messaged|replied|link|fu|stopped|skipped: true|false} → ticks
//   POST {action:'edit', handle, segment?, region?, name?, hook?}  (hook = one real detail from their recent posts, put in the hello)
import { Redis } from '@upstash/redis';
import { adminFromBasic as isAdmin } from './_guard.js';
import { parseRows, firstDm, followUpDm, linkDm, segmentOf, qldToday, launched, SEGMENTS, FOLLOW_UP_DAYS, DAILY_START, DAILY, WARM_DAYS } from './_follow.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
const KEY = 'follow';
const STAMPS = { followed: 'followedAt', messaged: 'messagedAt', link: 'linkAt', fu: 'fuAt' };
const FLAGS = ['back', 'replied', 'stopped', 'skipped'];

async function all() {
  const h = (await redis.hgetall(KEY)) || {};
  return Object.values(h).map((v) => (typeof v === 'string' ? JSON.parse(v) : v));
}

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Not allowed' });
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const rows = await all(), day = qldToday(), since = Date.parse(day) - 10 * 3600e3;
    const first = rows.map((r) => r.followedAt).filter(Boolean).sort((a, b) => a - b)[0];
    const daily = first && Date.now() - first > WARM_DAYS * 864e5 ? DAILY : DAILY_START;
    return res.json({
      ok: true, day, launched: launched(day), segments: SEGMENTS, followUpDays: FOLLOW_UP_DAYS, daily,
      followsToday: rows.filter((r) => r.followedAt >= since).length,
      messagesToday: rows.filter((r) => r.messagedAt >= since || r.fuAt >= since || r.linkAt >= since).length,
      rows: rows.map((r) => ({ ...r, dm: firstDm(r, day), fu: followUpDm(r, day), link: linkDm(r) })),
    });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

  if (b.action === 'import') {
    const rows = parseRows(b.text);
    if (!rows.length) return res.status(400).json({ error: 'No Instagram handles found. One account a line: handle, name, group, town' });
    const have = (await redis.hgetall(KEY)) || {};
    let added = 0, updated = 0;
    const put = {};
    for (const r of rows) {
      const prev = have[r.handle] ? (typeof have[r.handle] === 'string' ? JSON.parse(have[r.handle]) : have[r.handle]) : null;
      if (prev) { put[r.handle] = JSON.stringify({ ...prev, name: r.name || prev.name, segment: r.segment || prev.segment, region: r.region || prev.region, followers: r.followers || prev.followers, notes: r.notes || prev.notes }); updated++; }
      else { put[r.handle] = JSON.stringify({ ...r, addedAt: Date.now() }); added++; }
      if (prev && r.rank != null) put[r.handle] = JSON.stringify({ ...JSON.parse(put[r.handle]), rank: r.rank });
    }
    await redis.hset(KEY, put);
    return res.json({ ok: true, added, updated });
  }

  const raw = b.handle && (await redis.hget(KEY, String(b.handle).toLowerCase()));
  if (!raw) return res.status(404).json({ error: 'Not on the list' });
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (b.action === 'mark') {
    for (const [k, f] of Object.entries(STAMPS)) if (k in b) r[f] = b[k] ? (r[f] || Date.now()) : null;
    for (const k of FLAGS) if (k in b) r[k] = !!b[k];
    if (b.followed === false) { r.back = false; r.messagedAt = null; }
  } else if (b.action === 'edit') {
    if (b.segment) r.segment = segmentOf(b.segment);
    for (const k of ['region', 'name', 'notes', 'hook']) if (typeof b[k] === 'string') r[k] = b[k];
  } else return res.status(400).json({ error: 'Unknown action' });
  await redis.hset(KEY, { [r.handle]: JSON.stringify(r) });
  return res.json({ ok: true, row: { ...r, dm: firstDm(r), fu: followUpDm(r), link: linkDm(r) } });
}
