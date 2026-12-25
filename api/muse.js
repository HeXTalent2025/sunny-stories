// /api/muse: Muse's feed over the admin Content page (Jeff, 26 Dec 2026: "single source of truth stays admin").
// Muse reads what Jeff has approved and reports back what it scheduled, posted or had to hold. It can't edit content,
// approve anything, publish from admin or see anything but the post run.
//
//   GET  /api/muse                        → this API described (no key needed)
//   GET  /api/muse/content                → approved, scheduled, posted and held items (?status=a,b ?from=YYYY-MM-DD
//                                           ?to=YYYY-MM-DD ?since=ISO time: only items changed since then)
//   GET  /api/muse/content/{id}           → one item
// Every item carries changes[] (what changed, when, by whom), edited_after_scheduled, and assets[] with bytes, sha256,
// width, height, aspect and duration_seconds. A post Jeff pulls back to change comes back as status 'withdrawn'.
// Episodes are items of type 'episode' (YouTube) with youtube {playlist, related_short}; their Shorts carry related_episode.
//   POST /api/muse/content/{id}/status    → {status: scheduled|posted|held|failed, scheduled_at?, platform_ids?,
//                                           live_urls?, reason?, version?}
//   POST /api/muse/content/{id}/ads       → this creative in the Followers campaign: {state: not_added|live|paused|ended,
//                                           campaign_id?, ad_id?, spend, follows, profile_visits, impressions?, reach?,
//                                           date_from?, date_to?}: the campaign's running totals for it, in AUD.
//                                           Reporting never adds anything to ads: that stays Jeff's call.
// Auth: "Authorization: Bearer <key>". Keys live in the Vercel env var MUSE_API_KEY (comma-separated, so a new key can
// be added before the old one is removed: that's the rotation). Without it the feed is off.
// Drafts (waiting for Jeff's OK) are never returned and can never be scheduled or posted.
import crypto from 'node:crypto';
import { STATUSES, allPosts, savePost, mergeAd, redis } from './_posts-store.js';
import { assetMeta } from './_assets.js';

const OUT = { approved: 'approved', with_muse: 'approved', scheduled: 'scheduled', posted: 'posted', held: 'held' }; // needs_ok = draft, never served
const READY = ['approved', 'with_muse', 'scheduled', 'held'];   // what Muse may report on
const clean = (s, n = 2000) => String(s ?? '').slice(0, n);
const urlOk = (u) => /^https:\/\/[^\s]+$/.test(String(u || ''));

function authed(req) {
  const keys = String(process.env.MUSE_API_KEY || '').split(',').map((k) => k.trim()).filter((k) => k.length >= 24);
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!keys.length) return null; // not set up
  return keys.some((k) => k.length === got.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(got)));
}

const version = (p) => crypto.createHash('sha1').update(JSON.stringify([p.caption, p.alt, p.files, p.cover, p.date, p.time, p.where, p.title, p.youtubeTitle, p.tags, p.notes, p.playlist || null])).digest('hex').slice(0, 12);
const fromNotes = (notes, label) => { const m = String(notes || '').match(new RegExp(`${label}:\\s*(.+?)\\.(?:\\s|$)`, 'i')); return m ? m[1].trim() : null; };
const kindOf = (u) => (/\.srt(\?|$)/i.test(u) ? 'captions' : /\.(mp4|mov)(\?|$)/i.test(u) ? 'video' : /\.(png|jpe?g|webp)(\?|$)/i.test(u) ? 'image' : 'file');

const iso = (t) => (t ? new Date(t).toISOString() : null);
const lastScheduled = (p) => Math.max(0, ...((p.muse?.history || []).filter((h) => h.status === 'scheduled').map((h) => h.at)));
const r2 = (x) => Math.round(x * 100) / 100;

// A draft Muse may already hold: approved once, then changed by Jeff. Served as 'withdrawn' (no content) so Muse
// unschedules it until it comes back approved.
const withdrawnItem = (p) => ({
  id: p.id, title: p.title, status: 'withdrawn',
  reason: 'Jeff is changing this. Take it off the schedule until it comes back approved, then fetch it again.',
  changes: (p.changes || []).map((c) => ({ at: iso(c.at), fields: c.fields, by: c.by })),
  updated_at: iso(p.updatedAt || p.createdAt || 0), version: null,
});

function item(p, meta = {}) {
  const where = p.where || [], yt = where.includes('youtube'), short = where.includes('shorts');
  const type = p.type || (String(p.id).startsWith('song') ? 'song' : p.kind);
  const tags = p.tags?.length ? p.tags : (fromNotes(p.notes, 'Tags') || '').split(',').map((t) => t.trim()).filter(Boolean);
  const files = [...(p.files || []).map((f) => ({ label: f.label, url: f.url })), ...(p.cover && !(p.files || []).some((f) => f.url === p.cover) ? [{ label: 'Cover', url: p.cover }] : [])];
  const r = p.ad?.results || {}, sched = lastScheduled(p);
  return {
    id: p.id, title: p.title, type,
    platforms: [...new Set(where.map((w) => (w === 'shorts' ? 'youtube' : w)))],
    youtube_short: short,
    status: OUT[p.status],
    scheduled_at: p.date ? `${p.date}T${p.time || '09:00'}:00+10:00` : null, // Queensland time is canonical
    caption: yt && !short ? null : p.caption,                                 // social caption, word for word
    description: yt && !short ? p.caption : null,                             // YouTube description, word for word
    youtube_title: yt || short ? (p.youtubeTitle || fromNotes(p.notes, yt && !short ? 'YouTube title' : 'Shorts title')) : null,
    tags: yt || short ? tags : [],
    alt_text: p.alt || null,
    // each file with what Muse needs to check it before posting: compare bytes and sha256 after download
    assets: files.map((f) => {
      const m = meta[f.url];
      return { label: f.label, url: f.url, kind: kindOf(f.url),
        bytes: m?.ok ? m.bytes : null, sha256: m?.ok ? m.sha256 : null, width: m?.width ?? null, height: m?.height ?? null,
        aspect: m?.aspect ?? null, duration_seconds: m?.duration_seconds ?? null,
        check: m ? (m.ok ? 'ok' : `couldn't fetch: ${m.error}`) : 'pending' };
    }),
    cover_url: p.cover || null,
    youtube: yt || short ? {
      made_for_kids: true, category: 'Education', comments: 'off',
      playlist: p.playlist || "Gran's Van: Season 1",
      related_short: p.relatedShort || null,     // the Short's item id (episodes)
      related_episode: p.relatedEpisode || null, // the episode's item id (Shorts): link it as the related video
    } : null,
    rules: {
      made_for_kids: true,                 // every Gran's Van video is made for kids
      ad_eligible: p.adEligible === true,  // false = organic only; Muse adds to a campaign only when Jeff has said so
      caption_verbatim: true, no_audio_changes: true,
      notes: p.notes || null,
    },
    episode: p.episode || null,
    muse: p.muse || null,                  // what Muse last reported (ids, live links, reason)
    ad: p.ad ? {
      state: p.ad.state, campaign_id: p.ad.campaignId || null, ad_id: p.ad.adId || null, results: r,
      cost_per_follower: r.follows && r.spend !== undefined ? r2(r.spend / r.follows) : null,
      follow_rate: r.follows && r.profileVisits ? r2(r.follows / r.profileVisits) : null,
      running_without_ok: p.ad.state === 'live' && p.adEligible !== true,
      updated_at: iso(p.ad.updatedAt),
    } : null,
    // what changed, newest last; edited_after_scheduled = Jeff changed it after you reported it scheduled: fetch again
    // and update the scheduled post before it goes out
    changes: (p.changes || []).map((c) => ({ at: iso(c.at), fields: c.fields, by: c.by })),
    content_updated_at: iso(p.contentAt || p.createdAt),
    edited_after_scheduled: !!(sched && (p.contentAt || 0) > sched && p.status !== 'posted'),
    updated_at: iso(p.updatedAt || p.createdAt || 0),
    version: version(p),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const parts = String(req.query.path || '').split('/').filter(Boolean); // via vercel.json: /api/muse/content/{id}/status → path=content/{id}/status
  if (!parts.length && req.method === 'GET') return res.json({
    name: 'Sunny Stories content feed for Muse',
    auth: 'Authorization: Bearer <key>',
    endpoints: ['GET /api/muse/content?status=&from=&to=&since=', 'GET /api/muse/content/{id}', 'POST /api/muse/content/{id}/status', 'POST /api/muse/content/{id}/ads'],
    guide: 'Poll GET /api/muse/content?since=<the now from your last read> every few hours. Anything changed comes back with changes[]; edited_after_scheduled = update the scheduled post; status withdrawn = unschedule it. Check each download against assets[].bytes and sha256.',
    statuses_in: ['approved', 'scheduled', 'posted', 'held', 'withdrawn'], statuses_out: ['scheduled', 'posted', 'held', 'failed'],
  });
  const ok = authed(req);
  if (ok === null) return res.status(503).json({ error: 'The Muse feed is not switched on yet (no key set).' });
  if (!ok) return res.status(401).json({ error: 'Wrong or missing key' });
  if (parts[0] !== 'content') return res.status(404).json({ error: 'Not found' });

  const every = await allPosts();
  const posts = every.filter((p) => p.status !== 'needs_ok' && STATUSES.includes(p.status));
  const pulled = every.filter((p) => p.status === 'needs_ok' && (p.changedSinceOk || p.muse));
  const id = parts[1];
  const metaFor = (list) => assetMeta(list.flatMap((p) => [...(p.files || []).map((f) => f.url), p.cover]), 20000);

  if (req.method === 'GET') {
    if (id) {
      const p = posts.find((x) => x.id === id);
      if (p) return res.json({ item: item(p, await metaFor([p])) });
      const w = pulled.find((x) => x.id === id);
      return w ? res.json({ item: withdrawnItem(w) }) : res.status(404).json({ error: 'No such approved item' });
    }
    const q = req.query, want = q.status ? String(q.status).split(',') : null, since = q.since ? Date.parse(q.since) : null;
    let list = posts;
    if (q.from) list = list.filter((p) => p.date && p.date >= q.from);
    if (q.to) list = list.filter((p) => p.date && p.date <= q.to);
    if (since) list = list.filter((p) => (p.updatedAt || 0) > since);
    if (want) list = list.filter((p) => want.includes(OUT[p.status]));
    const meta = await metaFor(list);
    let items = list.map((p) => item(p, meta));
    let gone = pulled;
    if (since) gone = gone.filter((p) => (p.updatedAt || 0) > since);
    if (want && !want.includes('withdrawn')) gone = [];
    items = [...items, ...gone.map(withdrawnItem)];
    items.sort((a, b) => String(a.scheduled_at || '9').localeCompare(String(b.scheduled_at || '9')));
    const pending = items.reduce((n, it) => n + (it.assets || []).filter((a) => a.check === 'pending').length, 0);
    return res.json({ now: new Date().toISOString(), count: items.length, assets_pending: pending, items });
  }

  if (req.method === 'POST' && id && parts[2] === 'status') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const all = await allPosts(), p = all.find((x) => x.id === id);
    if (!p) return res.status(404).json({ error: 'No such item' });
    if (p.status === 'needs_ok') return res.status(409).json({ error: p.changedSinceOk || p.muse ? 'Withdrawn: Jeff is changing this. Unschedule it until it comes back approved' : 'Not approved by Jeff yet: do not schedule or post it' });
    const s = String(b.status || '');
    if (!['scheduled', 'posted', 'held', 'failed'].includes(s)) return res.status(400).json({ error: 'status must be scheduled, posted, held or failed' });
    if (s === 'scheduled' && !READY.includes(p.status)) return res.status(409).json({ error: `It is already ${OUT[p.status]}` });
    if (b.version && b.version !== version(p)) return res.status(409).json({ error: 'This item changed since you read it: fetch it again', version: version(p) });
    if ((s === 'held' || s === 'failed') && !clean(b.reason).trim()) return res.status(400).json({ error: 'Say why in reason' });
    const ids = Object.fromEntries(Object.entries(b.platform_ids || {}).filter(([k]) => ['instagram', 'facebook', 'youtube'].includes(k)).map(([k, v]) => [k, clean(v, 120)]));
    const links = Object.fromEntries(Object.entries(b.live_urls || {}).filter(([k, v]) => ['instagram', 'facebook', 'youtube'].includes(k) && urlOk(v)).map(([k, v]) => [k, clean(v, 300)]));
    const now = Date.now(), prev = p.muse || {};
    const muse = {
      platformIds: { ...(prev.platformIds || {}), ...ids }, liveUrls: { ...(prev.liveUrls || {}), ...links },
      scheduledAt: s === 'scheduled' && b.scheduled_at ? clean(b.scheduled_at, 40) : prev.scheduledAt || null,
      reason: s === 'held' || s === 'failed' ? clean(b.reason, 500) : null, failed: s === 'failed',
      last: { status: s, at: now }, history: [...(prev.history || []), { status: s, at: now, reason: b.reason ? clean(b.reason, 200) : undefined }].slice(-20),
    };
    const next = { ...p, status: s === 'failed' ? 'held' : s, muse, updatedAt: now, [`${s === 'failed' ? 'held' : s}At`]: now };
    await savePost(next);
    if (p.episode && (p.type === 'episode' || p.kind === 'episode') && (s === 'scheduled' || s === 'posted')) { // the episode's tracker moves too
      const key = `episode_${p.episode}`, ep = (await redis.get(key)) || { n: p.episode }, m = { ...(ep.muse || {}) };
      m.handedAt ||= now; m.scheduledAt ||= now; if (s === 'posted') m.liveAt = now;
      if (links.youtube) m.youtube = links.youtube;
      await redis.set(key, { ...ep, muse: m, updatedAt: now });
    }
    return res.json({ item: item(next, await metaFor([next])) });
  }
  if (req.method === 'POST' && id && parts[2] === 'ads') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const all = await allPosts(), p = all.find((x) => x.id === id);
    if (!p) return res.status(404).json({ error: 'No such item' });
    if (p.status === 'needs_ok') return res.status(409).json({ error: 'Not approved by Jeff yet' });
    // Numbers for a creative that's already running are always taken (hiding spend helps no one). One Jeff hasn't
    // cleared needs its ad_id as proof it's already in the campaign, and is flagged to Jeff; adding new ones stays his call.
    const running = b.state === 'live' || (b.state === undefined && p.ad?.state === 'live');
    const unapproved = !p.adEligible && running && p.ad?.state !== 'live';
    if (unapproved && !(b.ad_id || p.ad?.adId)) return res.status(409).json({ error: 'Jeff hasn’t cleared this one for ads (rules.ad_eligible is false). If it is already running, send its ad_id with the numbers; otherwise don’t add it' });
    const { ad, error } = mergeAd(p.ad, b, 'muse');
    if (error) return res.status(400).json({ error });
    const next = { ...p, ad, updatedAt: Date.now() };
    await savePost(next);
    const warning = ad.state === 'live' && !p.adEligible ? 'Recorded, and flagged to Jeff: he hasn’t cleared this for ads. Don’t raise its spend; he’ll switch it on or ask you to pause it.' : undefined;
    return res.json({ item: item(next), ...(warning ? { warning } : {}) });
  }
  return res.status(405).json({ error: 'Use GET, or POST …/status or …/ads' });
}
