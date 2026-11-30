// Meta Conversions API: the Purchase sent from our server as well as the browser, so ad blockers and
// iOS don't hide sales from the campaign. Same event ID as the browser Pixel event (the Stripe session ID),
// so Meta counts each sale once. Off until META_CAPI_TOKEN is set in Vercel.
import { createHash } from 'node:crypto';

export const META_PIXEL_ID = process.env.META_PIXEL_ID || '2037439683599758';
const PRODUCT = { single: 'single story', bundle: 'collection', subscription: 'passport', year_gift: 'a year across australia', year_art: 'illustrations' };
const sha = (v) => createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');
const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

/** UTMs from the browser, cleaned to fit Stripe metadata (max 500 chars a value). */
export function utmMetadata(utm) {
  if (!utm || typeof utm !== 'object') return {};
  const out = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid']) {
    if (typeof utm[k] === 'string' && utm[k]) out[k] = utm[k].slice(0, 200);
  }
  return out;
}

/** Sends a paid Stripe session as a Purchase (once per session). Never throws: tracking must not break an order. */
export async function capiPurchase(req, session, redis, plan) {
  const token = process.env.META_CAPI_TOKEN;
  if (!token) return;
  try {
    const first = await redis.set(`capi_${session.id}`, 1, { nx: true, ex: 30 * 86400 });
    if (!first) return;
    const email = session.customer_details?.email;
    const fbclid = session.metadata?.fbclid;
    const user_data = {
      client_ip_address: String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || undefined,
      client_user_agent: req.headers['user-agent'],
      fbp: cookie(req, '_fbp'),
      fbc: cookie(req, '_fbc') || (fbclid ? `fb.1.${session.created * 1000}.${fbclid}` : undefined),
      em: email ? [sha(email)] : undefined,
      country: [sha('au')],
    };
    const body = {
      data: [{
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: session.id,
        action_source: 'website',
        event_source_url: `${process.env.APP_URL || 'https://sunnystories.co'}/app`,
        user_data,
        custom_data: { currency: 'AUD', value: (session.amount_total || 0) / 100, content_name: PRODUCT[plan] || plan, content_type: 'product' },
      }],
      ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
    };
    const r = await fetch(`https://graph.facebook.com/v21.0/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!r.ok) { console.error('capi', r.status, (await r.text()).slice(0, 300)); await redis.del(`capi_${session.id}`); }
  } catch (e) { console.error('capi', e.message); }
}
