// Lookout for Sunny Stories: our own analytics, no third party. Ported from On Record's Lookout.
// Keeps daily totals only — page views, unique visitors, where visits came from (referring host or utm tags),
// ad campaigns, and funnel events (sample listens, checkouts, purchases) credited to the visit's source.
// No IP address and nothing about the person: a random first-party cookie tells new visitors from repeat ones.
//
// Redis, per Queensland day (kept 400 days):
//   stats_{day}     hash  views, path:/x, src:instagram, host:l.instagram.com, camp:spring-promo,
//                         ev:Purchase, ev:Purchase|src:facebook, rev (cents), rev|src:facebook
//   visitors_{day}  HyperLogLog of visitor ids

import { randomBytes } from 'node:crypto';
import { Redis } from '@upstash/redis';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

const EVENTS = new Set(['ViewContent', 'Lead', 'InitiateCheckout', 'Purchase', 'Subscribe']);
const PLAN_CENTS = { single: 299, bundle: 2500, subscription: 999, year_gift: 9900, year_art: 2000 };
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp|vercel/i;
const TTL = 400 * 86400;

export const SOURCES = {
  google: 'Google search', bing: 'Bing search', other_search: 'Other search engines',
  chatgpt: 'ChatGPT', perplexity: 'Perplexity', gemini: 'Gemini', copilot: 'Copilot', claude: 'Claude',
  facebook: 'Facebook', instagram: 'Instagram', other_social: 'Other social',
  email: 'Email', qr: 'QR codes and print', referral: 'Other websites', direct: 'Direct (typed or saved)',
};

const RULES = [
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/^gemini\.google\.com$|^bard\.google\.com$/, 'gemini'],
  [/^copilot\.microsoft\.com$|(^|\.)copilot\./, 'copilot'],
  [/(^|\.)claude\.ai$/, 'claude'],
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)(duckduckgo\.com|yahoo\.com|ecosia\.org|search\.brave\.com|startpage\.com)$/, 'other_search'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(t\.co|x\.com|twitter\.com|reddit\.com|youtube\.com|tiktok\.com|pinterest\.|linkedin\.com|lnkd\.in)/, 'other_social'],
  [/(^|\.)(mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com)$/, 'email'],
];

function classifyHost(host) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  if (!h) return 'direct';
  for (const [re, s] of RULES) if (re.test(h)) return s;
  return 'referral';
}

/** From utm_source ("ig", "facebook", "flyer") or the referrer's host. Meta ads tag utm_source=facebook/instagram. */
export function classify(utm, refHost) {
  const u = String(utm || '').toLowerCase();
  if (u) {
    if (/qr|flyer|letterbox|print|poster/.test(u)) return { source: 'qr', host: '' };
    if (/^(ig|insta)/.test(u)) return { source: 'instagram', host: '' };
    if (/^(fb|meta)/.test(u)) return { source: 'facebook', host: '' };
    if (/mail|newsletter|resend/.test(u)) return { source: 'email', host: '' };
    const s = classifyHost(u.includes('.') ? u : `${u}.com`);
    if (s !== 'referral') return { source: s, host: '' };
  }
  return { source: classifyHost(refHost), host: String(refHost || '').toLowerCase().replace(/^www\./, '').slice(0, 80) };
}

export const qldDay = (d = new Date()) => new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 10);
const clip = (s, n) => String(s || '').replace(/[^\w\-./ ]/g, '').slice(0, n);

function readCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (BOT.test(req.headers['user-agent'] || '')) return res.status(204).end();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const type = String(body.type || '');
  if (type !== 'visit' && !EVENTS.has(type)) return res.status(204).end();
  const path = String(body.path || '/').split('?')[0].slice(0, 120);
  if (!path.startsWith('/') || /^\/(api|content|lookout)/.test(path)) return res.status(204).end();

  const jar = readCookies(req);
  let vid = jar.ss_vid;
  const freshVisitor = !vid || !/^[\w-]{10,40}$/.test(vid);
  if (freshVisitor) vid = randomBytes(12).toString('base64url');
  let source = /^[a-z_]{2,20}$/.test(jar.ss_src || '') ? jar.ss_src : 'direct';
  const cookies = [];

  const day = qldDay();
  const key = `stats_${day}`;
  const p = redis.pipeline();

  if (type === 'visit') {
    p.hincrby(key, 'views', 1);
    p.hincrby(key, `path:${path}`, 1);
    p.pfadd(`visitors_${day}`, vid);
    let refHost = '';
    try { refHost = body.ref ? new URL(body.ref).host : ''; } catch { /* not a URL */ }
    const own = refHost.replace(/^www\./, '') === String(req.headers.host || '').replace(/^www\./, '');
    if (body.landing && !own) {
      const c = classify(clip(body.utm, 60), refHost);
      source = c.source;
      p.hincrby(key, `src:${c.source}`, 1);
      if (c.host) p.hincrby(key, `host:${c.host}`, 1);
      if (body.campaign) p.hincrby(key, `camp:${clip(body.campaign, 60)}`, 1);
      // Remember where this visit came from (30 days) so later purchases are credited to it.
      cookies.push(`ss_src=${source}; Max-Age=${30 * 86400}; Path=/; SameSite=Lax; Secure; HttpOnly`);
    }
  } else {
    p.hincrby(key, `ev:${type}`, 1);
    p.hincrby(key, `ev:${type}|src:${source}`, 1);
    const cents = (type === 'Purchase' || type === 'Subscribe') ? PLAN_CENTS[body.plan] || 0 : 0;
    if (cents) { p.hincrby(key, 'rev', cents); p.hincrby(key, `rev|src:${source}`, cents); }
    if (body.plan && PLAN_CENTS[body.plan]) p.hincrby(key, `plan:${type}:${body.plan}`, 1);
  }
  p.expire(key, TTL);
  p.expire(`visitors_${day}`, TTL);
  await p.exec().catch((e) => console.error('track write failed', e.message));

  if (freshVisitor) cookies.push(`ss_vid=${vid}; Max-Age=${365 * 86400}; Path=/; SameSite=Lax; Secure; HttpOnly`);
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  return res.status(204).end();
}
