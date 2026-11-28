// Makes a location's storybook reel (admin). POST { locId } → { reelVideo, storybook }.
// Slow (illustrations, narration, sound and video: one to three minutes), so the /content page calls it one reel at a time.

import ffmpegStatic from 'ffmpeg-static';
import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { byId } from './_content.js';
import { makeReel } from './_reel.js';
import { getConfig } from './_voice.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (req.method !== 'POST') return res.status(405).end();
  if (ffmpegStatic) process.env.FFMPEG_PATH = ffmpegStatic;

  const loc = byId(req.body?.locId);
  const key = loc && `content_pack_${loc.id}`;
  const pack = key && (await redis.get(key));
  if (!pack) return res.status(404).json({ error: 'No post for that location' });
  if (!pack.excerpt?.text) return res.status(400).json({ error: 'This post has no excerpt to narrate' });

  // A fresh storyboard (new scenes) when asked; otherwise reuse whatever was already made.
  if (req.body.fresh) pack.storybook = null;

  const save = async (patch) => {
    const latest = (await redis.get(key)) || pack;
    await redis.set(key, { ...latest, ...patch });
  };
  try {
    const out = await makeReel(loc, pack, save, await getConfig(redis));
    await save(out);
    return res.json(out);
  } catch (e) {
    console.error('reel', loc.name, e.message);
    return res.status(500).json({ error: e.message });
  }
}
