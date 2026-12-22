// Unsubscribe from the Monday email. The link is signed (see _mail.js), so it needs no login and can't be guessed.
// GET shows a one-button page (link scanners in mail apps open links, so GET alone never unsubscribes);
// POST unsubscribes, from that button or from the mail app's one-click unsubscribe (List-Unsubscribe-Post).
import { Redis } from '@upstash/redis';
import { checkSig, SITE } from './_mail.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

const page = (title, body) => `<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Sunny Stories</title>
<link rel="stylesheet" href="/next/site.css"><style>main{min-height:70vh;display:grid;place-items:center;padding:48px 20px}.box{max-width:30em}.box h1{font-size:clamp(2rem,6vw,3rem);margin-bottom:16px}.box p{color:var(--ink-soft);margin-bottom:24px}button{font:inherit}</style></head>
<body><main><div class="box">${body}</div></main></body></html>`;

export default async function handler(req, res) {
  const q = { ...(req.query || {}) };
  let email = '';
  try { email = Buffer.from(String(q.e || ''), 'base64url').toString('utf8').toLowerCase(); } catch {}
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (!email || !checkSig(email, q.s)) {
    return res.status(400).send(page('Link not recognised', `<h1>That link didn't work</h1><p>It may have been cut short. Use the unsubscribe link at the bottom of any Monday email.</p><a class="btn" href="${SITE}/">Go to Sunny Stories</a>`));
  }
  if (req.method === 'POST') {
    await redis.srem('signup_list', email);
    await redis.sadd('signup_unsub', email);
    await redis.hset(`signup:${email}`, { unsubscribed: Date.now() });
    return res.send(page('Unsubscribed', `<h1>You're unsubscribed</h1><p>No more Monday emails. Gran’s Van is still on YouTube whenever you'd like it.</p><a class="btn" href="${SITE}/">Go to Sunny Stories</a>`));
  }
  const action = `/api/unsubscribe?e=${encodeURIComponent(q.e)}&s=${encodeURIComponent(q.s)}`;
  return res.send(page('Unsubscribe', `<h1>Stop the Monday emails?</h1><p>You won't get any more emails from Sunny Stories. You can sign up again any time.</p><form method="post" action="${action}"><button class="btn" type="submit">Unsubscribe</button></form>`));
}
