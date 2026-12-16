// Voice lab (admin): audition ElevenLabs voices and models on a Sunny Stories excerpt, then switch the site to one.
//   GET  ?action=status   plan + credits on the API key, the voice in use, models that can narrate
//   GET  ?action=voices   Australian voices from the ElevenLabs library (storytellers first) + the current voice
//   POST {action:'render', voiceId, ownerId?, model}  narrates the test excerpt (cached a week, so replays are free)
//   POST {action:'use', voiceId, ownerId?, voiceName, model}  makes it the site's narration voice
//   POST {action:'reset'}  back to the original voice and settings

import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { getConfig, synthesize, eleven, ORIGINAL } from './_voice.js';
import { trackEleven } from './_costs.js';
import { put } from '@vercel/blob';
import ffmpegStatic from 'ffmpeg-static';
import { castMix } from './_cast.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };
if (ffmpegStatic) process.env.FFMPEG_PATH = ffmpegStatic;

// Opening of "Lily and the Smiling Animal" (sample story on /stories): dialogue, wonder and a quiet ending beat.
export const TEST_EXCERPT = `Lily had never been on a boat before.

The water was very blue and very sparkly and the boat went up and down and up and down in a way that Lily decided was excellent. She held Mum's hand and looked at the island getting bigger and bigger in front of them.

"What lives there?" she asked.

"Something very special," said Mum. "You'll see."

When the boat stopped and they walked up the path, Lily heard a rustling sound behind a bush. She stopped. She crouched down.

A small round furry face looked back at her. It had big dark eyes and a little black nose. And it was — she was absolutely sure — smiling.

"Hello," whispered Lily.`;

// A shared library voice has to be in the account's own library before the API will speak with it.
async function ensureInLibrary(voiceId, ownerId, name) {
  if (!ownerId) return voiceId;
  try {
    const r = await eleven(`/v1/voices/add/${ownerId}/${voiceId}`, { method: 'POST', body: JSON.stringify({ new_name: `${name || 'Voice'} (Sunny Stories)`.slice(0, 60) }) });
    return r.voice_id || voiceId;
  } catch (e) {
    if (/already|exists|409/i.test(e.message)) return voiceId;
    throw e;
  }
}

const rank = (v) => {
  const u = `${v.use_case || ''} ${v.descriptive || ''} ${v.description || ''}`.toLowerCase();
  return (/(narrat|story|audiobook|children|kids|bedtime)/.test(u) ? 2 : 0) + (/(warm|calm|soft|gentle|friendly)/.test(u) ? 1 : 0);
};

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  if (!process.env.ELEVENLABS_API_KEY) return res.status(500).json({ error: 'ELEVENLABS_API_KEY is not set' });
  const action = req.query.action || req.body?.action;

  try {
    if (action === 'status') {
      const [sub, models, cfg] = await Promise.all([
        eleven('/v1/user/subscription').catch((e) => ({ error: e.message })),
        eleven('/v1/models').catch(() => []),
        getConfig(redis),
      ]);
      return res.json({
        plan: sub.tier || null,
        credits: sub.error ? null : { used: sub.character_count, limit: sub.character_limit, resetsAt: sub.next_character_count_reset_unix },
        keyError: sub.error || null,
        current: cfg,
        models: (Array.isArray(models) ? models : []).filter((m) => m.can_do_text_to_speech && !/sts|flash_v2$|turbo_v2$/.test(m.model_id))
          .map((m) => ({ id: m.model_id, name: m.name })),
      });
    }

    if (action === 'voices') {
      const [shared, cfg] = await Promise.all([
        eleven('/v1/shared-voices?accent=australian&language=en&page_size=100&sort=cloned_by_count'),
        getConfig(redis),
      ]);
      const voices = (shared.voices || []).map((v) => ({
        voiceId: v.voice_id, ownerId: v.public_owner_id, name: v.name, gender: v.gender, age: v.age,
        description: [v.descriptive, v.use_case].filter(Boolean).join(' · ').replace(/_/g, ' '),
        about: (v.description || '').slice(0, 180), preview: v.preview_url, popularity: v.cloned_by_count || 0,
      })).sort((a, b) => rank(b) - rank(a) || b.popularity - a.popularity).slice(0, 30);
      let current = null;
      try {
        const v = await eleven(`/v1/voices/${cfg.voiceId}`);
        current = { voiceId: v.voice_id, name: v.name, description: [v.labels?.accent, v.labels?.description, v.labels?.use_case].filter(Boolean).join(' · '), preview: v.preview_url };
      } catch { current = { voiceId: cfg.voiceId, name: cfg.voiceName }; }
      return res.json({ current, voices });
    }

    if (req.method === 'POST' && action === 'render') {
      const { voiceId, ownerId, model, name } = req.body;
      if (!voiceId || !model) return res.status(400).json({ error: 'voiceId and model needed' });
      const key = `voicelab_${voiceId}_${model}`;
      const hit = await redis.get(key);
      if (hit) return res.json({ ...hit, cached: true });
      const id = await ensureInLibrary(voiceId, ownerId, name);
      const out = await synthesize(TEST_EXCERPT, { voiceId: id, model, format: 'mp3_44100_192' });
      await trackEleven('admin', TEST_EXCERPT.length);
      const result = { audioBase64: out.audioBase64, format: out.format, seconds: out.durationSeconds };
      await redis.set(key, result, { ex: 7 * 86400 });
      return res.json(result);
    }

    // Library search for casting: ?action=search&gender=&age=&accent=&q=  (age: young | middle_aged | old)
    if (action === 'search') {
      const qs = new URLSearchParams({ page_size: '40', language: 'en', sort: 'cloned_by_count' });
      for (const k of ['gender', 'age', 'accent']) if (req.query[k]) qs.set(k, req.query[k]);
      if (req.query.q) qs.set('search', String(req.query.q).slice(0, 60));
      const shared = await eleven(`/v1/shared-voices?${qs}`);
      return res.json({ voices: (shared.voices || []).map((v) => ({ voiceId: v.voice_id, ownerId: v.public_owner_id, name: v.name, gender: v.gender, age: v.age, accent: v.accent,
        description: [v.descriptive, v.use_case].filter(Boolean).join(' · ').replace(/_/g, ' '), about: (v.description || '').slice(0, 160), preview: v.preview_url, popularity: v.cloned_by_count || 0 })) });
    }

    // A produced cast scene: every line levelled to the same loudness, trimmed, paced, then mastered (api/_cast.js).
    // body: { action:'cast', name, model?, lines:[{ text, voiceId, ownerId?, voiceName?, role, who, pause? }] }
    if (req.method === 'POST' && action === 'cast') {
      const { name, lines, model } = req.body;
      if (!/^[a-z0-9-]{2,60}$/.test(name || '') || !Array.isArray(lines) || !lines.length || lines.length > 60) return res.status(400).json({ error: 'name and lines needed' });
      const cfg = await getConfig(redis);
      const ids = {};
      for (const l of lines) if (l.voiceId && !ids[l.voiceId]) ids[l.voiceId] = await ensureInLibrary(l.voiceId, l.ownerId, l.voiceName);
      const out = await castMix(lines.map((l) => ({ ...l, text: String(l.text).slice(0, 2500), voiceId: l.voiceId ? ids[l.voiceId] : cfg.voiceId })), model || cfg.model);
      trackEleven('admin', lines.reduce((t, l) => t + String(l.text).length, 0));
      const blob = await put(`voice-samples/${name}-${Date.now().toString(36)}.mp3`, out.mp3, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false });
      return res.json({ url: blob.url, seconds: out.seconds, master: out.master, report: out.report, model: model || cfg.model });
    }

    // A style sample: one or more voices reading lines in turn, joined into one MP3 kept in Blob.
    // body: { action:'sample', name, model?, segments:[{ text, voiceId?, ownerId?, voiceName? }] } (voiceId defaults to the site voice)
    if (req.method === 'POST' && action === 'sample') {
      const { name, segments, model } = req.body;
      if (!/^[a-z0-9-]{2,60}$/.test(name || '') || !Array.isArray(segments) || !segments.length || segments.length > 40) return res.status(400).json({ error: 'name and segments needed' });
      const cfg = await getConfig(redis);
      const ids = {};
      for (const sg of segments) if (sg.voiceId && !ids[sg.voiceId]) ids[sg.voiceId] = await ensureInLibrary(sg.voiceId, sg.ownerId, sg.voiceName);
      const parts = await Promise.all(segments.map((sg) => synthesize(String(sg.text).slice(0, 2500), { voiceId: sg.voiceId ? ids[sg.voiceId] : cfg.voiceId, model: model || cfg.model, format: 'mp3_44100_128' })));
      trackEleven('admin', segments.reduce((t, sg) => t + String(sg.text).length, 0));
      const audio = Buffer.concat(parts.map((p) => Buffer.from(p.audioBase64, 'base64')));
      const blob = await put(`voice-samples/${name}-${Date.now().toString(36)}.mp3`, audio, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false });
      return res.json({ url: blob.url, seconds: parts.reduce((t, p) => t + p.durationSeconds, 0), model: model || cfg.model, voice: cfg.voiceName || cfg.voiceId });
    }

    if (req.method === 'POST' && action === 'use') {
      const { voiceId, ownerId, voiceName, model } = req.body;
      if (!voiceId || !model) return res.status(400).json({ error: 'voiceId and model needed' });
      const id = await ensureInLibrary(voiceId, ownerId, voiceName);
      const cfg = { voiceId: id, voiceName: voiceName || 'Chosen voice', model, format: 'mp3_44100_192', rev: Date.now() };
      await redis.set('narration_config', cfg);
      return res.json({ ok: true, current: cfg });
    }

    if (req.method === 'POST' && action === 'reset') {
      await redis.del('narration_config');
      return res.json({ ok: true, current: { ...ORIGINAL, voiceId: process.env.ELEVENLABS_VOICE_ID } });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error('voice-lab', e.message);
    return res.status(e.status && e.status < 500 ? e.status : 500).json({ error: e.message });
  }
}
