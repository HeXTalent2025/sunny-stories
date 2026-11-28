// Lookout report: GET /api/stats?days=7 (admin). Adds up the daily totals that /api/track keeps.

import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { SOURCES, qldDay } from './track.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

const FUNNEL = ['ViewContent', 'Lead', 'InitiateCheckout', 'Purchase', 'Subscribe'];

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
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
