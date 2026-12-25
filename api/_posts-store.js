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
