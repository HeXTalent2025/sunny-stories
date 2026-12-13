// The Muse handover, built in one place: which files make each post (in posting order), the captions file that
// goes with them, and a single .zip of the lot kept in Blob, so Muse gets files + captions together in one link.
import { put } from '@vercel/blob';
import { slidePng } from './slide.js';
import { noPrice } from './_content.js';

const DAY3 = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'UTC' }).toLowerCase();
const DM = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(' ', '').toLowerCase();
export const dayLong = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const LABEL = { carousel: 'Carousel', tile: 'Single image', reel: 'Storybook reel' };

/** Every picture in the reel passed the place check (accuracy is non-negotiable: a failing reel never goes to Muse). */
export const picsPass = (pack = {}) => [...(pack.storybook?.pics || []), pack.storybook?.coverPic].every((x) => x && x.pass);
export const reelReady = (pack = {}) => Boolean(pack.reelVideo && pack.storybook?.truthApproved && pack.storybook?.coverPic && pack.storybook?.pics?.length
  && picsPass(pack) && !(pack.storybook.picsAt && pack.reelVideo.made < pack.storybook.picsAt)); // and the video is made from these pictures
/** A post can go to Muse when every file it needs exists. */
export const postReady = (p) => (p.format === 'reel' ? reelReady(p.pack || {}) : Boolean(p.pack?.slides?.length));

/** The files for post i (0-based), named so they sort in posting order: post1-mon14dec-reel.mp4 … */
export function filesOf(p, i) {
  const pack = p.pack || {}, tag = `post${i + 1}-${DAY3(p.date)}${DM(p.date)}-${p.format}`;
  if (p.format === 'reel') return reelReady(pack) ? [{ url: pack.reelVideo.url, name: `${tag}.mp4`, blob: true }, { url: pack.reelVideo.cover, name: `${tag}-cover.png`, blob: true }] : [];
  return (pack.slides || []).map((_, n) => ({ url: `/api/slide?loc=${p.locId}&n=${n + 1}`, name: `${tag}-${n + 1}.png`, slide: n }));
}

export const captionOf = (pack = {}) => noPrice(`${pack.caption || ''}\n\n${(pack.hashtags || []).join(' ')}`.trim());

export function museMarkdown(posts, { zip, start = 0, total, part } = {}) {
  let n = 0;
  const all = posts.flatMap((p, i) => filesOf(p, start + i));
  total = total || posts.length;
  const out = [
    `# Sunny Stories · posts ${dayLong(posts[0].date)} to ${dayLong(posts.at(-1).date)}${part ? ` (pack ${part})` : ''}`, '',
    '## How to use this', '',
    zip ? `- Everything is in one zip: ${all.length} files, named in posting order (post1-…, post2-…), plus this file.`
      : `- Save the files first: ${all.length} files in posting order. Match them by name (post1-…, post2-…) and by the description below.`,
    '- Post each one on the day shown to Instagram (@sunnystoriesco) and share it to the Facebook page. Where a day says "today", post it as soon as you have it.',
    '- Reels: use the cover image listed (Edit cover → Add from camera roll) and turn on the "AI info" label (narration and illustrations are made with AI).',
    '- Carousels and single images: keep the slides in file order. Add each image\'s alt text under Advanced settings → Accessibility.',
    '- Tag the location listed where Instagram offers it.',
    '- Mondays are the anchor: a new Australian place every Monday, as the bio promises.',
    '- Captions go in exactly as written. No prices or offers are added to any post.',
    '- Link in bio: sunnystories.co', '',
  ];
  posts.forEach((p, i) => {
    const pack = p.pack || {}, files = filesOf(p, start + i), a = n + 1;
    n += files.length;
    const names = files.map((f) => f.name);
    const looks = p.format === 'reel'
      ? `the video (${pack.reelVideo.seconds}s, illustrations of ${p.location.name}), then its cover image`
      : p.format === 'carousel' ? `${files.length} slides; the first says "${pack.slides?.[0]?.heading ?? ''}"` : `1 image saying "${pack.slides?.[0]?.heading ?? ''}"`;
    const sameDay = posts.filter((x) => x.date === p.date);
    out.push(`## Post ${start + i + 1} of ${total}: ${dayLong(p.date)} · ${LABEL[p.format]} · ${p.location.name}`, '',
      ...(sameDay.length > 1 ? [`- ${sameDay.length} posts this day; this is number ${sameDay.indexOf(p) + 1}. Post them a few hours apart.`] : []),
      `- Files (${files.length === 1 ? `file ${a}` : `files ${a} to ${a + files.length - 1}`}): ${looks}`,
      `  ${names.join(', ')}`,
      ...(p.format === 'reel' ? ['- Cover: the -cover.png file. AI info label: on.'] : []),
      '', 'Caption:', '', captionOf(pack) || '(still being written)', '',
      ...(pack.locationTag ? [`Location tag: ${pack.locationTag}`, ''] : []),
      ...(pack.slideAlt?.length && p.format !== 'reel' ? ['Alt text (one per image, in order):', ...pack.slideAlt.map((t, k) => `${k + 1}. ${t}`), ''] : pack.altText && p.format !== 'reel' ? ['Alt text:', pack.altText, ''] : []),
      ...(pack.saveReason || pack.shareReason ? [`Why it earns a save: ${pack.saveReason || '-'}`, `Why it gets shared: ${pack.shareReason || '-'}`, ''] : []));
  });
  return out.join('\n');
}

// ---------- a plain "stored" zip (no compression: the videos and PNGs are already compressed) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nm = Buffer.from(name, 'utf8'), crc = crc32(data);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6);
    head.writeUInt16LE(0, 8); head.writeUInt32LE(0, 10); head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nm.length, 26);
    parts.push(head, nm, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nm);
    offset += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

const MAX_ZIP = 24e6; // Muse takes files up to 25 MB

/** Builds the handover as zips under 25 MB each: one per week, split further if a week is bigger, never splitting a post.
 *  Each zip holds its posts' files (named with the overall post number) + a captions file for those posts.
 *  Returns { parts: [{ url, name, bytes, files, from, until, posts }], bytes, files }. */
export async function buildMuseZip(posts) {
  const weekOf = (d) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
  // Fetch every post's files first, so the split knows real sizes.
  const got = [];
  for (const [i, p] of posts.entries()) {
    const files = [];
    for (const f of filesOf(p, i)) {
      const data = f.blob
        ? Buffer.from(await (await fetch(f.url, { signal: AbortSignal.timeout(60000) })).arrayBuffer())
        : Buffer.from(await slidePng({ loc: p.location, slide: p.pack.slides[f.slide], i: f.slide, total: p.pack.slides.length }));
      files.push({ name: f.name, data });
    }
    got.push({ p, i, files, size: files.reduce((t, f) => t + f.data.length, 0) });
  }
  const groups = [];
  for (const g of got) {
    const last = groups.at(-1);
    if (last && weekOf(last[0].p.date) === weekOf(g.p.date) && last.reduce((t, x) => t + x.size, 0) + g.size < MAX_ZIP) last.push(g);
    else groups.push([g]);
  }
  const parts = [], stamp = Date.now().toString(36);
  for (const [k, grp] of groups.entries()) {
    const ps = grp.map((g) => g.p), from = ps[0].date, until = ps.at(-1).date;
    const label = groups.length > 1 ? `${k + 1} of ${groups.length}` : '';
    const base = `sunny-stories-${groups.length > 1 ? `pack${k + 1}-` : ''}posts-${from}-to-${until}`;
    const md = museMarkdown(ps, { zip: true, start: grp[0].i, total: posts.length, part: label });
    const body = zip([...grp.flatMap((g) => g.files), { name: `${base}.md`, data: Buffer.from(md, 'utf8') }]);
    const b = await put(`muse/${base}-${stamp}.zip`, body, { access: 'public', contentType: 'application/zip', addRandomSuffix: false });
    parts.push({ url: b.url, name: `${base}.zip`, bytes: body.length, files: grp.reduce((t, g) => t + g.files.length, 0) + 1, from, until, posts: ps.length });
  }
  return { parts, bytes: parts.reduce((t, x) => t + x.bytes, 0), files: parts.reduce((t, x) => t + x.files, 0) };
}
