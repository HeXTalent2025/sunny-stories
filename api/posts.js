// /api/posts: the Gran's Van post run (admin > Content). One record per post in Redis hash 'posts'.
// GET → { posts, today }. POST actions (x-admin-key):
//   status {id, status}            needs_ok → approved → with_muse → scheduled → posted (any order; Jeff taps)
//   edit   {id, caption?, alt?, date?, time?, notes?, title?, youtubeTitle?, tags?, adEligible?, pin?}
//                                  pin 1–3 = pinned on the Instagram profile in that slot (null unpins; a slot holds one post)
// Muse reads and reports back through /api/muse (api/muse.js), never this endpoint.
//   add    {post}                  a new post (Claude adds next week's run here)
//   ad     {id, state?, spend?, follows?, profileVisits?, impressions?, reach?, from?, to?}  ad results typed in by hand (Muse normally reports them)
//   remove {id}
//   assets {id?}                   work out file details (bytes, sha256, pixels, length) for the feed; all approved posts without id
// Approving a post tied to an episode (post.episode) also approves that episode's final cut, so there is one yes, not two.
import { adminFromBasic } from './_guard.js';
import { redis, HASH, STATUSES, qldToday, allPosts as all, mergeAd, stampChange } from './_posts-store.js';
import { assetMeta } from './_assets.js';
export { STATUSES };

const clean = (s, n = 4000) => String(s ?? '').slice(0, n);
const isDate = (d) => d === null || /^\d{4}-\d{2}-\d{2}$/.test(d);
const isTime = (t) => t === null || /^\d{2}:\d{2}$/.test(t);
const tags = (t) => (Array.isArray(t) ? t : String(t || '').split(',')).map((x) => clean(x, 60).trim()).filter(Boolean).slice(0, 30);

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method === 'GET') return res.json({ posts: await all(), today: qldToday(), statuses: STATUSES });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const posts = await all();
  const p = posts.find((x) => x.id === b.id);

  if (b.action === 'add') {
    const n = b.post || {};
    const id = clean(n.id || `${n.date || 'post'}-${Math.random().toString(36).slice(2, 7)}`, 80).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    if (posts.some((x) => x.id === id)) return res.status(409).json({ error: 'That id is taken' });
    if (!isDate(n.date ?? null) || !isTime(n.time ?? null)) return res.status(400).json({ error: 'Date YYYY-MM-DD, time HH:MM' });
    const post = { id, date: n.date ?? null, time: n.time ?? null, where: Array.isArray(n.where) ? n.where : ['instagram', 'facebook'], kind: clean(n.kind || 'tile', 20), title: clean(n.title, 120), files: (n.files || []).filter((f) => /^https:\/\//.test(f.url)).map((f) => ({ label: clean(f.label, 40), url: f.url })), cover: /^https:\/\//.test(n.cover || '') ? n.cover : null, caption: clean(n.caption), alt: clean(n.alt), notes: clean(n.notes, 1000), episode: n.episode ? Number(n.episode) : null, type: n.type ? clean(n.type, 20) : null, youtubeTitle: n.youtubeTitle ? clean(n.youtubeTitle, 100) : null, tags: tags(n.tags), adEligible: n.adEligible === true, status: STATUSES.includes(n.status) ? n.status : 'needs_ok', createdAt: Date.now(), updatedAt: Date.now(), contentAt: Date.now() };
    await redis.hset(HASH, { [id]: post });
    return res.json({ post });
  }
  if (b.action === 'assets') { // work out file details (size, checksum, size in pixels, length) ahead of Muse's first read
    const list = b.id ? posts.filter((x) => x.id === b.id) : posts.filter((x) => x.status !== 'needs_ok');
    const urls = list.flatMap((x) => [...(x.files || []).map((f) => f.url), x.cover]);
    const meta = await assetMeta(urls, 50000);
    return res.json({ total: new Set(urls.filter(Boolean)).size, done: Object.values(meta).filter((m) => m.ok).length, failed: Object.values(meta).filter((m) => !m.ok).map((m) => ({ url: m.url, error: m.error })) });
  }
  if (!p) return res.status(404).json({ error: 'No such post' });

  if (b.action === 'status') {
    if (!STATUSES.includes(b.status)) return res.status(400).json({ error: 'Unknown status' });
    const next = { ...p, status: b.status, updatedAt: Date.now(), [`${b.status}At`]: Date.now() };
    if (b.status !== 'needs_ok') next.changedSinceOk = false;
    await redis.hset(HASH, { [p.id]: next });
    if (p.episode && b.status === 'approved') { // the episode's final cut, approved in the same tap
      const key = `episode_${p.episode}`, ep = (await redis.get(key)) || { n: p.episode };
      await redis.set(key, { ...ep, approvals: { ...(ep.approvals || {}), cut: { ok: true, note: '', at: Date.now() } }, updatedAt: Date.now() });
    }
    return res.json({ post: next });
  }
  if (b.action === 'edit') {
    const next = { ...p };
    for (const k of ['caption', 'alt', 'notes', 'title']) if (b[k] !== undefined) next[k] = clean(b[k], k === 'title' ? 120 : 4000);
    if (b.youtubeTitle !== undefined) next.youtubeTitle = clean(b.youtubeTitle, 100) || null;
    if (b.tags !== undefined) next.tags = tags(b.tags);
    if (b.adEligible !== undefined) next.adEligible = b.adEligible === true;
    if (b.type !== undefined) next.type = b.type ? clean(b.type, 20) : null;
    if (b.date !== undefined) { if (!isDate(b.date || null)) return res.status(400).json({ error: 'Date YYYY-MM-DD' }); next.date = b.date || null; }
    if (b.time !== undefined) { if (!isTime(b.time || null)) return res.status(400).json({ error: 'Time HH:MM' }); next.time = b.time || null; }
    let unpin = [];
    if (b.pin !== undefined) {
      const n = b.pin === null || b.pin === '' ? null : Number(b.pin);
      if (n !== null && ![1, 2, 3].includes(n)) return res.status(400).json({ error: 'Pin 1, 2 or 3' });
      next.pin = n;
      if (n) unpin = posts.filter((x) => x.id !== p.id && x.pin === n).map((x) => ({ ...x, pin: null, updatedAt: Date.now() }));
    }
    next.updatedAt = Date.now();
    for (const x of unpin) await redis.hset(HASH, { [x.id]: x });
    // words changed after a yes need a fresh yes (Muse posts captions word for word)
    if ((b.caption !== undefined && b.caption !== p.caption) && p.status !== 'needs_ok' && p.status !== 'posted') { next.status = 'needs_ok'; next.changedSinceOk = true; }
    const stamped = stampChange(p, next, 'jeff'); // the feed tells Muse what changed
    await redis.hset(HASH, { [p.id]: stamped });
    return res.json({ post: stamped });
  }
  if (b.action === 'ad') {
    const { ad, error } = mergeAd(p.ad, b, 'jeff');
    if (error) return res.status(400).json({ error });
    const next = { ...p, ad, updatedAt: Date.now() };
    await redis.hset(HASH, { [p.id]: next });
    return res.json({ post: next });
  }
  if (b.action === 'remove') { await redis.hdel(HASH, p.id); return res.json({ ok: true }); }
  return res.status(400).json({ error: 'Unknown action' });
}
