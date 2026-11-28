// Shared checks that keep the paid endpoints (generate, narrate) for paying customers only.
// Files starting with "_" in /api are not deployed as functions.

import Stripe from 'stripe';

// A checkout session counts as paid when Stripe took the money, when a 100% promo code
// (e.g. a free access code) meant nothing was owed, or when a subscription checkout completed.
export function isPaidSession(session) {
  if (!session) return false;
  if (session.mode === 'subscription') return session.status === 'complete';
  return session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
}

export async function verifySession(sessionId) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) return null;
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return isPaidSession(session) ? session : null;
  } catch {
    return null;
  }
}

// Counts uses of something (per session) and says whether it is still under its limit.
export async function underLimit(redis, key, limit, ttlSeconds = 86400) {
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, ttlSeconds);
  return n <= limit;
}

// Server-side scripts (marketing audio, the content engine) send this header instead of a customer session.
export function isAdmin(req) {
  const key = process.env.ADMIN_API_KEY;
  return Boolean(key) && req.headers['x-admin-key'] === key;
}

// Admin pages: the browser's password prompt (any username, password = ADMIN_API_KEY) or the x-admin-key header.
export function adminFromBasic(req) {
  const key = process.env.ADMIN_API_KEY;
  if (!key) return false;
  if (req.headers['x-admin-key'] === key) return true;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const pass = Buffer.from(m[1], 'base64').toString().split(':').slice(1).join(':');
  return pass === key;
}
