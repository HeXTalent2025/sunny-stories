// /costs report (admin): Stripe revenue against what Sunny Stories spends.
// GET  /api/costs?days=30   → revenue (Stripe), metered costs (from costs_{day}), fixed monthly costs pro rata, ElevenLabs plan usage
// POST /api/costs { settings } → save rates and fixed costs (cost_settings)
// Money is shown in AUD; USD costs are converted at the live rate (or the rate set on the page).
import Stripe from 'stripe';
import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { getSettings, DEFAULT_SETTINGS } from './_costs.js';
import { qldDay } from './track.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
const GROUPS = ['stories', 'content', 'samples', 'admin'];
const SERVICES = ['claude', 'websearch', 'fal', 'eleven'];
const DAYS_PER_MONTH = 30.4375;

async function usdToAud(settings) {
  if (settings.usdToAud) return { rate: Number(settings.usdToAud), source: 'set on this page' };
  const c = await redis.get('fx_usd_aud').catch(() => null);
  if (c && Date.now() - c.at < 12 * 3600_000) return { rate: c.rate, source: `live (${c.date})` };
  try {
    const r = await fetch('https://api.frankfurter.app/latest?from=USD&to=AUD', { signal: AbortSignal.timeout(5000) });
    const d = await r.json();
    if (d.rates?.AUD) { await redis.set('fx_usd_aud', { rate: d.rates.AUD, date: d.date, at: Date.now() }); return { rate: d.rates.AUD, source: `live (${d.date})` }; }
  } catch { /* fall through */ }
  return { rate: c?.rate || 1.55, source: c ? `last known (${c.date})` : 'estimate — set it on this page' };
}

async function stripeByDay(fromDay) {
  const key = `costs_stripe_${fromDay}`;
  const c = await redis.get(key).catch(() => null);
  if (c && Date.now() - c.at < 5 * 60_000) return c;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  const since = Math.floor((Date.parse(`${fromDay}T00:00:00Z`) - 10 * 3600_000) / 1000); // Queensland midnight
  const days = {};
  let count = 0, currency = 'aud';
  for await (const t of stripe.balanceTransactions.list({ created: { gte: since }, limit: 100 })) {
    if (!['charge', 'payment', 'refund', 'payment_refund'].includes(t.type)) continue;
    const day = qldDay(new Date(t.created * 1000));
    const d = (days[day] ||= { gross: 0, refunds: 0, fees: 0, sales: 0 });
    currency = t.currency;
    if (t.type === 'refund' || t.type === 'payment_refund') d.refunds += -t.amount;
    else { d.gross += t.amount; d.sales += 1; }
    d.fees += t.fee;
    if (++count > 5000) break;
  }
  const out = { days, currency, at: Date.now() };
  await redis.set(key, out, { ex: 600 }).catch(() => {});
  return out;
}

async function elevenUsage() {
  try {
    const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { error: `ElevenLabs ${r.status}` };
    const d = await r.json();
    return { tier: d.tier, used: d.character_count, limit: d.character_limit, resets: d.next_character_count_reset_unix ? new Date(d.next_character_count_reset_unix * 1000).toISOString().slice(0, 10) : null };
  } catch (e) { return { error: e.message }; }
}

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });

  if (req.method === 'POST') {
    const s = req.body?.settings;
    if (!s || typeof s !== 'object') return res.status(400).json({ error: 'settings needed' });
    const clean = {
      claude: Object.fromEntries(Object.entries(s.claude || {}).map(([m, [i, o]]) => [m, [Number(i) || 0, Number(o) || 0]])),
      webSearchPer1k: Number(s.webSearchPer1k) || 0,
      falPerMp: Number(s.falPerMp) || 0,
      elevenPlanUsd: Number(s.elevenPlanUsd) || 0,
      elevenPlanCredits: Number(s.elevenPlanCredits) || DEFAULT_SETTINGS.elevenPlanCredits,
      usdToAud: s.usdToAud ? Number(s.usdToAud) : null,
      fixed: (s.fixed || []).filter((f) => f && f.name).slice(0, 30).map((f) => ({ name: String(f.name).slice(0, 60), amount: Number(f.amount) || 0, currency: f.currency === 'AUD' ? 'AUD' : 'USD' })),
    };
    await redis.set('cost_settings', clean);
    return res.json({ ok: true, settings: clean });
  }

  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 366);
  const today = qldDay();
  const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(today) - (days - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const settings = await getSettings();
  const [fx, stripe, eleven, hashes, since] = await Promise.all([
    usdToAud(settings),
    stripeByDay(dates[0]).catch((e) => ({ error: e.message, days: {} })),
    elevenUsage(),
    Promise.all(dates.map((d) => redis.hgetall(`costs_${d}`).then((h) => h || {}))),
    redis.get('costs_since'),
  ]);
  if (!since) await redis.set('costs_since', today);

  // Fixed monthly costs, per day, in AUD.
  const fixedDailyAud = settings.fixed.reduce((t, f) => t + (f.currency === 'AUD' ? f.amount : f.amount * fx.rate) / DAYS_PER_MONTH, 0);
  const elevenInFixed = settings.fixed.some((f) => /eleven/i.test(f.name) && f.amount > 0);

  const breakdown = {}; // group → service → { aud, units }
  const daily = dates.map((date, i) => {
    const h = hashes[i];
    let metered = 0;
    for (const [k, v] of Object.entries(h)) {
      const [g, svc, kind] = k.split('|');
      const b = ((breakdown[g] ||= {})[svc] ||= { aud: 0, units: 0 });
      if (kind === 'u') {
        const aud = (Number(v) / 1e6) * fx.rate;
        b.aud += aud;
        if (!(svc === 'eleven' && elevenInFixed)) metered += aud; // the plan fee already covers ElevenLabs credits
      } else b.units += Number(v);
    }
    const st = stripe.days?.[date] || { gross: 0, refunds: 0, fees: 0, sales: 0 };
    const revenue = (st.gross - st.refunds) / 100, fees = st.fees / 100;
    const costs = metered + fixedDailyAud + fees;
    return { date, gross: st.gross / 100, refunds: st.refunds / 100, fees, sales: st.sales, revenue, metered, fixed: fixedDailyAud, costs, profit: revenue - costs };
  });

  const sum = (k) => daily.reduce((t, d) => t + d[k], 0);
  const sales = sum('sales');
  const storyCosts = Object.entries(breakdown.stories || {}).reduce((t, [svc, b]) => t + (svc === 'eleven' && elevenInFixed ? 0 : b.aud), 0);
  return res.json({
    days, from: dates[0], to: today, trackingSince: since || today,
    fx, currency: (stripe.currency || 'aud').toUpperCase(), stripeError: stripe.error || null,
    totals: { gross: sum('gross'), refunds: sum('refunds'), fees: sum('fees'), revenue: sum('revenue'), metered: sum('metered'), fixed: sum('fixed'), costs: sum('costs'), profit: sum('profit'), sales },
    perSale: sales ? { storyCosts: storyCosts / sales, elevenCredits: (breakdown.stories?.eleven?.units || 0) / sales } : null,
    breakdown, groups: GROUPS, services: SERVICES, elevenInFixed,
    fixedItems: settings.fixed.map((f) => ({ ...f, periodAud: (f.currency === 'AUD' ? f.amount : f.amount * fx.rate) / DAYS_PER_MONTH * days })),
    eleven, settings, daily,
  });
}
