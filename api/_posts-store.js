// The post run's store (Redis hash 'posts'), shared by /api/posts (Jeff's admin) and /api/muse (Muse's feed). Not a function.
import { Redis } from '@upstash/redis';
import { SEED } from './_posts-seed.js';

export const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const HASH = 'posts';
// 'held' = Muse couldn't schedule or post it (with a reason); Jeff sees why on the Content page
export const STATUSES = ['needs_ok', 'approved', 'with_muse', 'scheduled', 'posted', 'held'];
export const qldToday = () => new Date(Date.now() + 10 * 3600e3).toISOString().slice(0, 10);

export async function allPosts() {
  if (await redis.set('posts_seeded', 1, { nx: true })) {
    const now = Date.now();
    await redis.hset(HASH, Object.fromEntries(SEED.map((p) => [p.id, { ...p, createdAt: now, updatedAt: now }])));
  }
  const h = (await redis.hgetall(HASH)) || {};
  return Object.values(h).map((p) => (typeof p === 'string' ? JSON.parse(p) : p));
}
export const savePost = (p) => redis.hset(HASH, { [p.id]: p });

// ADS (Jeff, 26 Dec 2026: an Ads tab in Content). post.ad = { state: not_added|live|paused|ended, campaignId, adId,
// results: { spend (AUD), follows, profileVisits, impressions, reach, from, to }, updatedAt, by: 'muse'|'jeff' }.
// Results are the campaign's running totals for that creative (Meta's own figures), replaced on each report.
export const AD_STATES = ['not_added', 'live', 'paused', 'ended'];
const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v) * 100) / 100 : NaN);
export function mergeAd(prev = {}, b = {}, by = 'muse') {
  const out = { ...prev, results: { ...(prev.results || {}) } };
  if (b.state !== undefined) { if (!AD_STATES.includes(b.state)) return { error: `state must be one of ${AD_STATES.join(', ')}` }; out.state = b.state; }
  for (const [k, src] of [['campaignId', 'campaign_id'], ['adId', 'ad_id']]) if (b[src] !== undefined || b[k] !== undefined) out[k] = String(b[src] ?? b[k] ?? '').slice(0, 80) || null;
  for (const [k, src] of [['spend', 'spend'], ['follows', 'follows'], ['profileVisits', 'profile_visits'], ['impressions', 'impressions'], ['reach', 'reach']]) {
    const v = num(b[src] ?? b[k]); if (Number.isNaN(v)) return { error: `${src} must be a number` }; if (v !== undefined) out.results[k] = v;
  }
  for (const [k, src] of [['from', 'date_from'], ['to', 'date_to']]) { const v = b[src] ?? b[k]; if (v !== undefined) { if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: `${src} is YYYY-MM-DD` }; out.results[k] = v || null; } }
  out.state ||= Object.keys(out.results).length ? 'live' : 'not_added';
  out.updatedAt = Date.now(); out.by = by;
  return { ad: out };
}

// CHANGES (Muse brief, 26 Dec 2026): every change to what Muse posts is stamped on the post, so the feed can say what
// changed and flag edits to something Muse has already scheduled. post.changes = last 10 [{at, fields, by}],
// post.contentAt = when the content last changed.
export const CONTENT_FIELDS = ['caption', 'alt', 'files', 'cover', 'date', 'time', 'where', 'title', 'youtubeTitle', 'tags', 'notes', 'playlist'];
export function stampChange(prev, next, by = 'jeff') {
  const fields = CONTENT_FIELDS.filter((k) => JSON.stringify(prev?.[k] ?? null) !== JSON.stringify(next[k] ?? null));
  if (!prev || !fields.length) return next;
  const at = Date.now();
  return { ...next, contentAt: at, changes: [...(prev.changes || []), { at, fields, by }].slice(-10) };
}
