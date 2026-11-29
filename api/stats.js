// Lookout report: GET /api/stats?days=7 (admin). Adds up the daily totals that /api/track keeps.

import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { META_PIXEL_ID } from './_meta.js';
import { SOURCES, qldDay } from './track.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

const FUNNEL = ['ViewContent', 'Lead', 'InitiateCheckout', 'Purchase', 'Subscribe'];

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method === 'POST') return orders(req, res);
  if (req.query.capi === 'test' && /^TEST\w+$/.test(req.query.code || '')) { // sends one test Purchase to Events Manager → Test events only
    const body = { test_event_code: req.query.code, data: [{ event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), event_id: `test-${Date.now()}`, action_source: 'website',
      event_source_url: 'https://sunnystories.co/app', user_data: { client_ip_address: '203.0.113.10', client_user_agent: 'SunnyStories-CAPI-test' },
      custom_data: { currency: 'AUD', value: 2.99, content_name: 'single story', content_type: 'product' } }] };
    const r = await fetch(`https://graph.facebook.com/v21.0/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN || '')}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.json({ status: r.status, meta: await r.json().catch(() => null) });
  }
  if (req.query.capi === 'check') { // is the Conversions API token valid for our dataset? (reads only, sends no event)
    if (!process.env.META_CAPI_TOKEN) return res.json({ ok: false, error: 'META_CAPI_TOKEN not set' });
    const r = await fetch(`https://graph.facebook.com/v21.0/${META_PIXEL_ID}?fields=id,name&access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN)}`);
    const d = await r.json().catch(() => ({}));
    return res.json({ ok: r.ok, dataset: d.id ? { id: d.id, name: d.name } : null, error: d.error?.message || null });
  }
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 365);

  const today = Date.parse(qldDay());
  const dates = Array.from({ length: days }, (_, i) => new Date(today - (days - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const p = redis.pipeline();
  dates.forEach((d) => p.hgetall(`stats_${d}`));
  dates.forEach((d) => p.pfcount(`visitors_${d}`));
  p.pfcount(...dates.map((d) => `visitors_${d}`)); // unique across the whole range
  const out = await p.exec();
  const hashes = out.slice(0, days).map((h) => h || {});
  const dailyVisitors = out.slice(days, days * 2).map(Number);
  const uniqueVisitors = Number(out[days * 2]) || 0;

  const sum = {};
  for (const h of hashes) for (const [k, v] of Object.entries(h)) sum[k] = (sum[k] || 0) + Number(v);
  const pick = (prefix) => Object.entries(sum).filter(([k]) => k.startsWith(prefix) && !k.includes('|'))
    .map(([k, v]) => ({ key: k.slice(prefix.length), count: v })).sort((a, b) => b.count - a.count);

  const sources = pick('src:').map((s) => ({
    ...s,
    label: SOURCES[s.key] || s.key,
    purchases: (sum[`ev:Purchase|src:${s.key}`] || 0) + (sum[`ev:Subscribe|src:${s.key}`] || 0),
    revenue: (sum[`rev|src:${s.key}`] || 0) / 100,
  }));

  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    days, from: dates[0], to: dates[days - 1],
    visitors: uniqueVisitors,
    views: sum.views || 0,
    revenue: (sum.rev || 0) / 100,
    funnel: FUNNEL.map((e) => ({ event: e, count: sum[`ev:${e}`] || 0 })),
    plans: pick('plan:'),
    sources,
    referrers: pick('host:').slice(0, 15),
    campaigns: pick('camp:').slice(0, 15),
    pages: pick('path:').slice(0, 15),
    daily: dates.map((d, i) => ({ date: d, visitors: dailyVisitors[i] || 0, views: Number(hashes[i].views || 0) })),
  });
}

// Test orders: POST { action: 'orders', q } lists saved orders (stories_{token}) whose stories mention q;
// POST { action: 'delete-order', token, day } removes one (stories, narration audio cache) and takes its sale
// out of that day's Lookout totals. The card payment itself is refunded in Stripe, not here.
async function orders(req, res) {
  const b = req.body || {};
  if (b.action === 'orders') {
    const q = String(b.q || '').toLowerCase();
    const found = [];
    let cursor = 0;
    do {
      const [next, keys] = await redis.scan(cursor, { match: 'stories_*', count: 500 });
      cursor = Number(next);
      for (const key of keys) {
        const d = await redis.get(key);
        const stories = d?.stories || [];
        const blob = JSON.stringify(stories.map((x) => [x.hero, x.title, x.location || x.place])).toLowerCase();
        if (!q || blob.includes(q)) found.push({ token: key.slice(8), createdAt: d?.createdAt, email: d?.email ? d.email.replace(/^(.).*(@.*)$/, '$1…$2') : null, count: stories.length, first: stories[0] && { hero: stories[0].hero, title: stories[0].title } });
      }
    } while (cursor && found.length < 50);
    return res.json({ orders: found });
  }
  if (b.action === 'delete-order') {
    const token = String(b.token || '');
    if (!/^[\w-]{8,}$/.test(token)) return res.status(400).json({ error: 'token?' });
    const removed = [];
    if (await redis.del(`stories_${token}`)) removed.push(`stories_${token}`);
    let cursor = 0;
    do {
      const [next, keys] = await redis.scan(cursor, { match: `narration_*${token}_*`, count: 500 });
      cursor = Number(next);
      for (const k of keys) { await redis.del(k); removed.push(k); }
    } while (cursor);
    if (b.day) { // take the sale out of Lookout
      const key = `stats_${b.day}`;
      const h = (await redis.hgetall(key)) || {};
      const plan = b.plan || 'single';
      const cents = { single: 299, bundle: 2500, subscription: 999 }[plan] || 0;
      const src = Object.keys(h).find((k) => k.startsWith('ev:Purchase|src:') && Number(h[k]) > 0)?.split('|src:')[1];
      const p = redis.pipeline();
      if (Number(h['ev:Purchase']) > 0) p.hincrby(key, 'ev:Purchase', -1);
      if (src) { p.hincrby(key, `ev:Purchase|src:${src}`, -1); if (Number(h[`rev|src:${src}`]) >= cents) p.hincrby(key, `rev|src:${src}`, -cents); }
      if (Number(h.rev) >= cents) p.hincrby(key, 'rev', -cents);
      if (Number(h[`plan:Purchase:${plan}`]) > 0) p.hincrby(key, `plan:Purchase:${plan}`, -1);
      await p.exec();
      removed.push(`${key}: 1 ${plan} sale`);
    }
    return res.json({ removed });
  }
  return res.status(400).json({ error: 'Unknown action' });
}
