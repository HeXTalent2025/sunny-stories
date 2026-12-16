// Pictures for the illustrated "A Year Across Australia" stories (the +$20 add-on). Each story has 3 pages, and each page
// gets one picture, like a picture book:
//   page 1 · arriving   — the real place, shared by every gift (drawn once per stop: journey_art_{locId})
//   page 2 · big moment — this child, at this stop, with what they love (made for each gift, each week)
//   page 3 · goodbye    — the place at day's end, shared
// The child looks the same all year: a character picture is drawn once when the gift is set up (sub.character), and
// every weekly picture is made from it (FLUX Kontext keeps the same child). Place pictures are checked against the
// stop's Place Truth Sheet (the same research the reels use) and redrawn if wrong.

import { put } from '@vercel/blob';
import { researchPlace, checkImage, placeAnchor } from './_truth.js';
import { track, trackFal } from './_costs.js';
import { STYLE as REEL_STYLE, styled as reelStyled, plainPlants } from './_style.js';
// Story pages are square, so only the framing word changes; everything else is the reels' style, word for word.
const STYLE = REEL_STYLE.replace('vertical composition', 'square composition');
const styled = (scene) => reelStyled(scene).replace('vertical composition', 'square composition');

// Same style as the reels (api/_style.js): same model (FLUX dev), same words, same settings.
export const HAIR = { blonde: 'blonde', 'light-brown': 'light brown', 'dark-brown': 'dark brown', black: 'black', red: 'red' };
const FRIEND_LOOKS = ['a green cap', 'a purple raincoat', 'an orange t-shirt', 'a blue sun hat'];

async function fal(endpoint, body, group) {
  let r;
  for (let attempt = 0; ; attempt++) {
    r = await fetch(`https://fal.run/${endpoint}`, { method: 'POST', headers: { Authorization: `Key ${process.env.FAL_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    if (r.status !== 429 || attempt >= 8) break;
    await new Promise((ok) => setTimeout(ok, 5000 + Math.random() * 5000));
  }
  if (!r.ok) throw new Error(`fal ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  const img = d.images?.[0];
  if (!img?.url) throw new Error('fal returned no image');
  if (endpoint.includes('kontext')) await track(group, 'fal', 0.04, 1); else await trackFal(group, img.width || 1024, img.height || 1024);
  return Buffer.from(await (await fetch(img.url, { signal: AbortSignal.timeout(60000) })).arrayBuffer());
}
const draw = (prompt, group) => fal('fal-ai/flux/dev', { prompt: styled(plainPlants(prompt)), image_size: { width: 1024, height: 1024 }, num_inference_steps: 28, guidance_scale: 3.5, num_images: 1, enable_safety_checker: true, output_format: 'jpeg' }, group);
const keep = async (path, bytes) => (await put(path, bytes, { access: 'public', contentType: 'image/jpeg', addRandomSuffix: false, allowOverwrite: true })).url;

/** "a 6-year-old girl with dark brown hair" */
export function childLooks(child) {
  const kind = child.gender === 'boy' ? 'boy' : child.gender === 'girl' ? 'girl' : 'child';
  const hair = HAIR[child.hair] ? ` with ${HAIR[child.hair]} hair` : '';
  return `a ${child.age || 6}-year-old ${kind}${hair}`;
}

/** The child's character picture, drawn once per gift: every weekly picture is made from it. */
export async function makeCharacter(token, child) {
  const look = childLooks(child);
  const bytes = await draw(`Full-body character picture of ${look}, a friendly happy face, wearing a yellow bucket hat, a striped t-shirt, shorts and a little red backpack, standing and smiling, facing the viewer, plain soft cream paper background, nothing else in the picture`, 'stories');
  return { url: await keep(`year/${token}/character-${Date.now()}.jpg`, bytes), look, at: Date.now() };
}

/** Each stop's shared pictures (arriving + goodbye) and its truth sheet, drawn once and kept. */
export async function journeyArt(redis, loc, { redraw = false } = {}) {
  const key = `journey_art_${loc.id}`;
  let art = (await redis.get(key)) || {};
  if (art.arrive && art.goodbye && !redraw) return art;
  // Reuse the reel's research when that place has already been a post.
  const pack = await redis.get(`content_pack_${loc.id}`);
  const truth = art.truth || pack?.storybook?.truth || (await researchPlace(loc));
  const anchor = placeAnchor(truth);
  const scenes = {
    arrive: `${truth.signature || loc.name}, the first view on arriving on a bright morning, wide and welcoming, no people. ${anchor}`,
    goodbye: `${loc.name} at the end of the day in warm golden-hour or dusky light, peaceful, a small path or view leading onward, no people. ${anchor}`,
  };
  const out = { truth, at: Date.now() };
  await Promise.all(Object.entries(scenes).map(async ([k, prompt]) => {
    if (art[k] && !redraw) { out[k] = art[k]; out[`${k}Pass`] = art[`${k}Pass`]; return; }
    let bytes, check;
    for (let t = 0; t < 3; t++) {
      bytes = await draw(prompt + (t ? ' Show it exactly as the real place looks.' : ''), 'content');
      check = await checkImage(bytes, truth, prompt).catch((e) => ({ pass: false, problems: [e.message] }));
      if (check.pass) break;
    }
    out[k] = await keep(`journey/${loc.id}/${k}-${Date.now()}.jpg`, bytes);
    out[`${k}Pass`] = check.pass;
  }));
  art = { ...art, ...out };
  await redis.set(key, art);
  return art;
}

/** Which friend (if any) joins this week: one in about every third story, taking turns. */
export function friendFor(sub, storyCount) {
  const friends = sub.friends || [];
  if (!friends.length || storyCount % 3 !== 1) return null;
  const i = Math.floor(storyCount / 3) % friends.length;
  return { ...friends[i], look: FRIEND_LOOKS[i % FRIEND_LOOKS.length] };
}

/** This week's personal picture: the gift's own child (from the character picture) in the story's big moment. */
export async function personalPicture(token, sub, story, loc, truth, friend) {
  const scene = plainPlants(String(story.picture || `${sub.children[0].name} exploring ${loc.name}`).slice(0, 500));
  const friendBit = friend ? ` Their friend, ${friend.gender === 'boy' ? 'a boy' : friend.gender === 'girl' ? 'a girl' : 'a child'} of about the same age wearing ${friend.look}, is with them.` : '';
  const where = truth ? ` The place: ${placeAnchor(truth)}` : ` The place: ${loc.name}, Australia.`;
  const prompt = `Put this exact child, with the same face, hair, yellow bucket hat and red backpack, into a new picture-book scene: ${scene}.${friendBit}${where} Keep the child looking exactly the same, and keep the same painted style as the original picture: ${STYLE}. Square picture, the child clearly visible but part of a wide scene of the real place.`;
  let bytes, check = { pass: true };
  for (let t = 0; t < 2; t++) {
    bytes = await fal('fal-ai/flux-pro/kontext', { prompt, image_url: sub.character.url, guidance_scale: 3.5, num_images: 1, output_format: 'jpeg', safety_tolerance: '2' }, 'stories');
    if (!truth) break;
    check = await checkImage(bytes, truth, scene).catch(() => ({ pass: true }));
    if (check.pass) break;
  }
  return keep(`year/${token}/story-${(sub.storyCount || 0) + 1}-${Date.now()}.jpg`, bytes);
}

/** All three pictures for one illustrated story: [arriving, big moment, goodbye]. Never throws: a story always goes out. */
export async function storyPictures(redis, token, sub, story, loc, friend) {
  try {
    const art = await journeyArt(redis, loc);
    let personal = null;
    try { personal = await personalPicture(token, sub, story, loc, art.truth, friend); } catch (e) { console.error('personal picture', token.slice(0, 8), e.message); }
    return [art.arrive || null, personal, art.goodbye || null];
  } catch (e) {
    console.error('story pictures', token.slice(0, 8), e.message);
    return null;
  }
}

export { fal as falRun, keep as keepImage };
