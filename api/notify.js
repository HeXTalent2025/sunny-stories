// Season 1 sign-up: "Get each new place on Monday". Keeps the email list in Redis, nothing sent yet.
//   signup_list        set of emails
//   signup:{email}     hash: at, homeschool (0/1), page
// Abuse guards: honeypot field, 6 sign-ups per IP per hour, plain email check.
import { Redis } from '@upstash/redis';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (b.website) return res.json({ ok: true }); // a bot filled the hidden field
  const email = String(b.email || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'That email address looks incomplete' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const k = `signup_rate:${ip}`;
  const n = await redis.incr(k);
  if (n === 1) await redis.expire(k, 3600);
  if (n > 6) return res.status(429).json({ error: 'Too many sign-ups from here' });
  const fresh = await redis.sadd('signup_list', email);
  await redis.hset(`signup:${email}`, { at: Date.now(), homeschool: b.homeschool ? 1 : 0, page: String(b.page || '').slice(0, 80) });
  return res.json({ ok: true, fresh: !!fresh });
}
