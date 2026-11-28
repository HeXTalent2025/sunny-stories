// Narration voice: which ElevenLabs voice, model and quality the site uses, and the call that makes the audio.
// The choice lives in Redis (narration_config) so it can be changed from /voice-lab without a deploy.
// Until something is chosen there, the original setup is used: ELEVENLABS_VOICE_ID on Multilingual v2 at 128kbps.

const API = 'https://api.elevenlabs.io';

export const ORIGINAL = {
  voiceId: null, // falls back to ELEVENLABS_VOICE_ID
  voiceName: 'Original voice',
  model: 'eleven_multilingual_v2',
  format: 'mp3_44100_128',
  rev: null, // null keeps the existing narration cache (narration_v3_*) valid
};

// Settings per model family. Multilingual v2 keeps the tuning that held volume steady across a whole story;
// the expressive models (v3 and later) only accept stability of 0, 0.5 or 1 — 0.5 is their "natural" setting.
export function voiceSettings(model) {
  if (model === 'eleven_multilingual_v2' || model.startsWith('eleven_turbo') || model.startsWith('eleven_flash')) {
    return { stability: 0.8, similarity_boost: 0.82, style: 0.12, use_speaker_boost: true };
  }
  return { stability: 0.5, similarity_boost: 0.8, use_speaker_boost: true };
}

export async function getConfig(redis) {
  const saved = await redis.get('narration_config').catch(() => null);
  const cfg = { ...ORIGINAL, ...(saved || {}) };
  cfg.voiceId = cfg.voiceId || process.env.ELEVENLABS_VOICE_ID;
  return cfg;
}

/** Cache key prefix: a new voice/model choice gets fresh audio instead of replaying the old voice. */
export const cachePrefix = (cfg) => (cfg.rev ? `narration_r${cfg.rev}_` : 'narration_v3_');

export const elevenHeaders = () => ({ 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' });

export async function eleven(path, opts = {}) {
  const r = await fetch(`${API}${path}`, { ...opts, headers: { ...elevenHeaders(), ...(opts.headers || {}) } });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) {
    const msg = typeof data === 'object' ? (data.detail?.message || data.detail?.status || JSON.stringify(data.detail || data)) : String(data);
    const err = new Error(`ElevenLabs ${r.status}: ${String(msg).slice(0, 300)}`); err.status = r.status; throw err;
  }
  return data;
}

// Character timings → word timings, for the word-by-word highlighting while a story plays.
export function charsToWordAlignment(alignment) {
  const chars = alignment.characters || [];
  const starts = alignment.character_start_times_seconds || [];
  const ends = alignment.character_end_times_seconds || [];
  const words = [];
  let wordChars = '', wordStart = null, wordEnd = 0;
  for (let i = 0; i < chars.length; i++) {
    if (/\s/.test(chars[i])) {
      if (wordChars) { words.push({ word: wordChars, start: wordStart, end: wordEnd }); wordChars = ''; wordStart = null; }
    } else {
      if (wordStart === null) wordStart = starts[i];
      wordChars += chars[i];
      wordEnd = ends[i];
    }
  }
  if (wordChars) words.push({ word: wordChars, start: wordStart, end: wordEnd });
  return words;
}

/** Narrates text with a config. Returns { audioBase64, wordAlignment, durationSeconds, format }. */
export async function synthesize(text, cfg) {
  const body = JSON.stringify({ text, model_id: cfg.model, voice_settings: voiceSettings(cfg.model) });
  let format = cfg.format;
  let data;
  try {
    data = await eleven(`/v1/text-to-speech/${cfg.voiceId}/with-timestamps?output_format=${format}`, { method: 'POST', body });
  } catch (e) {
    // 192kbps needs a Creator plan or above: fall back rather than leave a story silent.
    if (format !== 'mp3_44100_128' && (e.status === 400 || e.status === 401 || e.status === 403)) {
      format = 'mp3_44100_128';
      data = await eleven(`/v1/text-to-speech/${cfg.voiceId}/with-timestamps?output_format=${format}`, { method: 'POST', body });
    } else throw e;
  }
  const audioBase64 = data.audio_base64;
  const wordAlignment = data.alignment ? charsToWordAlignment(data.alignment) : [];
  const last = wordAlignment[wordAlignment.length - 1];
  const kbps = Number(format.split('_')[2]) || 128;
  const durationSeconds = last ? Math.ceil(last.end) + 0.3 : Math.round(Buffer.from(audioBase64, 'base64').length / (kbps * 125));
  return { audioBase64, wordAlignment, durationSeconds, format };
}

/** Splits a story at paragraph (then sentence) breaks into pieces of about `max` characters. */
export function splitForNarration(text, max = 1400) {
  const parts = [];
  let cur = '';
  const push = () => { if (cur.trim()) parts.push(cur.trim()); cur = ''; };
  for (const para of String(text).split(/\n\s*\n/)) {
    const pieces = para.length > max ? para.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || [para] : [para];
    for (const p of pieces) {
      if (cur && cur.length + p.length + 2 > max) push();
      cur += (cur ? (pieces.length > 1 && !cur.endsWith('\n\n') ? ' ' : '\n\n') : '') + p.trim();
    }
    cur += '\n\n';
  }
  push();
  return parts;
}

/**
 * Narrates a whole story fast: the pieces are voiced at the same time (not one long call that can outlast the
 * function), with the neighbouring text passed along so the voice flows across the joins, then joined into one MP3.
 * Returns { audio: Buffer, wordAlignment, durationSeconds }.
 */
export async function synthesizeLong(text, cfg) {
  const parts = splitForNarration(text);
  const stitch = !/v3/.test(cfg.model); // request stitching isn't available on v3 models
  const one = async (part, i) => {
    const extra = stitch ? { previous_text: parts[i - 1]?.slice(-400) || undefined, next_text: parts[i + 1]?.slice(0, 400) || undefined } : {};
    const body = JSON.stringify({ text: part, model_id: cfg.model, voice_settings: voiceSettings(cfg.model), ...extra });
    let format = cfg.format, data;
    try { data = await eleven(`/v1/text-to-speech/${cfg.voiceId}/with-timestamps?output_format=${format}`, { method: 'POST', body }); }
    catch (e) {
      if (format === 'mp3_44100_128' || ![400, 401, 403].includes(e.status)) throw e;
      format = 'mp3_44100_128';
      data = await eleven(`/v1/text-to-speech/${cfg.voiceId}/with-timestamps?output_format=${format}`, { method: 'POST', body });
    }
    const audio = Buffer.from(data.audio_base64, 'base64');
    const kbps = Number(format.split('_')[2]) || 128;
    return { audio, words: data.alignment ? charsToWordAlignment(data.alignment) : [], seconds: audio.length / (kbps * 125) };
  };
  // At most 4 at once (well inside the Pro plan's concurrency).
  const out = new Array(parts.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, parts.length) }, async () => {
    while (next < parts.length) { const i = next++; out[i] = await one(parts[i], i); }
  }));
  let offset = 0;
  const wordAlignment = [];
  for (const o of out) {
    for (const w of o.words) wordAlignment.push({ word: w.word, start: w.start + offset, end: w.end + offset });
    offset += o.seconds;
  }
  return { audio: Buffer.concat(out.map((o) => o.audio)), wordAlignment, durationSeconds: Math.ceil(offset) };
}
