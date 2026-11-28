// Storybook reels (admin), made in steps so the place is checked before anything is drawn.
// POST { locId, step: 'truth' | 'approve' | 'images' | 'video', ... } → { storybook, reelVideo? }
//   truth   { fresh }                 research the real place → Place Truth Sheet
//   approve { truth?, withText? }     Jeff's corrections (optional) + approval
//   images  { redrawAll, freshStoryboard }  scenes + cover from the sheet, each checked and redrawn if wrong
//   video   { accept }                narration, sound, MP4 and cover (accept: use pictures that failed the check)

import ffmpegStatic from 'ffmpeg-static';
import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { byId } from './_content.js';
import { reelStep } from './_reel.js';
import { TRUTH_FIELDS } from './_truth.js';
import { getConfig } from './_voice.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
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

  if (step === 'approve') {
    const st = pack.storybook || {};
    if (!st.truth) return res.status(400).json({ error: 'No truth sheet yet' });
    if (b.truth) {
      let changed = false;
      for (const [k] of TRUTH_FIELDS) {
        if (typeof b.truth[k] === 'string' && b.truth[k].trim() !== (st.truth[k] || '')) { st.truth[k] = b.truth[k].trim().slice(0, 1200); changed = true; }
      }
      if (changed) { st.truth.edited = Date.now(); st.scenes = null; st.pics = null; st.coverPic = null; } // corrected sheet → pictures start again
    }
    if (typeof b.withText === 'boolean') st.withText = b.withText;
    st.truthApproved = b.approved !== false;
    st.truthApprovedAt = st.truthApproved ? Date.now() : null;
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
