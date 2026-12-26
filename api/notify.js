// Season 1 sign-up: "Get each new place on Monday". Keeps the email list in Redis and sends a welcome email (_mail.js).
// The Monday email itself is api/newsletter.js.
//   signup_list        set of emails
//   signup:{email}     hash: at, homeschool (0/1), page
// Abuse guards: honeypot field, 6 sign-ups per IP per hour, plain email check.
import { Redis } from '@upstash/redis';
import { welcomeEmail, message, resend } from './_mail.js';
import { claim, done, release } from './_sent.js';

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
  await redis.srem('signup_unsub', email); // signing up again undoes an unsubscribe
  if (fresh && await claim(email, 'welcome')) { // the sent record means a re-sign-up never gets a second welcome
    try {
      const { data, error } = await resend().emails.send(message(email, welcomeEmail(email, !!b.homeschool)));
      if (!error) { await done(email, 'welcome', data?.id); await redis.hset(`signup:${email}`, { welcomed: Date.now(), song: 1 }); } // the welcome carries the song, so the song email skips them
      else { await release(email, 'welcome'); console.error('welcome', error); }
    } catch (e) { await release(email, 'welcome'); console.error('welcome', e); } // the sign-up still counts if the email fails
  }
  return res.json({ ok: true, fresh: !!fresh });
}
