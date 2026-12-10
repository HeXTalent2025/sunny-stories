// Storybook reels (admin), made in steps so the place is checked before anything is drawn.
// POST { locId, step: 'auto' } — one tap: does whatever is still needed (research → pictures → video) in the background,
//   one step per invocation, each step calling the next; progress in storybook.job. Leaving the page doesn't stop it.
// POST { locId, step: 'truth' | 'approve' | 'images' | 'video', ... } → { storybook, reelVideo? }  (manual fixes)
//   truth   { fresh }                 research the real place → Place Truth Sheet
//   approve { truth?, withText? }     Jeff's corrections (optional) + approval
//   images  { redrawAll, freshStoryboard }  scenes + cover from the sheet, each checked and redrawn if wrong
//   photo   { slot: 0-3 | 'cover', data: base64 JPEG 1088×1920 } or { slot, remove: true }  Jeff's reference photo for a scene
//   video   { accept }                narration, sound, MP4 and cover (accept: use pictures that failed the check)

import ffmpegStatic from 'ffmpeg-static';
import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { byId } from './_content.js';
import { waitUntil } from '@vercel/functions';
import { reelStep, keepBlob, slugOf, nextAutoStep } from './_reel.js';
import { TRUTH_FIELDS, storyboardFromTruth } from './_truth.js';
import { getConfig } from './_voice.js';
import { kickQueue } from './_queue.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (adminFromBasic(req)) waitUntil(kickQueue(redis, process.env.APP_URL || `https://${req.headers.host}`));
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method !== 'POST') return res.status(405).end();
  if (ffmpegStatic) process.env.FFMPEG_PATH = ffmpegStatic;

  const b = req.body || {};
  const loc = byId(b.locId);
  const key = loc && `content_pack_${loc.id}`;
  const pack = key && (await redis.get(key));
  if (!pack) return res.status(404).json({ error: 'No post for that location' });
  if (!pack.excerpt?.text) return res.status(400).json({ error: 'This post has no excerpt to narrate' });

  const save = async (patch) => {
    const latest = (await redis.get(key)) || pack;
    await redis.set(key, { ...latest, ...patch });
  };
  const step = b.step || 'truth';

  if (step === 'auto') {
    const st = pack.storybook || {};
    const job = st.job || {};
    const busy = job.running && Date.now() - job.at < 6 * 60e3;
    if (busy && !b.chain) return res.json({ storybook: st, busy: true });
    const prev = b.chain ? job : { imagesRuns: 0, startedAt: Date.now(), redrawAll: Boolean(b.redrawAll) };
    if (!b.chain && typeof b.withText === 'boolean') st.withText = b.withText;
    const next = nextAutoStep(pack, prev);
    st.job = next ? { ...prev, running: true, step: next, at: Date.now(), error: null } : { ...prev, running: false, step: null, done: Date.now(), error: null };
    await save({ storybook: st });
    res.json({ storybook: st, step: next });
    if (next) waitUntil(runAuto(loc, key, next, save, req));
    return;
  }

  if (step === 'approve') {
    const st = pack.storybook || {};
    if (!st.truth) return res.status(400).json({ error: 'No truth sheet yet' });
    if (b.truth) {
      let changed = false;
      for (const [k] of TRUTH_FIELDS) {
        if (typeof b.truth[k] === 'string' && b.truth[k].trim() !== (st.truth[k] || '')) { st.truth[k] = b.truth[k].trim().slice(0, 1200); changed = true; }
      }
      if (changed) { st.truth.edited = Date.now(); st.scenes = null; st.pics = null; st.coverPic = null; st.refs = []; st.coverRef = null; } // corrected sheet → pictures start again
    }
    if (typeof b.withText === 'boolean') st.withText = b.withText;
    st.truthApproved = b.approved !== false;
    st.truthApprovedAt = st.truthApproved ? Date.now() : null;
    // Plan the scenes now, so the photos to look for can be shown before anything is drawn.
    if (st.truthApproved && !st.scenes) {
      try { Object.assign(st, await storyboardFromTruth(loc, pack, st.truth)); st.pics = []; st.coverPic = null; st.refs = []; st.coverRef = null; }
      catch (e) { console.error('storyboard', e.message); }
    }
    await save({ storybook: st });
    return res.json({ storybook: st });
  }

  if (step === 'photo') {
    const st = pack.storybook || {};
    if (!st.scenes) return res.status(400).json({ error: 'Approve the truth sheet first' });
    const cover = b.slot === 'cover', i = Number(b.slot);
    if (!cover && !(i >= 0 && i < st.scenes.length)) return res.status(400).json({ error: 'Which scene?' });
    let url = null;
    if (!b.remove) {
      const bytes = Buffer.from(String(b.data || '').replace(/^data:image\/\w+;base64,/, ''), 'base64');
      if (bytes.length < 5000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return res.status(400).json({ error: 'That isn\'t a JPEG photo' });
      if (bytes.length > 3e6) return res.status(400).json({ error: 'Photo too large' });
      url = await keepBlob(`reels/${loc.id}-${slugOf(loc.name)}/ref-${cover ? 'cover' : i + 1}-${Date.now()}.jpg`, bytes, 'image/jpeg');
    }
    if (cover) { st.coverRef = url; st.coverPic = null; } else { st.refs = st.refs || []; st.refs[i] = url; if (st.pics) st.pics[i] = null; }
    await save({ storybook: st });
    return res.json({ storybook: st });
  }

  try {
    const out = await reelStep(step, loc, pack, save, await getConfig(redis), b);
    await save(out);
    return res.json(out);
  } catch (e) {
    console.error('reel', step, loc.name, e.message);
    return res.status(500).json({ error: e.message });
  }
}

// One background step of "Make reel", then hand on to the next (a fresh invocation, so each gets the full 5 minutes).
async function runAuto(loc, key, step, save, req) {
  const pack = await redis.get(key);
  const job = pack.storybook?.job || {};
  const base = process.env.APP_URL || `https://${req.headers.host}`;
  const chain = () => fetch(`${base}/api/reel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ locId: loc.id, step: 'auto', chain: true }) });
  // One video render at a time: renders running together share one CPU and run out of time. Others wait their turn.
  const LOCK = 'reel_video_lock';
  const QUEUE = 'reel_video_queue';
  // When a render finishes (or fails), it starts the next reel waiting in the queue.
  const next = async () => {
    await redis.del(LOCK);
    const id = await redis.lpop(QUEUE);
    if (id) await fetch(`${base}/api/reel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ locId: Number(id), step: 'auto', chain: true }) });
  };
  if (step === 'video' && !(await redis.set(LOCK, loc.id, { nx: true, ex: 290 }))) {
    await redis.lrem(QUEUE, 0, String(loc.id));
    await redis.rpush(QUEUE, String(loc.id));
    const latest = (await redis.get(key)) || pack;
    await save({ storybook: { ...(latest.storybook || {}), job: { ...job, at: Date.now(), waiting: true } } });
    return;
  }
  try {
    if (step === 'images' && pack.storybook && !pack.storybook.truthApproved) { pack.storybook.truthApproved = true; pack.storybook.autoApproved = Date.now(); }
    const out = await reelStep(step, loc, pack, save, await getConfig(redis), step === 'video' ? { accept: true } : { redrawAll: step === 'images' && job.redrawAll && !(job.imagesRuns >= 1) });
    if (step === 'truth') { out.storybook.truthApproved = true; out.storybook.autoApproved = Date.now(); }
    out.storybook.job = { ...job, imagesRuns: (job.imagesRuns || 0) + (step === 'images' ? 1 : 0), at: Date.now() };
    await save(out);
    if (step === 'video') await next();
    await chain();
  } catch (e) {
    if (step === 'video') await next();
    console.error('reel auto', step, loc.name, e.message);
    const latest = (await redis.get(key)) || pack;
    await save({ storybook: { ...(latest.storybook || {}), job: { ...job, running: false, error: `${step}: ${e.message}`, at: Date.now() } } });
  }
}
