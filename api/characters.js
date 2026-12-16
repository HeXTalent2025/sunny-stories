import { put } from '@vercel/blob';
// The Season 1 cast as pictures (admin). Each character is drawn as a few options in the house style (api/_style.js);
// Claude looks at each one against the brief and notes what works and what doesn't, so options can be judged
// without opening every image. Jeff picks one per character; the pick becomes the reference every episode draws from.
//   GET                                   → { cast: { ruby: { brief, options:[{url, notes, score}], chosen } , … } }
//   POST { action:'draw', who, n? }       → draws n (default 3) new options for one character
//   POST { action:'choose', who, url }    → marks the chosen picture
import { Redis } from '@upstash/redis';
import { waitUntil } from '@vercel/functions';
import { adminFromBasic } from './_guard.js';
import { styled } from './_style.js';
import { falRun, keepImage } from './_storyart.js';
import { trackClaude } from './_costs.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
export const config = { maxDuration: 300 };

// fal returns jpeg, png or webp depending on the illustrator.
const kindOf = (b) => b.slice(0, 4).toString('hex') === '89504e47' ? 'image/png' : b.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : 'image/jpeg';
const LOOK = 'Hand-painted traditional watercolour and gouache on cold-press paper, loose visible brush strokes, soft pigment blooms and paper texture, pencil underdrawing showing through, like a classic illustrated children\'s picture book. Not a 3D render, not digital vector art, not anime, not chibi, natural human proportions, gentle storybook warmth like a classic Australian picture book for older readers.';
const FRAME = 'Full-body character design, one character only, standing in a relaxed natural pose, three-quarter view, whole figure from head to shoes in frame with space around, on a plain warm off-white paper background with no scenery, no text, no letters, no logo.';
export const CAST = {
  ruby: { name: 'Ruby', brief: 'Ruby, an 8-year-old Australian girl (a school-age kid, taller and slimmer than her 6-year-old brother, not a toddler), curious and thoughtful, the one who asks why. Olive skin, dark-brown curly hair in a low ponytail, light freckles, bright brown eyes. Wears a teal short-sleeved explorer shirt with rolled sleeves, tan shorts, sturdy brown walking sandals, a small canvas satchel across her body, holding a green field notebook with a pencil tucked behind one ear.' },
  sam: { name: 'Sam', brief: 'Sam, Ruby\'s 6-year-old little brother (small, round-cheeked young boy), animal-mad and brave. Sandy-blond messy hair poking out from under an oversized wide-brimmed khaki sun hat, a big gap-toothed grin, rosy cheeks. Wears a mustard-yellow t-shirt with a small turtle on it, navy shorts, red sneakers, binoculars on a cord around his neck.' },
  gran: { name: 'Gran', brief: 'Gran, the children\'s grandmother, an elderly woman of about 70 with visible wrinkles, laughter lines and age spots, slightly stooped but lively, warm and adventurous. Short silver-grey bob, round tortoiseshell glasses, kind laughter lines, sun-kissed skin. Wears a loose sky-blue linen shirt with rolled sleeves, khaki trousers, practical walking boots, a woven straw hat, a folded paper map in one hand.' },
  sunny: { name: 'The Sunny', brief: 'The Sunny, Gran\'s old campervan: a rounded vintage 1970s campervan painted butter yellow with a white roof and white bumpers, a small round sun painted on the side door, round headlights that look friendly, a roof rack with a rolled swag and two camp chairs, gentle dust on the wheels. Seen from the front-left at a three-quarter angle so both the round headlights and the long side are visible, the whole van in frame.', vehicle: true },
};

async function review(bytes, brief) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 400, messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: kindOf(bytes), data: bytes.toString('base64') } },
      { type: 'text', text: `You are art-directing a children's picture-book series. The brief for this character:\n${brief}\nThe house style: soft watercolour and gouache picture-book illustration on textured paper.\nJudge the image strictly. Reply as JSON only: {"score": 1-10, "matches": "what matches the brief, one short sentence", "problems": "what is wrong or missing (wrong age, extra characters, text, missing items, off-style, anatomy issues, cropped), one or two short sentences, or empty"}` },
    ] }] }),
  });
  const j = await r.json();
  await trackClaude('admin', 'claude-sonnet-4-6', j.usage).catch(() => {});
  try { return JSON.parse(String(j.content?.[0]?.text || '').replace(/^```json|```$/g, '').trim()); } catch { return { score: 0, problems: 'review failed' }; }
}

// Illustrators to try: FLUX dev drifts to 3D renders and toddler proportions on plain backgrounds; Imagen 4 follows age and medium better.
const MODELS = {
  flux: (prompt) => ['fal-ai/flux/dev', { prompt, image_size: { width: 896, height: 1152 }, num_inference_steps: 32, guidance_scale: 4.5, num_images: 1, enable_safety_checker: true, seed: Math.floor(Math.random() * 1e9) }],
  imagen: (prompt) => ['fal-ai/imagen4/preview', { prompt, aspect_ratio: '3:4', num_images: 1 }],
  imagenFast: (prompt) => ['fal-ai/imagen4/preview/fast', { prompt, aspect_ratio: '3:4', num_images: 1 }],
  recraft: (prompt) => ['fal-ai/recraft/v3/text-to-image', { prompt: prompt.slice(0, 1000), image_size: { width: 896, height: 1152 }, style: 'digital_illustration/hand_drawn' }],
  fluxUltra: (prompt) => ['fal-ai/flux-pro/v1.1-ultra', { prompt, aspect_ratio: '3:4', num_images: 1, safety_tolerance: '2', raw: false }],
  fluxPro: (prompt) => ['fal-ai/flux-pro/v1.1', { prompt, image_size: { width: 896, height: 1152 }, num_images: 1, safety_tolerance: '2' }],
};
// When an illustrator isn't available on fal, fall through to the next one.
const CHAIN = { recraft: ['recraft', 'fluxPro'], imagen: ['imagen', 'imagenFast', 'fluxPro', 'flux'], flux: ['flux'], fluxPro: ['fluxPro', 'flux'], fluxUltra: ['fluxUltra', 'fluxPro'] };

async function drawOne(who, model = 'imagen') {
  const c = CAST[who];
  const AGE = 'Realistic body proportions for the stated age (an 8-year-old is about 6 heads tall, a 6-year-old about 5.5 heads, an adult about 7.5 heads); no big-head cartoon proportions.';
  const prompt = c.vehicle
    ? `${LOOK} ${c.brief} Plain warm off-white paper background, no people, no text, no logos.`
    : `${LOOK} ${FRAME} ${c.brief} ${AGE}`;
  let bytes, used, last;
  for (const m of CHAIN[model] || CHAIN.imagen) {
    const [endpoint, body] = MODELS[m](prompt.slice(0, 1900));
    try { bytes = await falRun(endpoint, body, 'admin'); used = m; break; }
    catch (e) { last = e; if (!/fal 404|fal 422/.test(e.message)) throw e; }
  }
  if (!bytes) throw last;
  model = used;
  const ext = { 'image/png': 'png', 'image/webp': 'webp' }[kindOf(bytes)] || 'jpg';
  const url = (await put(`cast/${who}/${Date.now().toString(36)}.${ext}`, bytes, { access: 'public', contentType: kindOf(bytes), addRandomSuffix: false, allowOverwrite: true })).url;
  const notes = await review(bytes, c.brief).catch(() => ({ score: 0 }));
  return { url, model, score: notes.score || 0, matches: notes.matches || '', problems: notes.problems || '', at: Date.now() };
}

export default async function handler(req, res) {
  if (!adminFromBasic(req)) return res.status(401).json({ error: 'Sign in' });
  const saved = (await redis.get('season_cast')) || {};
  if (req.method === 'GET') {
    return res.json({ cast: Object.fromEntries(Object.entries(CAST).map(([k, c]) => [k, { name: c.name, brief: c.brief, options: saved[k]?.options || [], chosen: saved[k]?.chosen || null, drawing: saved[k]?.drawing || 0 }])) });
  }
  const { action, who, n = 3, url, model } = req.body || {};
  if (!CAST[who]) return res.status(400).json({ error: 'Unknown character' });
  if (action === 'choose') {
    saved[who] = { ...(saved[who] || {}), chosen: url || null };
    await redis.set('season_cast', saved);
    return res.json({ ok: true });
  }
  if (action === 'clear') {
    saved[who] = { ...(saved[who] || {}), options: [], chosen: null };
    await redis.set('season_cast', saved);
    return res.json({ ok: true });
  }
  if (action === 'draw') {
    const count = Math.min(4, Math.max(1, Number(n) || 3));
    saved[who] = { ...(saved[who] || {}), drawing: Date.now() };
    await redis.set('season_cast', saved);
    waitUntil((async () => {
      const made = (await Promise.all(Array.from({ length: count }, () => drawOne(who, model).catch((e) => { console.error('cast draw', e.message); return null; })))).filter(Boolean);
      const now = (await redis.get('season_cast')) || {};
      now[who] = { ...(now[who] || {}), options: [...made, ...(now[who]?.options || [])].slice(0, 12), drawing: 0 };
      await redis.set('season_cast', now);
    })());
    return res.json({ started: count });
  }
  return res.status(400).json({ error: 'Unknown action' });
}
