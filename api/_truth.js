// Getting the place right (Jeff's reel brief): research the real place first, write a Place Truth Sheet he can check,
// illustrate only what the sheet allows, then check every picture against it and redraw any that fail.
// A missing detail is a small fix; a wrong detail in a published reel is a public mistake.

import { trackClaude } from './_costs.js';

const MODEL = 'claude-sonnet-4-6';

async function claude(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, ...body }),
  });
  const text = await r.text();
  if (!r.ok) { const e = new Error(`Anthropic ${r.status}: ${text.slice(0, 300)}`); e.status = r.status; throw e; }
  const json = JSON.parse(text);
  await trackClaude('content', MODEL, json.usage);
  return json;
}
const lastJson = (content) => {
  const t = content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
};

export const TRUTH_FIELDS = [
  ['landform', 'Landform (what it really looks like)'],
  ['water', 'Water (what is actually there, or "none")'],
  ['vegetation', 'Vegetation'],
  ['wildlife', 'Wildlife that may appear'],
  ['colours', 'Real colours'],
  ['climate', 'Climate / light'],
  ['setting', 'Scale and setting (inland or coastal, what surrounds it)'],
  ['mustNot', 'Things that must NOT appear'],
  ['signature', 'Most recognisable feature (for the cover)'],
];

/** Step 1 — research the real place (official parks and tourism pages first) and write the truth sheet. */
export async function researchPlace(loc) {
  const ask = `You are researching a real Australian place so that illustrations of it for children's story reels (Sunny Stories) show it exactly as it is. A local who knows the place must not be able to spot an error.

PLACE: ${loc.name} — ${loc.area}${loc.state === 'SC' ? ', Sunshine Coast, Queensland' : `, ${loc.state}`}
WHAT WE ALREADY SAY ABOUT IT: ${loc.desc}

Search the web first: official parks and tourism pages (Queensland Parks, NSW National Parks, Parks Victoria, Parks Australia, Tourism Australia, the local council or visitor site), then other reliable sources. Look at how the place actually looks.

Answer every field from what you found. Be concrete and visual (shapes, colours, plant and animal names). Rules: if there is no ocean, lake, river, waterfall or pool at this place, water is "none". Snow exists in Australia only in the Australian Alps and the Tasmanian high country — never elsewhere. If you could not verify something, say so in "unsure" rather than guessing.

Reply with JSON only:
{
  "landform": "…", "water": "… or none", "vegetation": "…", "wildlife": "…", "colours": "…",
  "climate": "…", "setting": "…",
  "mustNot": "comma-separated things that must not appear (always include anything a generic illustration might wrongly add here, e.g. snow, ocean, lake, pine trees, palms, maples)",
  "signature": "the single most recognisable view of this place, for the reel cover",
  "unsure": ["anything you could not verify"]
}`;
  let verified = true;
  let res;
  try {
    res = await claude({ max_tokens: 3000, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }], messages: [{ role: 'user', content: ask }] });
  } catch (e) {
    // Web search not enabled on the API key: fall back to what we know, and say so on the sheet.
    if (e.status !== 400 && e.status !== 403) throw e;
    verified = false;
    res = await claude({ max_tokens: 2000, messages: [{ role: 'user', content: ask.replace('Search the web first', 'You cannot search right now; use only well-established knowledge, and list anything less than certain under "unsure". Prefer') }] });
  }
  const sheet = lastJson(res.content);
  const sources = new Set();
  for (const b of res.content) {
    for (const c of b.citations || []) if (c.url) sources.add(c.url);
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content.slice(0, 3)) if (r.url) sources.add(r.url);
  }
  return { place: `${loc.name} — ${loc.area}`, ...sheet, unsure: sheet.unsure || [], sources: [...sources].slice(0, 8), verified, researchedAt: Date.now() };
}

export const sheetText = (t) => [`Place: ${t.place}`, ...TRUTH_FIELDS.map(([k, label]) => `${label}: ${t[k] || '—'}`)].join('\n');

/** Scenes (and the cover) drawn only from the truth sheet. */
export async function storyboardFromTruth(loc, pack, truth) {
  const res = await claude({ max_tokens: 1500, messages: [{ role: 'user', content: `You storyboard 40-second Instagram reels for Sunny Stories (personalised audio stories for Australian kids aged 4–10). A story excerpt is narrated over illustrated picture-book scenes of a REAL place.

PLACE TRUTH SHEET — every scene must match it exactly:
${sheetText(truth)}

EXCERPT (narrated): ${pack.excerpt?.text}

If the excerpt mentions something the place does not have (e.g. a lake at an inland mountain), change the scene, not the place: show what is really there.

Return JSON only:
{
  "scenes": ["3 or 4 illustration prompts in the order the excerpt unfolds. Each is one wide scene of this real place built from the truth sheet (landform, vegetation, colours, light), with — where it fits — a small child seen from behind or far away, never a close-up face. 30–50 words, concrete, no style words, nothing the sheet rules out, no text or signs."],
  "cover": "one prompt for the reel cover: the place's most recognisable feature (the sheet's signature view), no people, 30–45 words",
  "shots": ["for each scene, in the same order, the real photo someone could take there to base the illustration on: where to stand and what to point at, under 20 words (e.g. 'Mt Beerwah and Coonowrin from the Mary Cairncross lookout, late afternoon')"],
  "coverShot": "the same for the cover: the place's classic view, under 20 words",
  "ambience": "the place's real background sound in under 12 words"
}` }] });
  const sb = lastJson(res.content);
  sb.scenes = (sb.scenes || []).filter(Boolean).slice(0, 4);
  if (sb.scenes.length < 3 || !sb.cover) throw new Error('Storyboard incomplete');
  sb.shots = sb.scenes.map((_, i) => sb.shots?.[i] || '');
  sb.coverShot = sb.coverShot || truth.signature || '';
  return sb;
}

/** What the illustrator is told about the place, beyond the scene itself (positive descriptions only). */
const clip = (s, n) => String(s || '').split(/(?<=[.;])\s/)[0].slice(0, n);
// Plain visual words the illustrator knows (botanical names like "scribbly gum" come out as birches and oaks).
const flora = (v) => {
  const t = String(v || '').toLowerCase(), bits = [];
  if (/eucalypt|gum|stringybark|ironbark|bloodwood|mallee/.test(t)) bits.push('Australian eucalyptus gum trees with long drooping grey-green leaves and pale smooth or patchy bark');
  // "palm" alone (a beach foreshore, "screw palms") is not rainforest: it drew coconut palms on Mooloolaba
  if (/rainforest|piccabeen|tree fern/.test(t)) bits.push('lush subtropical Australian rainforest with tall tree ferns, palms, vines and mossy rocks');
  if (/norfolk island pine/.test(t)) bits.push('tall, dark, tiered Norfolk Island pines');
  if (/pandanus/.test(t)) bits.push('pandanus trees with spiky leaves on stilt roots');
  if (/banksia|heath/.test(t)) bits.push('low Australian coastal heath with banksia flowers');
  if (/spinifex|desert/.test(t)) bits.push('spinifex grass clumps on red earth');
  return bits.length ? bits.join(', ') : 'Australian native bush';
};
export const placeAnchor = (t) => `${t.place}, Australia. Landform: ${clip(t.landform, 160)}. Plants: ${flora(t.vegetation)}. Colours: ${clip(t.colours, 120)}.`;

/** Step 4 — check one picture against the sheet and the checklist. */
export async function checkImage(bytes, truth, scene, photo) {
  if (photo) return checkAgainstPhoto(bytes, truth, photo);
  const res = await claude({ max_tokens: 700, messages: [{ role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(bytes).toString('base64') } },
    { type: 'text', text: `This illustration is meant to show a real Australian place for a children's reel. Check it against the place truth sheet and the checklist. Fail it only for clear, visible errors a local would notice.

PLACE TRUTH SHEET:
${sheetText(truth)}

SCENE IT WAS ASKED TO SHOW: ${scene}

CHECKLIST:
- No snow unless the place genuinely gets snow.
- No ocean, lake, river or waterfall unless the place genuinely has one.
- Trees and plants match the region (eucalypts in most of Australia — not pines, maples or generic palms unless they truly grow there).
- Rock and landform match the real place (shape, colour, steepness).
- Animals shown actually live there.
- No generic "Alpine", "Caribbean" or "tropical paradise" look.
- No text, letters, signs, logos or watermarks anywhere.
- It must look like a painted children's picture-book illustration (watercolour/gouache), NOT a photograph or photorealistic render: fail it if it looks like a photo.

Judge what IS in the picture, not what is missing. A simplified picture-book scene that leaves out details from the sheet or the scene (a particular plant, an animal, a specific view) is fine and must pass. Plants or features the sheet says grow or exist there anywhere in the place (e.g. eucalypts above a rainforest gorge) are fine. Only fail for something visibly WRONG for this place: snow, water that isn't there, pines/conifers/maples or other foreign trees, built structures that don't exist there (stone walls, buildings), clearly wrong rock shape or colour, wrong animals, or text.

Reply with JSON only: {"pass": true|false, "problems": ["each clear visible error, in a few words"]}` },
  ] }] });
  const out = lastJson(res.content);
  return { pass: Boolean(out.pass), problems: (out.problems || []).slice(0, 5) };
}

/** Painted from Jeff's own photo: the photo is the truth, so the check is "did the painting keep the real place?" */
async function checkAgainstPhoto(bytes, truth, photo) {
  const img = (b) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(b).toString('base64') } });
  const res = await claude({ max_tokens: 600, messages: [{ role: 'user', content: [
    { type: 'text', text: 'Image 1 is a real photo taken at ' + truth.place + '.' }, img(photo),
    { type: 'text', text: 'Image 2 is a children\'s picture-book painting made from that photo.' }, img(bytes),
    { type: 'text', text: `Does the painting keep the real place in the photo? Fail it only for clear errors a local would notice:
- landforms, skyline or mountain shapes changed, removed or invented
- colours of rock, ground or plants clearly wrong (e.g. rock turned blue or red when it is grey)
- snow, water, buildings or animals added that are not in the photo (a small child or a native bird is fine)
- the wrong kind of trees (e.g. pines or palms where the photo shows eucalypts)
- any text, letters, signs, logos or watermarks
- it still looks like a photograph rather than a painted picture-book illustration
A painterly, simplified style is expected and is not an error. Reply with JSON only: {"pass": true|false, "problems": ["each clear error, in a few words"]}` },
  ] }] });
  const out = lastJson(res.content);
  return { pass: Boolean(out.pass), problems: (out.problems || []).slice(0, 5) };
}
