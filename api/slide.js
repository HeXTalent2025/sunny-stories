// A post's slide as a 1080 × 1350 PNG (Instagram portrait), in the Sunny Stories look, to save and post.
// /api/slide?loc=<locId>&n=<1-based slide>  — admin only (same sign-in as /content).

import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { Redis } from '@upstash/redis';
import { adminFromBasic } from './_guard.js';
import { byId } from './_content.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

const C = { deep: '#306ca4', ocean: '#38a2c2', bright: '#40dbe1', terracotta: '#d86e59', soft: '#f5fbfd', section: '#eef6fa', ink: '#1a2e3a', inkSoft: '#4a6070' };

// Brand fonts are bundled (content/fonts, SIL Open Font Licence) so slides never depend on a font server.
import { readFile } from 'node:fs/promises';
const fontFile = (name) => readFile(new URL(`../content/fonts/${name}.woff`, import.meta.url));
let FONTS;
async function loadFonts() {
  FONTS ||= Promise.all([
    fontFile('fraunces-latin-700-normal'), fontFile('plus-jakarta-sans-latin-500-normal'), fontFile('plus-jakarta-sans-latin-600-normal'),
  ]).then(([fr, js, jsb]) => [
    { name: 'Fraunces', data: fr, weight: 700, style: 'normal' },
    { name: 'Jakarta', data: js, weight: 500, style: 'normal' },
    { name: 'Jakarta', data: jsb, weight: 600, style: 'normal' },
  ]);
  return FONTS;
}

const h = (type, style, ...children) => ({ type, props: { style: { display: 'flex', ...style }, children: children.flat().filter((c) => c !== null && c !== false && c !== undefined) } });

// The bundled fonts cover Latin text and punctuation only: drop emoji and swap arrows so nothing renders as a box.
const clean = (t) => String(t || '').replace(/[\u2190-\u21FF]/g, '—').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim();

export function slideElement({ loc, slide: raw, i, total }) {
  const slide = { heading: clean(raw.heading), body: clean(raw.body) };
  const cover = i === 0;
  const single = total === 1;
  const dark = cover || single;
  const bg = dark ? `linear-gradient(150deg, #1a4a78 0%, ${C.deep} 55%, ${C.ocean} 100%)` : (i % 2 ? C.soft : C.section);
  const ink = dark ? '#ffffff' : C.ink;
  const soft = dark ? 'rgba(255,255,255,0.78)' : C.inkSoft;
  const size = single ? (slide.heading.length > 60 ? 66 : 80) : cover ? (slide.heading.length > 40 ? 92 : 112) : slide.heading.length > 34 ? 70 : 84;
  return h('div', { width: 1080, height: 1350, boxSizing: 'border-box', flexDirection: 'column', justifyContent: 'space-between', padding: '88px 86px', background: bg, color: ink, fontFamily: 'Jakarta' },
    h('div', { alignItems: 'center', justifyContent: 'space-between', fontSize: 34 },
      h('div', { fontFamily: 'Fraunces', fontWeight: 700, fontSize: 40, color: ink }, 'Sunny ', h('span', { color: dark ? C.bright : C.ocean, marginLeft: 10 }, 'Stories')),
      h('div', { fontSize: 28, color: soft }, total > 1 ? `${i + 1} / ${total}` : '')),
    h('div', { flexDirection: 'column', gap: 34 },
      h('div', { alignSelf: 'flex-start', fontSize: 30, fontWeight: 600, padding: '12px 28px', borderRadius: 40, alignItems: 'center', background: dark ? 'rgba(255,255,255,0.15)' : 'rgba(56,162,194,0.12)', color: dark ? '#ffffff' : C.deep },
        h('div', { width: 18, height: 18, borderRadius: 9, background: dark ? C.bright : C.terracotta, marginRight: 16, alignSelf: 'center' }), loc.name),
      h('div', { fontFamily: 'Fraunces', fontWeight: 700, fontSize: size, lineHeight: 1.08, letterSpacing: -1 }, slide.heading),
      slide.body ? h('div', { fontSize: single ? 40 : 42, lineHeight: 1.45, color: soft, maxWidth: 880 }, slide.body) : null),
    h('div', { alignItems: 'center', justifyContent: 'space-between', fontSize: 32, color: soft },
      h('div', { fontWeight: 600, color: dark ? C.bright : C.terracotta }, 'sunnystories.co'),
      h('div', {}, cover && !single ? 'Swipe ›' : i === total - 1 && !single ? 'Link in bio' : '')));
}

export async function slidePng({ loc, slide, i, total }) {
  const fonts = await loadFonts();
  const svg = await satori(slideElement({ loc, slide, i, total }), { width: 1080, height: 1350, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } }).render().asPng();
}

export default async function handler(req, res) {
  if (!adminFromBasic(req)) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Sunny Stories content"');
    return res.status(401).end('Sign in');
  }
  const loc = byId(req.query.loc);
  const pack = loc && (await redis.get(`content_pack_${loc.id}`));
  const slides = pack?.slides || [];
  const i = Number(req.query.n || 1) - 1;
  if (!slides[i]) return res.status(404).end('Not found');
  const png = await slidePng({ loc, slide: slides[i], i, total: slides.length });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Content-Disposition', `inline; filename="${loc.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${i + 1}.png"`);
  res.end(png);
}
