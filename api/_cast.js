// Cast narration: several voices reading a scene in turn, mixed so it sounds like one produced recording.
// Raw ElevenLabs clips come back at different loudness (each voice was recorded differently), so every line is:
//   1. measured (EBU R128 integrated loudness) and given a fixed gain to the same target, no pumping;
//   2. trimmed of leading and trailing silence;
//   3. followed by a natural pause (shorter between lines of dialogue, longer at a scene break);
// then the whole track is measured again, set to -16 LUFS (spoken-word streaming level) and limited at -1.5 dBTP.
// Returns the MP3 plus a per-line loudness report, so levels can be checked without listening.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const LINE_LUFS = -18, MASTER_LUFS = -16, PEAK = -1.5;
const ffmpeg = () => process.env.FFMPEG_PATH || 'ffmpeg';

function run(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(err) : reject(new Error(`ffmpeg ${code}: ${err.slice(-800)}`))));
  });
}

/** Integrated loudness (LUFS) and true peak of a file. */
async function measure(file) {
  const log = await run(['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const sum = log.slice(log.lastIndexOf('Summary:'));
  const I = parseFloat(/I:\s*(-?[\d.]+) LUFS/.exec(sum)?.[1]);
  const TP = parseFloat(/Peak:\s*(-?[\d.]+) dBFS/.exec(sum)?.[1]);
  return { I: Number.isFinite(I) ? I : -70, TP: Number.isFinite(TP) ? TP : -70 };
}

// Per-voice delivery (ElevenLabs voice settings): a calm narrator, a slower Gran, a brighter, quicker child.
const DELIVERY = {
  narrator: { stability: 0.55, similarity_boost: 0.85, style: 0.15, speed: 0.97 },
  elder: { stability: 0.6, similarity_boost: 0.85, style: 0.2, speed: 0.92 },
  child: { stability: 0.35, similarity_boost: 0.8, style: 0.45, speed: 1.05 },
  // Ruby: steadier and closer to the voice's own (Australian) recording; at 0.45 / style 0.35 her Rs drifted American.
  teen: { stability: 0.62, similarity_boost: 0.92, style: 0.18, speed: 1.0 },
  // Mum and Dad (Dec 2026): warm, natural, a touch brighter than Gran
  parent: { stability: 0.55, similarity_boost: 0.9, style: 0.25, speed: 1.0 },
};

export async function speak(text, voiceId, model, role) {
  const s = DELIVERY[role] || DELIVERY.narrator;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_192`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: model, voice_settings: { ...s, use_speaker_boost: true } }),
  });
  if (r.status === 400 || r.status === 422) { // a model that rejects some settings: fall back to the plain ones
    const r2 = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model }) });
    if (!r2.ok) throw new Error(`ElevenLabs ${r2.status}: ${(await r2.text()).slice(0, 200)}`);
    return Buffer.from(await r2.arrayBuffer());
  }
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}

/**
 * lines: [{ text, voiceId, role: 'narrator'|'elder'|'child'|'teen', who, pause? }]  pause = seconds after the line
 * returns { mp3: Buffer, seconds, report: [{ who, before, after }], master: { I, TP } }
 */
export async function castMix(lines, model, opts = {}) {
  // ElevenLabs caps concurrent requests by plan: four at a time, with a retry when it says slow down
  const raw = new Array(lines.length);
  let next = 0;
  const worker = async () => {
    while (next < lines.length) {
      const i = next++;
      for (let t = 0; ; t++) {
        try { raw[i] = await speak(lines[i].text, lines[i].voiceId, model, lines[i].role); break; }
        catch (e) { if (!/ 429/.test(e.message) || t >= 4) throw e; await new Promise((r) => setTimeout(r, 1500 * (t + 1))); }
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return mixClips(raw, lines, opts);
}

/** The mixing half of castMix, on clips already made (MP3 buffers), one per line. */
// opts.room: make every voice sound like one recording session. The first version added faint early reflections
// (aecho at 14/27 ms) to every line: that is exactly the sound of a small tiled room, and on Sam's voice, already
// recorded with some room in it and lifted ~20 dB to match, it sounded like a toilet. Now nothing is added: each line
// gets the same tone shape (rumble and fizz cut, a little boxiness out), a gentle expander that pulls down room tails
// between words, and the same light compression, so dry and roomy voices meet in the middle, dry.
const ROOM = 'highpass=f=85,lowpass=f=12500,equalizer=f=350:t=q:w=1.0:g=-2.5,equalizer=f=3200:t=q:w=1.4:g=-1,' +
  'agate=threshold=0.012:ratio=1.8:range=0.25:attack=4:release=90,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=140:makeup=1';
export async function mixClips(raw, lines, opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'cast-'));
  try {
    const files = await Promise.all(raw.map(async (b, i) => { const f = join(dir, `r${i}.mp3`); await writeFile(f, b); return f; }));
    // trim silence first, then measure the trimmed line so the gain is right for the speech itself
    const trimmed = await Promise.all(files.map(async (f, i) => {
      const out = join(dir, `t${i}.wav`);
      await run(['-y', '-i', f, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08,areverse,aresample=44100,aformat=channel_layouts=mono' + (opts.room ? ',' + ROOM : ''), out]);
      return out;
    }));
    const before = await Promise.all(trimmed.map(measure));
    const levelled = await Promise.all(trimmed.map(async (f, i) => {
      const out = join(dir, `l${i}.wav`);
      const gain = Math.max(-30, Math.min(30, LINE_LUFS - before[i].I));
      const pause = lines[i].pause ?? (lines[i + 1] && lines[i + 1].role !== lines[i].role ? 0.42 : 0.3);
      await run(['-y', '-i', f, '-af', `volume=${gain.toFixed(2)}dB,apad=pad_dur=${pause}`, out]);
      return out;
    }));
    const after = await Promise.all(levelled.map(measure));
    // where each line sits in the final mix (speech only, pauses excluded), for lip sync
    const lens = await Promise.all(trimmed.map(async (f) => Number((/Duration: (\d+):(\d+):([\d.]+)/.exec(await run(['-i', f, '-f', 'null', '-']).catch((e) => e.message)) || []).slice(1).reduce((t, v, i) => t + Number(v) * [3600, 60, 1][i], 0))));
    let at = 0.25; const timings = lines.map((l, i) => { const pause = l.pause ?? (lines[i + 1] && lines[i + 1].role !== l.role ? 0.42 : 0.3); const t = { who: l.who || l.role, start: +at.toFixed(3), end: +(at + lens[i]).toFixed(3) }; at += lens[i] + pause; return t; });
    // join, then master the whole: gain to target, gentle limiter for true peak
    const joined = join(dir, 'joined.wav');
    const inputs = levelled.flatMap((f) => ['-i', f]);
    await run(['-y', ...inputs, '-filter_complex', `${levelled.map((_, i) => `[${i}:a]`).join('')}concat=n=${levelled.length}:v=0:a=1[a]`, '-map', '[a]', joined]);
    const whole = await measure(joined);
    const final = join(dir, 'final.mp3');
    const g = (MASTER_LUFS - whole.I).toFixed(2);
    await run(['-y', '-i', joined, '-af', `adelay=250,volume=${g}dB,alimiter=limit=${Math.pow(10, PEAK / 20).toFixed(3)}:level=false,apad=pad_dur=0.6`, '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '192k', final]);
    const master = await measure(final);
    const mp3 = await readFile(final);
    const seconds = Number((/Duration: (\d+):(\d+):([\d.]+)/.exec(await run(['-i', final, '-f', 'null', '-']).catch((e) => e.message)) || []).slice(1).reduce((t, v, i) => t + Number(v) * [3600, 60, 1][i], 0).toFixed(1));
    return { mp3, seconds, master, timings, report: lines.map((l, i) => ({ who: l.who || l.role, before: before[i].I, after: after[i].I })) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

