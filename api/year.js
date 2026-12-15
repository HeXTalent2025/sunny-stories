// "A Year Across Australia" — the $99 Christmas gift: one payment, 52 weekly stories that take the child on a route
// around Australia (content/journey.json), starting Christmas morning, then every Monday. It ends by itself.
//   POST { action: 'checkout', child: { name, age, interests }, giverName, message, parentEmail, utm } → { url } (Stripe)
//   POST { action: 'confirm', sessionId } → { token, ... } — creates the gift (sub_{token}, journey: true) once per payment
//   GET  ?token= → what the gift page shows (child's first name, giver, message, start date, the route and progress)
import Stripe from 'stripe';
import { Redis } from '@upstash/redis';
import { Resend } from 'resend';
import { randomUUID, randomBytes } from 'node:crypto';
import { isPaidSession } from './_guard.js';
import { capiPurchase, utmMetadata } from './_meta.js';
import { moderateInputs } from './checkout.js';
import LOCATIONS from '../content/locations.json' with { type: 'json' };
import JOURNEY from '../content/journey.json' with { type: 'json' };
import { waitUntil } from '@vercel/functions';
import { makeCharacter, HAIR } from './_storyart.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const YEAR_PRICE_CENTS = 9900;
export const ART_PRICE_CENTS = 2000; // illustrations add-on
export const CHRISTMAS = '2026-12-25';
const byId = new Map(LOCATIONS.map((l) => [l.id, l]));
const qldDay = (d = new Date()) => new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 10);
const appUrl = () => process.env.APP_URL || 'https://sunnystories.co';
const clean = (s, n) => String(s || '').replace(/[<>"`\\]/g, '').trim().slice(0, n);
const gender = (g) => (g === 'boy' || g === 'girl' ? g : null);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '');

export const journeyStops = () => JOURNEY.map((id) => { const l = byId.get(id); return { id, name: l.name, area: l.area, emoji: l.emoji, state: l.state }; });

export default async function handler(req, res) {
  if (req.method === 'GET') return info(req, res);
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  // A Year Across Australia is no longer sold (Dec 2026 relaunch). /year and confirm stay up for anyone who already bought.
  if (b.action === 'checkout' || b.action === 'addArt') return res.status(410).json({ error: 'A Year Across Australia is no longer available.' });
  if (b.action === 'checkout') return checkout(req, res, b);
  if (b.action === 'confirm') return confirm(req, res, b);
  if (b.action === 'addArt') return addArt(req, res, b);
  if (b.action === 'artConfirm') return artConfirm(req, res, b);
  return res.status(400).json({ error: 'Unknown action' });
}

async function checkout(req, res, b) {
  const child = { name: clean(b.child?.name, 30), age: Math.min(12, Math.max(2, parseInt(b.child?.age, 10) || 6)),
    gender: gender(b.child?.gender), hair: HAIR[b.child?.hair] ? b.child.hair : null,
    interests: clean(b.child?.interests, 120).split(/[,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 5) };
  const friends = (Array.isArray(b.friends) ? b.friends : []).map((f) => ({ name: clean(f?.name, 30), gender: gender(f?.gender) })).filter((f) => f.name).slice(0, 4);
  const illustrated = Boolean(b.illustrated);
  const giverName = clean(b.giverName, 40), message = clean(b.message, 240), parentEmail = clean(b.parentEmail, 120).toLowerCase();
  if (!child.name) return res.status(400).json({ error: "Please add the child's first name." });
  if (!child.gender) return res.status(400).json({ error: 'Please choose boy or girl.' });
  if (!giverName) return res.status(400).json({ error: 'Please add who the gift is from.' });
  if (!emailOk(parentEmail)) return res.status(400).json({ error: "Please add the parent's email, so the stories can arrive each week." });

  const moderation = await moderateInputs([child], friends.map((f) => f.name), '', []);
  if (!moderation.safe) return res.status(400).json({ error: moderation.reason || "Something in the details isn't suitable for a children's story." });

  const tempKey = `yearform_${Date.now()}_${randomBytes(4).toString('hex')}`;
  await redis.set(tempKey, { child, friends, illustrated, giverName, message, parentEmail }, { ex: 172800 });

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: YEAR_PRICE_CENTS,
      product_data: { name: 'A Year Across Australia', description: `52 personalised weekly stories for ${child.name}, starting Christmas morning` } } },
      ...(illustrated ? [{ quantity: 1, price_data: { currency: 'aud', unit_amount: ART_PRICE_CENTS,
        product_data: { name: 'Illustrations', description: `A storybook picture on every page, with ${child.name} at each stop` } } }] : [])],
    allow_promotion_codes: true,
    metadata: { tempKey, plan: 'year_gift', illustrated: illustrated ? 'yes' : 'no', ...utmMetadata(b.utm) },
    success_url: `${appUrl()}/christmas?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/christmas`,
  });
  return res.json({ url: session.url });
}

async function confirm(req, res, b) {
  const sessionId = String(b.sessionId || '');
  if (!sessionId.startsWith('cs_')) return res.status(400).json({ error: 'Missing payment' });
  const done = await redis.get(`year_session_${sessionId}`);
  if (done) return res.json(await publicInfo(done, { amount: null }));

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!isPaidSession(session) || session.metadata?.plan !== 'year_gift') return res.status(402).json({ error: 'Payment not confirmed yet' });
  const form = await redis.get(session.metadata.tempKey);
  if (!form) return res.status(410).json({ error: 'We could not find the gift details — please contact hello@sunnystories.co' });

  // Only one gift per payment, even if this page is opened twice at once.
  if (!(await redis.set(`year_lock_${sessionId}`, 1, { nx: true, ex: 60 }))) {
    await new Promise((ok) => setTimeout(ok, 2500));
    const t = await redis.get(`year_session_${sessionId}`);
    return t ? res.json(await publicInfo(t, {})) : res.status(409).json({ error: 'Still setting up — refresh in a moment' });
  }

  const token = randomUUID();
  const today = qldDay();
  const sub = {
    active: true, plan: 'year_gift', journey: true, gift: true,
    children: [form.child], friends: form.friends || [], illustrated: Boolean(form.illustrated), selectedLocations: [], vibe: 'adventurous, warm and full of wonder', storyLength: 5,
    email: form.parentEmail, giverName: form.giverName, giverEmail: session.customer_details?.email || null, message: form.message,
    startDate: today > CHRISTMAS ? today : CHRISTMAS, storyCount: 0, passport: [], totalStories: JOURNEY.length,
    createdAt: Date.now(), stripeSession: sessionId, amount: session.amount_total,
  };
  await redis.set(`sub_${token}`, sub, { ex: 3 * 365 * 86400 });
  await redis.sadd('sub_active', token);
  await redis.set(`year_session_${sessionId}`, token, { ex: 3 * 365 * 86400 });
  if (sub.illustrated) waitUntil(drawCharacter(token));
  await capiPurchase(req, session, redis, 'year_gift');
  if (sub.giverEmail) await emailGiver(sub, token).catch((e) => console.error('year gift email', e.message));
  return res.json(await publicInfo(token, { amount: (session.amount_total ?? 0) / 100 }));
}

async function publicInfo(token, extra = {}) {
  const sub = await redis.get(`sub_${token}`);
  if (!sub?.journey) return { error: 'Gift not found' };
  const stops = journeyStops();
  return {
    token, childName: sub.children?.[0]?.name, giverName: sub.giverName, message: sub.message, startDate: sub.startDate,
    storyCount: sub.storyCount || 0, total: stops.length, stops, giftUrl: `${appUrl()}/year?token=${token}`,
    passportUrl: `${appUrl()}/app?sub_token=${token}`, illustrated: Boolean(sub.illustrated), character: sub.character?.url || null,
    gender: sub.children?.[0]?.gender || null, ...extra,
  };
}

async function info(req, res) {
  if (req.query.route) { res.setHeader('Cache-Control', 'public, s-maxage=3600'); return res.json({ stops: journeyStops(), price: YEAR_PRICE_CENTS / 100, christmas: CHRISTMAS }); }
  const token = String(req.query.token || '');
  if (!/^[0-9a-f-]{36}$/.test(token)) return res.status(400).json({ error: 'token?' });
  const out = await publicInfo(token);
  return out.error ? res.status(404).json(out) : res.json(out);
}

async function emailGiver(sub, token) {
  const child = sub.children[0].name, link = `${appUrl()}/year?token=${token}`;
  const resend = new Resend(process.env.RESEND_API_KEY);
  await resend.emails.send({
    from: 'Sunny Stories <stories@sunnystories.co>', to: sub.giverEmail,
    subject: `🎁 ${child}'s Year Across Australia is ready to give`,
    html: `<div style="font-family:Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #eef6fa">
  <div style="background:#306ca4;color:#fff;padding:28px 32px;text-align:center"><div style="font-size:38px">🎁</div><div style="font-size:21px;font-weight:700">A Year Across Australia</div><div style="color:#c8e6f5;font-size:13px;margin-top:4px">52 stories for ${child}, starting Christmas morning</div></div>
  <div style="padding:26px 32px;color:#1a2e3a;font-size:15px;line-height:1.6">
    <p>Thank you, ${sub.giverName}. ${child}'s gift is all set.</p>
    <p>On <b>Christmas morning</b> the first story arrives, set right here on the Sunshine Coast. Then every Monday for a year, a new story takes ${child} to the next stop on a journey around Australia: the Reef, the red centre, the penguins, Tasmania, the harbour, and home again. The stories go to the parent's email you gave us.</p>
    <p style="text-align:center;margin:26px 0"><a href="${link}" style="background:#38a2c2;color:#fff;text-decoration:none;font-weight:700;padding:14px 30px;border-radius:40px;display:inline-block">Open the gift page</a></p>
    <p style="font-size:13px;color:#4a6070">Share that link, or print the gift card from it to pop under the tree.</p>
  </div>
  <div style="padding:16px 32px;border-top:1px solid #eef6fa;font-size:12px;color:#4a6070;text-align:center">Sunny Stories · <a href="https://sunnystories.co" style="color:#38a2c2">sunnystories.co</a></div>
</div>`,
  });
}

// The child's storybook character, drawn once (in the background) so every weekly picture shows the same child.
async function drawCharacter(token) {
  try {
    const sub = await redis.get(`sub_${token}`);
    if (!sub?.illustrated || sub.character?.url) return;
    const character = await makeCharacter(token, sub.children[0]);
    const latest = await redis.get(`sub_${token}`);
    await redis.set(`sub_${token}`, { ...latest, character }, { ex: 3 * 365 * 86400 });
  } catch (e) { console.error('year character', token.slice(0, 8), e.message); }
}

// Add illustrations later, from the gift page ($20): pictures start with the next story.
async function addArt(req, res, b) {
  const token = String(b.token || '');
  const sub = /^[0-9a-f-]{36}$/.test(token) && (await redis.get(`sub_${token}`));
  if (!sub?.journey) return res.status(404).json({ error: 'Gift not found' });
  if (sub.illustrated) return res.status(400).json({ error: 'This gift already has illustrations' });
  const child = sub.children[0];
  const g = gender(b.gender) || child.gender;
  if (!g) return res.status(400).json({ error: 'Please choose boy or girl.' });
  const tempKey = `yearart_${Date.now()}_${randomBytes(4).toString('hex')}`;
  await redis.set(tempKey, { token, gender: g, hair: HAIR[b.hair] ? b.hair : child.hair || null }, { ex: 172800 });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: ART_PRICE_CENTS,
      product_data: { name: 'Illustrations for A Year Across Australia', description: `A storybook picture on every page, with ${child.name} at each stop` } } }],
    allow_promotion_codes: true,
    metadata: { tempKey, plan: 'year_art', ...utmMetadata(b.utm) },
    success_url: `${appUrl()}/year?token=${token}&art_session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/year?token=${token}`,
  });
  return res.json({ url: session.url });
}

async function artConfirm(req, res, b) {
  const sessionId = String(b.sessionId || '');
  if (!sessionId.startsWith('cs_')) return res.status(400).json({ error: 'Missing payment' });
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);
  if (!isPaidSession(session) || session.metadata?.plan !== 'year_art') return res.status(402).json({ error: 'Payment not confirmed yet' });
  const form = await redis.get(session.metadata.tempKey);
  if (!form) return res.status(410).json({ error: 'We could not find the gift — please contact hello@sunnystories.co' });
  const sub = await redis.get(`sub_${form.token}`);
  if (!sub) return res.status(404).json({ error: 'Gift not found' });
  if (!sub.illustrated) {
    sub.illustrated = true; sub.artSession = sessionId;
    sub.children[0] = { ...sub.children[0], gender: form.gender, hair: form.hair };
    await redis.set(`sub_${form.token}`, sub, { ex: 3 * 365 * 86400 });
    await capiPurchase(req, session, redis, 'year_art');
    waitUntil(drawCharacter(form.token));
  }
  return res.json({ ...(await publicInfo(form.token)), amount: (session.amount_total ?? 0) / 100 });
}
