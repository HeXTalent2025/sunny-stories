// Admin API for the content engine (the /content page uses it).
//   GET  ?action=week[&monday=YYYY-MM-DD]  the week's six posts with their packs
//   GET  ?action=locations                  every location and whether it has been posted
//   GET  ?action=cron                       Vercel cron (Thursday 7pm QLD): write next week; ?action=cron-muse (Saturday 9am QLD): Muse pack + email
//   POST {action:'plan', monday?, force?}   plan a week now
//   POST {action:'rewrite', locId, format}  rewrite one post's pack
//   POST {action:'status', locId, status}   'posted' | 'skipped' | 'planned'
//   POST {action:'add', date, format, local} one extra post on a date (e.g. today, to start posting now)
//   GET  ?action=upcoming&until=YYYY-MM-DD  posts still to go up, from today to that date (the Muse handoff)
//   POST {action:'muse', until, undo?}      those posts are with Muse (scheduled); undo puts them back
//   POST {action:'schedule', date, locIds}  puts already-written posts on one date, in that order (e.g. a launch batch today)
// Signed in with the browser's password prompt: any username, password = ADMIN_API_KEY.

import { Redis } from '@upstash/redis';
import { waitUntil } from '@vercel/functions';
import { kickQueue } from './_queue.js';
import { Resend } from 'resend';
import { museMarkdown, filesOf, postReady, buildMuseZip, dayLong } from './_muse.js';
import { adminFromBasic } from './_guard.js';
import { LOCATIONS, byId, mondayOf, addDays, planWeek, writePack, FORMATS, addPost, settleScheduled } from './_content.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  const action = req.query.action || req.body?.action;

  // Vercel cron (Sunday 7pm Queensland): sends "Authorization: Bearer <CRON_SECRET>".
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization === `Bearer ${secret}`) {
    // Saturday morning: next week's handover pack (files + captions in one zip), emailed so it reaches Muse before Monday.
    if (action === 'cron-muse') return res.json(await weeklyMusePack(addDays(mondayOf(), 7)));
    const out = await planWeek(redis, addDays(mondayOf(), 7));
    // Then start next week's reels in the background (research → pictures → video), ready to check on /content.
    for (const r of out.results || []) {
      if (r.ok && r.format === 'reel') await fetch(`${process.env.APP_URL || `https://${req.headers.host}`}/api/reel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ locId: r.locId, step: 'auto' }) }).catch(() => {});
    }
    return res.json(out);
  }
  if (action === 'cron' || action === 'cron-muse') return res.status(401).json({ error: 'Unauthorized' });

  if (!adminFromBasic(req)) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Sunny Stories content"');
    return res.status(401).json({ error: 'Sign in' });
  }

  if (req.method === 'GET') waitUntil(kickQueue(redis, process.env.APP_URL || `https://${req.headers.host}`));

  if (req.method === 'GET' && action === 'week') {
    const monday = req.query.monday || mondayOf();
    const plan = (await redis.get(`content_week_${monday}`)) || [];
    const posts = await Promise.all(plan.map(async (p) => ({
      ...p,
      location: byId(p.locId),
      pack: await redis.get(`content_pack_${p.locId}`),
      status: await redis.get(`content_status_${p.locId}`),
    })));
    await settleScheduled(redis, posts);
    return res.json({ monday, posts, formats: FORMATS });
  }

  if (req.method === 'GET' && action === 'locations') {
    const statuses = await Promise.all(LOCATIONS.map((l) => redis.get(`content_status_${l.id}`)));
    return res.json(LOCATIONS.map((l, i) => ({ id: l.id, name: l.name, state: l.state, emoji: l.emoji, status: statuses[i] || null })));
  }

  // Feed preview: the live Instagram grid (as it really is) plus everything planned, newest first.
  if (req.method === 'GET' && action === 'feed') {
    const live = await Promise.all(LIVE_FEED.map(async (p) => ({ ...p, live: true, location: byId(p.locId), pack: await redis.get(`content_pack_${p.locId}`) })));
    const weeks = [];
    for (let m = '2026-12-07'; m <= addDays(mondayOf(), 63); m = addDays(m, 7)) weeks.push(m);
    const plans = (await Promise.all(weeks.map((m) => redis.get(`content_week_${m}`)))).flat().filter(Boolean);
    const liveIds = new Set(LIVE_FEED.map((p) => p.locId));
    const planned = (await Promise.all(plans.filter((p) => !liveIds.has(p.locId)).map(async (p, order) => ({
      order,
      ...p, location: byId(p.locId), pack: await redis.get(`content_pack_${p.locId}`), status: await redis.get(`content_status_${p.locId}`),
    })))).filter((p) => p.status !== 'skipped');
    const slim = (p) => ({ locId: p.locId, date: p.date, format: p.format, live: Boolean(p.live), status: p.live ? 'posted' : p.status, link: p.link || null,
      order: p.order ?? 0, name: p.location?.name, hook: p.pack?.hook || null, cover: p.pack?.reelVideo?.cover || null, hasSlides: Boolean(p.pack?.slides?.length) });
    const all = [...live.map(slim), ...planned.map(slim)].sort((x, y) => y.date.localeCompare(x.date) || y.order - x.order);
    return res.json({ posts: all });
  }

  if (req.method === 'POST' && action === 'plan') {
    const monday = req.body.monday || addDays(mondayOf(), 7);
    return res.json(await planWeek(redis, monday, { force: Boolean(req.body.force) }));
  }

  if (req.method === 'POST' && action === 'rewrite') {
    const loc = byId(req.body.locId);
    if (!loc || !FORMATS[req.body.format]) return res.status(400).json({ error: 'Unknown location or format' });
    const pack = await writePack(loc, req.body.format);
    await redis.set(`content_pack_${loc.id}`, pack);
    return res.json({ pack });
  }

  // Every post from the first week on, for the Next up / With Muse / Posted lists on /content.
  if (req.method === 'GET' && action === 'all') {
    const weeks = [];
    for (let m = '2026-11-23'; m <= addDays(mondayOf(), 70); m = addDays(m, 7)) weeks.push(m);
    const plans = (await Promise.all(weeks.map((m) => redis.get(`content_week_${m}`)))).flat().filter(Boolean).map((p, order) => ({ ...p, order }));
    // A place planned twice (moved to a later week) shows once, on its latest day.
    const latest = new Map();
    for (const p of plans) if (!latest.has(p.locId) || latest.get(p.locId).date <= p.date) latest.set(p.locId, p);
    const liveBy = new Map(LIVE_FEED.map((p) => [p.locId, p]));
    const posts = await Promise.all([...latest.values()].map(async (p) => {
      const live = liveBy.get(p.locId);
      const status = await redis.get(`content_status_${p.locId}`);
      return { ...(live ? { ...p, date: live.date, format: live.format } : p), live: Boolean(live), link: live?.link || null,
        location: byId(p.locId), pack: await redis.get(`content_pack_${p.locId}`), status: live ? 'posted' : status };
    }));
    // Live posts that were never in a week plan (none today, but keep them visible if it happens).
    for (const l of LIVE_FEED) if (!latest.has(l.locId)) posts.push({ ...l, live: true, status: 'posted', location: byId(l.locId), pack: await redis.get(`content_pack_${l.locId}`) });
    await settleScheduled(redis, posts.filter((p) => !p.live));
    return res.json({ today: todayQld(), posts: posts.filter((p) => p.status !== 'skipped' && p.location), formats: FORMATS, liveFrom: '2026-11-28' });
  }

  if (req.method === 'GET' && action === 'upcoming') {
    const posts = await upcoming(req.query.until);
    // The Muse pack: posts Muse doesn't have yet whose files are all made, in posting order.
    const pack = posts.filter((p) => p.status !== 'scheduled' && postReady(p));
    return res.json({ posts, formats: FORMATS, pack: pack.map((p) => p.locId), md: pack.length ? museMarkdown(pack) : '',
      files: pack.flatMap(filesOf), zip: await redis.get('muse_zip_last') });
  }

  if (req.method === 'POST' && action === 'museZip') {
    const posts = (await upcoming(req.body.until)).filter((p) => p.status !== 'scheduled' && postReady(p));
    if (!posts.length) return res.status(400).json({ error: 'Nothing ready to hand over' });
    const z = { ...(await buildMuseZip(posts)), locIds: posts.map((p) => p.locId), from: posts[0].date, until: posts.at(-1).date, at: Date.now() };
    await redis.set('muse_zip_last', z);
    return res.json(z);
  }

  if (req.method === 'POST' && action === 'muse') {
    const ids = Array.isArray(req.body.locIds) ? req.body.locIds.map(Number) : null;
    const posts = (await upcoming(req.body.until)).filter((p) => (req.body.undo ? p.status === 'scheduled' : p.status !== 'scheduled') && (!ids || ids.includes(p.locId)));
    for (const p of posts) await redis.set(`content_status_${p.locId}`, req.body.undo ? 'planned' : 'scheduled');
    return res.json({ changed: posts.length, status: req.body.undo ? 'planned' : 'scheduled' });
  }

  if (req.method === 'POST' && action === 'schedule') {
    const { date, locIds } = req.body;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Array.isArray(locIds) || !locIds.length) return res.status(400).json({ error: 'date and locIds needed' });
    const monday = mondayOf(new Date(`${date}T02:00:00Z`));
    const key = `content_week_${monday}`;
    const ids = locIds.map(Number);
    const day = Math.round((Date.parse(date) - Date.parse(monday)) / 86400_000);
    const keep = ((await redis.get(key)) || []).filter((p) => !ids.includes(p.locId));
    const placed = [];
    for (const id of ids) {
      const pack = await redis.get(`content_pack_${id}`);
      if (!pack || !byId(id)) return res.status(404).json({ error: `No post written for location ${id}` });
      placed.push({ day, format: pack.format, local: byId(id).state === 'SC', locId: id, date });
      await redis.set(`content_status_${id}`, 'planned');
    }
    // These posts leave any other week they were in.
    for (let m = addDays(monday, -56); m <= addDays(monday, 56); m = addDays(m, 7)) {
      if (m === monday) continue;
      const other = await redis.get(`content_week_${m}`);
      if (other?.some((p) => ids.includes(p.locId))) await redis.set(`content_week_${m}`, other.filter((p) => !ids.includes(p.locId)));
    }
    const plan = [...keep, ...placed].sort((a, b) => a.date.localeCompare(b.date));
    await redis.set(key, plan);
    return res.json({ week: monday, posts: placed.length });
  }

  // Hand-edited copy (fact-checked): replaces chosen fields of a written post.
  if (req.method === 'POST' && action === 'edit') {
    const loc = byId(req.body.locId);
    const pack = loc && (await redis.get(`content_pack_${loc.id}`));
    if (!pack) return res.status(404).json({ error: 'No post written for that location' });
    const p = req.body.patch || {};
    for (const k of ['hook', 'caption', 'altText', 'saveReason', 'shareReason', 'locationTag']) if (typeof p[k] === 'string') pack[k] = p[k];
    if (Array.isArray(p.hashtags)) pack.hashtags = p.hashtags.map(String);
    if (Array.isArray(p.slides)) pack.slides = p.slides.map((x) => ({ heading: String(x.heading || ''), body: String(x.body || '') }));
    if (p.excerpt?.text && p.excerpt.text !== pack.excerpt?.text) {
      // A reel already voiced from the old words gets re-voiced (and its video remade) on its next "Make reel".
      if (pack.storybook?.narration) pack.storybook.narrationText = pack.excerpt?.text || 'old';
      pack.excerpt = { ...(pack.excerpt || {}), ...p.excerpt };
    }
    pack.edited = Date.now();
    await redis.set(`content_pack_${loc.id}`, pack);
    return res.json({ pack });
  }

  if (req.method === 'POST' && action === 'add') {
    const { date, format, local } = req.body;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !FORMATS[format]) return res.status(400).json({ error: 'date and format needed' });
    return res.json(await addPost(redis, date, format, Boolean(local)));
  }

  if (req.method === 'POST' && action === 'status') {
    const loc = byId(req.body.locId);
    if (!loc || !['posted', 'skipped', 'planned', 'scheduled'].includes(req.body.status)) return res.status(400).json({ error: 'Bad status' });
    await redis.set(`content_status_${loc.id}`, req.body.status);
    return res.json({ ok: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
}

// What's live on @sunnystoriesco right now (read off the account, Thu 10 Dec 2026), oldest first.
// The Daintree tile (5 Dec) was never posted, so it isn't here.
const LIVE_FEED = [
  { locId: 204, format: 'reel', date: '2026-11-28', link: 'https://www.instagram.com/reel/DgRhOmCMyYv/' },
  { locId: 1, format: 'carousel', date: '2026-11-28', link: 'https://www.instagram.com/p/DgRhn70jLKd/' },
  { locId: 200, format: 'reel', date: '2026-11-28', link: 'https://www.instagram.com/reel/DgRjzaDM5dG/' },
  { locId: 10, format: 'tile', date: '2026-11-28', link: 'https://www.instagram.com/p/DgRlFh5jBc3/' },
  { locId: 201, format: 'carousel', date: '2026-11-28', link: 'https://www.instagram.com/p/DgRmXuiDJcF/' },
  { locId: 30, format: 'reel', date: '2026-11-28', link: 'https://www.instagram.com/reel/DgRmi_Gsp9_/' },
  { locId: 50, format: 'tile', date: '2026-11-28', link: 'https://www.instagram.com/p/DgRm57YDAS9/' },
  { locId: 203, format: 'reel', date: '2026-11-29', link: 'https://www.instagram.com/reel/DgUrFjjiP8Z/' },
  { locId: 2, format: 'carousel', date: '2026-11-30', link: 'https://www.instagram.com/p/DgWPYgLAhwE/' },
  { locId: 205, format: 'reel', date: '2026-12-01', link: 'https://www.instagram.com/reel/DgYiciFC0dM/' },
  { locId: 11, format: 'tile', date: '2026-12-02', link: 'https://www.instagram.com/p/DgbqUU7D0bP/' },
  { locId: 206, format: 'carousel', date: '2026-12-03', link: 'https://www.instagram.com/p/Dgd9b6AjNfI/' },
  { locId: 31, format: 'reel', date: '2026-12-04', link: 'https://www.instagram.com/reel/DggiPi5u-Gv/' },
].map((p, i) => ({ ...p, order: i }));

const todayQld = () => new Date(Date.now() + 10 * 3600_000).toISOString().slice(0, 10);

/** Posts from today to `until` (inclusive) that aren't up yet, in posting order, with their packs. */
/** Saturday cron: builds next week's Muse zip and emails Jeff the link (plus anything not ready). */
async function weeklyMusePack(monday) {
  const sunday = addDays(monday, 6);
  const all = (await upcoming(sunday)).filter((p) => p.status !== 'scheduled');
  const ready = all.filter(postReady), notReady = all.filter((p) => !postReady(p));
  const z = ready.length ? { ...(await buildMuseZip(ready)), locIds: ready.map((p) => p.locId), from: ready[0].date, until: ready.at(-1).date, at: Date.now() } : null;
  if (z) await redis.set('muse_zip_last', z);
  const to = process.env.CONTENT_EMAIL || 'jeff@hextalent.com.au';
  if (process.env.RESEND_API_KEY && all.length) {
    const li = (p) => `<li>${dayLong(p.date)}: ${p.location.name} (${p.format})</li>`;
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: 'Sunny Stories <stories@sunnystories.co>', to,
      subject: z ? `Muse pack ready: week of ${dayLong(monday)}` : `Nothing ready for Muse yet: week of ${dayLong(monday)}`,
      html: `<p>Next week's Sunny Stories posts${z ? `, files and captions together (${ready.length} posts, ${z.parts.length} zip${z.parts.length > 1 ? 's' : ''}, each under 25 MB):` : ':'}</p>
        ${z ? `<p>${z.parts.map((x, k) => `<a href="${x.url}">Download pack ${z.parts.length > 1 ? `${k + 1} of ${z.parts.length} ` : ''}(${x.posts} posts, ${(x.bytes / 1e6).toFixed(1)} MB)</a>`).join('<br>')}</p><ul>${ready.map(li).join('')}</ul><p>Pass it to Muse, then tap <b>Handed to Muse</b> on sunnystories.co/content.</p>` : ''}
        ${notReady.length ? `<p><b>Not in the pack yet</b> (reel still failing the place check or not made):</p><ul>${notReady.map(li).join('')}</ul><p>Fix them on sunnystories.co/content, then make the pack again there.</p>` : ''}`,
    }).catch(() => {});
  }
  return { ok: true, ready: ready.length, notReady: notReady.map((p) => p.location.name), zip: z?.url || null };
}

async function upcoming(until) {
  const from = todayQld();
  const end = /^\d{4}-\d{2}-\d{2}$/.test(until || '') ? until : addDays(mondayOf(), 12);
  const weeks = [];
  for (let m = mondayOf(new Date(`${from}T02:00:00Z`)); m <= end; m = addDays(m, 7)) weeks.push(m);
  const plans = (await Promise.all(weeks.map((m) => redis.get(`content_week_${m}`)))).flat().filter(Boolean).map((p, order) => ({ ...p, order }));
  const posts = await Promise.all(plans.filter((p) => p.date >= from && p.date <= end).map(async (p) => ({
    ...p, location: byId(p.locId), pack: await redis.get(`content_pack_${p.locId}`), status: await redis.get(`content_status_${p.locId}`),
  })));
  return posts.filter((p) => p.status !== 'posted' && p.status !== 'skipped').sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
}
