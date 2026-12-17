// Example thumbnails (thumbs mode) and the brand kit, from the episode storyboard. node scripts/muse/thumbs.mjs <repoDir> <outDir> [thumbs]
// Sunny Stories brand kit for Muse: profile mark, wordmarks, YouTube banner, example thumbnails.
// node brandkit.mjs <repoDir> <outDir> [thumbs]   (thumbs needs SITE + ADMIN_KEY + FFMPEG and the episode's pictures)
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const [REPO, OUT, MODE] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const P = await import(join(REPO, 'scripts/puppets.mjs'));
const fonts = [join(REPO, 'content/fonts/fraunces-700.ttf')];
const png = (svg, w, bg) => new Resvg(svg, { fitTo: { mode: 'width', value: w }, background: bg, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Fraunces' } }).render().asPng();
const C = { deep: '#306ca4', ink: '#1a2e3a', sun: '#f2d58a', paper: '#f5fbfd', mist: '#eef6fa', ocean: '#38a2c2' };

if (MODE !== 'thumbs') {
  // 1. profile picture: the existing round logo (sun over waves), square canvas
  writeFileSync(join(OUT, 'profile-1024.png'), png(readFileSync(join(REPO, 'logo.svg'), 'utf8'), 1024));
  // 2. wordmarks on transparent: the site's mark (a sun over a wave line) + the name
  const mark = (ink, sun) => `<g transform="translate(0 6) scale(4.2)"><circle cx="16" cy="13" r="6" fill="${sun}"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/></g>`;
  for (const [name, ink, sun] of [['wordmark-blue', C.deep, C.sun], ['wordmark-white', '#ffffff', C.sun], ['wordmark-ink', C.ink, C.sun]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="160">${mark(ink, sun)}<text x="160" y="112" font-family="Fraunces" font-size="104" fill="${ink}" letter-spacing="-2">Sunny Stories</text></svg>`;
    writeFileSync(join(OUT, `${name}.png`), png(svg, 2400));
  }
  const markOnly = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140">${mark(C.deep, C.sun)}</svg>`;
  writeFileSync(join(OUT, 'mark-transparent.png'), png(markOnly, 1024));
  // 3. YouTube banner 2560×1440; everything that matters inside the 1546×423 safe area in the middle
  const W = 2560, H = 1440, sx = (W - 1546) / 2, sy = (H - 423) / 2, feet = sy + 410;
  const g = P.gran({ x: sx + 1190, y: feet, scale: 0.385, facing: -1, arm: 80, t: 1 });
  const r = P.ruby({ x: sx + 1325, y: feet, scale: 0.31, facing: -1, arm: 80, t: 1.3 });
  const s = P.sam({ x: sx + 1440, y: feet, scale: 0.255, facing: -1, arm: -60, t: 0.7 });
  const v = P.van({ x: sx + 1546 + 300, y: feet + 4, scale: 0.42, facing: -1 });
  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${P.defs()}</defs>
    <rect width="${W}" height="${H}" fill="${C.paper}"/>
    <rect y="0" width="${W}" height="${feet - 120}" fill="#dcefff"/>
    <circle cx="${sx + 1546 + 380}" cy="${sy - 70}" r="80" fill="${C.sun}" opacity="0.9"/>
    <path d="M0 ${feet - 120} C ${W * 0.25} ${feet - 150}, ${W * 0.5} ${feet - 95}, ${W} ${feet - 125} L ${W} ${feet - 40} L 0 ${feet - 40} Z" fill="#8fd3e6"/>
    <path d="M0 ${feet - 50} C ${W * 0.3} ${feet - 70}, ${W * 0.6} ${feet - 30}, ${W} ${feet - 55} L ${W} ${H} L 0 ${H} Z" fill="#f2e3c2"/>
    ${v}${g}${r}${s}
    <text x="${sx + 40}" y="${sy + 205}" font-family="Fraunces" font-size="140" fill="${C.deep}" letter-spacing="-3">Sunny Stories</text>
    <text x="${sx + 46}" y="${sy + 290}" font-family="Fraunces" font-size="52" fill="${C.ink}">A new Australian place every Monday</text></svg>`;
  writeFileSync(join(OUT, 'youtube-banner-2560x1440.png'), png(banner, W));
  // safe-area check image for Muse (not for upload)
  writeFileSync(join(OUT, 'youtube-banner-safe-area-check.png'), png(banner.replace('</svg>', `<rect x="${sx}" y="${sy}" width="1546" height="423" fill="none" stroke="#d86e59" stroke-width="8" stroke-dasharray="30 20"/></svg>`), 1280));
}

if (MODE === 'thumbs') {
  const { SITE, ADMIN_KEY, FFMPEG: FF = 'ffmpeg' } = process.env;
  const ep = await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
  const { planScene, W: SW, H: SH } = await import(join(REPO, 'scripts/scene-core.mjs'));
  const ids = ep.script.scenes.map((s) => s.id).filter((id) => ep.board?.[id]?.stills?.length && ep.images?.[id]?.bg && ep.audio?.scenes?.[id]);
  const picks = []; const used = new Set();
  for (const want of [/^close:sam/, /^close:ruby/, /^close:gran/]) for (const id of ids) { if (used.has(id)) continue; const st = ep.board[id].stills.find((x) => want.test(x.kind)); if (st) { picks.push({ id, t: st.t, kind: st.kind }); used.add(id); break; } }
  const font = fonts[0];
  let k = 0;
  for (const pick of picks) {
    k++;
    const tag = `/tmp/bkth${k}`;
    writeFileSync(`${tag}-bg`, Buffer.from(await (await fetch(ep.images[pick.id].bg)).arrayBuffer()));
    writeFileSync(`${tag}.mp3`, Buffer.from(await (await fetch(ep.audio.scenes[pick.id].url)).arrayBuffer()));
    execFileSync(FF, ['-y', '-loglevel', 'error', '-i', `${tag}-bg`, '-vf', `scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH}`, '-q:v', '3', `${tag}-s.jpg`]);
    execFileSync(FF, ['-y', '-loglevel', 'error', '-i', `${tag}-s.jpg`, '-vf', 'gblur=sigma=7', '-q:v', '4', `${tag}-b.jpg`]);
    const S = `data:image/jpeg;base64,${readFileSync(`${tag}-s.jpg`).toString('base64')}`, B = `data:image/jpeg;base64,${readFileSync(`${tag}-b.jpg`).toString('base64')}`;
    const { camAt, compose } = planScene({ ep, sceneId: pick.id, ffmpeg: FF, voiceFile: `${tag}.mp3` });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><defs>${P.defs()}<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#1a2e3a" stop-opacity="0"/><stop offset="1" stop-color="#1a2e3a" stop-opacity="0.75"/></linearGradient></defs>
      ${compose(pick.t, Math.round(pick.t * 25), camAt(pick.t), { sharp: S, soft: B }).replace(/ filter="url\(#paper\)"/g, '')}
      <rect width="${SW}" height="${SH}" fill="url(#fade)"/>
      <text x="90" y="${SH - 120}" font-family="Fraunces" font-size="190" fill="#fff" stroke="#1a2e3a" stroke-width="10" paint-order="stroke" letter-spacing="-2">Mooloolaba</text>
      <rect x="90" y="70" rx="34" width="330" height="80" fill="${C.sun}"/><text x="255" y="124" text-anchor="middle" font-family="Fraunces" font-size="44" fill="#1a2e3a">Episode 1</text></svg>`;
    writeFileSync(`${tag}.png`, png(svg, 1280));
    execFileSync(FF, ['-y', '-loglevel', 'error', '-i', `${tag}.png`, '-q:v', '2', join(OUT, `thumbnail-example-${k}-${pick.kind.split(':')[1]}.jpg`)]);
    console.log('thumb', k, pick.id, pick.kind);
  }
}
