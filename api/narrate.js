// Narration via ElevenLabs — single call, no chunking.
//
// Previous approach chunked at 200→500 words and concatenated MP3 buffers.
// This caused browsers to read duration only from the first chunk's header,
// breaking: scrubber accuracy, word highlighting sync, and premature ended events.
//
// Single-call approach: ElevenLabs with-timestamps handles full story text
// (300–700 words) without quality issues. Correct MP3 header = correct
// duration = correct scrubber + highlighting throughout the full story.

import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';
import { verifySession, underLimit, isAdmin } from './_guard.js';
import { put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { getConfig, cachePrefix, synthesizeLong } from './_voice.js';
import { trackEleven } from './_costs.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

// Who may narrate what. Narration costs ElevenLabs credit, so the text must be one we can vouch for:
//  - a saved story (token → stories_{token}, subToken → sub_stories_{subToken}): the text is read from Redis,
//    never taken from the browser;
//  - the three samples on /stories, matched by fingerprint;
//  - a story still in a paying customer's browser before it was saved (paid Stripe session, capped per order);
//  - server-side scripts carrying the admin key (marketing audio, the content engine).
const SAMPLE_HASHES = new Set([
  '23c9e7f228733bc36bfe58e514d032a3686cd51a09ffb4d1a8a51a850ef1457f',
  'c6bab8d6169fa9cc60ab065c262195ad246a399ecd61dad4cd476e573ec1d695',
  '80a8dc5d807241ecebca9b2ad01ecbca8e359ccc98cc845965fb76b34f5b45a8',
]);
const MAX_TEXT_CHARS = 8000;
const NARRATIONS_PER_SESSION = 40;

const storyText = (s) => (s?.pages ? s.pages.join('\n\n') : (s?.text || ''));

async function resolveText(req) {
  const { text, token, subToken, storyIdx, sessionId } = req.body || {};
  const idx = Number.isInteger(storyIdx) ? storyIdx : parseInt(storyIdx, 10);

  if (token === 'samples_v3') {
    const hash = typeof text === 'string' ? crypto.createHash('sha256').update(text).digest('hex') : '';
    return SAMPLE_HASHES.has(hash) ? { text, cacheKey: `samples_v3_${idx}` } : null;
  }
  if (token && Number.isInteger(idx)) {
    const data = await redis.get(`stories_${token}`);
    const t = storyText(data?.stories?.[idx]);
    return t ? { text: t, cacheKey: `${token}_${idx}` } : null;
  }
  if (subToken && Number.isInteger(idx)) {
    const stories = await redis.get(`sub_stories_${subToken}`);
    const t = storyText(Array.isArray(stories) ? stories[idx] : null);
    return t ? { text: t, cacheKey: `sub_${subToken}_${idx}` } : null;
  }
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT_CHARS) return null;
  if (isAdmin(req)) return { text, cacheKey: null };
  if (sessionId && (await verifySession(sessionId)) && (await underLimit(redis, `narr_calls_${sessionId}`, NARRATIONS_PER_SESSION))) {
    return { text, cacheKey: null };
  }
  return null;
}

export const config = { maxDuration: 300 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Narration files live in Blob storage but are served from our own domain (/audio/… is rewritten to it in
// vercel.json), so the player, the download button and the zip all work without cross-site restrictions.
const ownUrl = (u) => { const m = /\/narration\/(.+)$/.exec(u || ''); return m ? `/audio/${m[1]}` : u; };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.APP_URL || 'https://sunnystories.co');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-key');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const resolved = await resolveText(req);
  if (!resolved) return res.status(403).json({ error: 'Narration not available for this story' });
  const cfg = await getConfig(redis);
  const cacheKey = resolved.cacheKey ? cachePrefix(cfg) + resolved.cacheKey : null;
  const { text } = resolved;

  // Check Redis cache first
  if (cacheKey) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        if (typeof cached === 'string') {
          // Legacy format — audio only, no alignment
          return res.status(200).json({ audioBase64: cached, mimeType: 'audio/mpeg', cached: true });
        }
        if (cached.url) return res.status(200).json({ audioUrl: ownUrl(cached.url), mimeType: 'audio/mpeg', cached: true, durationSeconds: cached.durationSeconds, wordAlignment: cached.wordAlignment });
        // Older narrations were kept inline; move a long one to a file once, so phones don't download megabytes of JSON.
        if (cached.audio && cached.audio.length > 1_000_000) {
          try {
            const blob = await put(`narration/${cacheKey}.mp3`, Buffer.from(cached.audio, 'base64'), { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: true });
            await redis.set(cacheKey, { url: blob.url, wordAlignment: cached.wordAlignment, durationSeconds: cached.durationSeconds }, { ex: 31536000 });
            return res.status(200).json({ audioUrl: ownUrl(blob.url), mimeType: 'audio/mpeg', cached: true, durationSeconds: cached.durationSeconds, wordAlignment: cached.wordAlignment });
          } catch (e) { console.error('narration move (non-fatal):', e.message); }
        }
        return res.status(200).json({
          audioBase64: cached.audio, mimeType: 'audio/mpeg', cached: true,
          durationSeconds: cached.durationSeconds, wordAlignment: cached.wordAlignment,
        });
      }
    } catch (e) {
      console.error('Redis cache read error (non-fatal):', e);
    }
  }

  if (!cfg.voiceId || !process.env.ELEVENLABS_API_KEY) {
    return res.status(500).json({ error: 'Narration service not configured' });
  }

  // One narration per story at a time: if the player asks again while it's being made, wait for that one.
  const lockKey = cacheKey && `lock_${cacheKey}`;
  if (lockKey && !(await redis.set(lockKey, 1, { nx: true, ex: 240 }))) {
    for (let i = 0; i < 110; i++) {
      await sleep(2000);
      const c = await redis.get(cacheKey).catch(() => null);
      if (c?.url) return res.status(200).json({ audioUrl: ownUrl(c.url), mimeType: 'audio/mpeg', durationSeconds: c.durationSeconds, wordAlignment: c.wordAlignment });
      if (!(await redis.get(lockKey))) break; // the other attempt failed; make it here
    }
  }

  try {
    // Voiced in pieces at the same time (a whole story in one call could outlast the function), then kept as a file:
    // a long story's audio is too big to send back inside the response.
    const { audio, wordAlignment, durationSeconds } = await synthesizeLong(text, cfg);
    await trackEleven(isAdmin(req) && !resolved.cacheKey ? 'admin' : resolved.cacheKey?.startsWith('samples') ? 'samples' : 'stories', text.length);
    const name = cacheKey ? `${cacheKey}-${Date.now()}` : `uncached-${randomUUID()}`;
    const blob = await put(`narration/${name}.mp3`, audio, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: true });
    if (cacheKey) await redis.set(cacheKey, { url: blob.url, wordAlignment, durationSeconds }, { ex: 31536000 }).catch((e) => console.error('Redis cache write error (non-fatal):', e));
    return res.status(200).json({ audioUrl: ownUrl(blob.url), mimeType: 'audio/mpeg', durationSeconds, wordAlignment });
  } catch (e) {
    console.error('Narration error:', e.status || '', e.message);
    return res.status(500).json({ error: 'Could not generate narration — please try again' });
  } finally {
    if (lockKey) await redis.del(lockKey).catch(() => {});
  }
}
