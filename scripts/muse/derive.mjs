// Social cuts of the final episode for Muse: vertical reels with burned captions, covers, all 1080×1920.
// node derive.mjs <outDir>   (needs /tmp/episode.mp4, /tmp/episode.srt, FFMPEG, SITE, ADMIN_KEY, FONT=fraunces ttf, FONT2=body ttf)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
const [OUT] = process.argv.slice(2), { FFMPEG: FF = 'ffmpeg', SITE, ADMIN_KEY, FONT, FONT2 } = process.env;
const ep = await (await fetch(`${SITE}/api/episode?n=1`, { headers: { 'x-admin-key': ADMIN_KEY } })).json();
const ch = ep.video.main.chapters; const at = (t) => ch.find((c) => c.title === t)?.at;
const srt = readFileSync('/tmp/episode.srt', 'utf8').trim().split(/\n\n+/).map((b) => { const [, tm, ...tx] = b.split('\n'); const [a, z] = tm.split(' --> ').map((x) => { const [h, m, s] = x.replace(',', '.').split(':'); return +h * 3600 + +m * 60 + +s; }); return { a, z, t: tx.join(' ') }; });
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = (s % 60).toFixed(3).padStart(6, '0').replace('.', ','); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x}`; };
const X = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// this ffmpeg has no drawtext, so the title band and end line are drawn as transparent PNGs and laid over
const band = (f, title, sub) => writeFileSync(f, new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="330"><rect width="1080" height="330" fill="#fbf6ea" fill-opacity="0.94"/><text x="540" y="190" text-anchor="middle" font-family="Fraunces" font-size="84" fill="#306ca4">${X(title)}</text><text x="540" y="268" text-anchor="middle" font-family="Plus Jakarta Sans SemiBold" font-size="40" fill="#1a2e3a">${X(sub)}</text></svg>`, { background: 'rgba(0,0,0,0)', font: { fontFiles: [FONT, FONT2], loadSystemFonts: false } }).render().asPng());
const endCard = (f, text) => writeFileSync(f, new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="200"><rect x="140" y="20" width="800" height="160" rx="80" fill="#fbf6ea"/><text x="540" y="132" text-anchor="middle" font-family="Fraunces" font-size="84" fill="#306ca4">${X(text)}</text></svg>`, { background: 'rgba(0,0,0,0)', font: { fontFiles: [FONT, FONT2], loadSystemFonts: false } }).render().asPng());
// one vertical reel: the episode picture in the middle over a softened copy, a title above, captions below
function reel(name, start, len, title, sub, captions = true, endText = '') {
  const cues = srt.filter((c) => c.z > start && c.a < start + len).map((c, i) => `${i + 1}\n${ts(Math.max(0, c.a - start))} --> ${ts(Math.min(len, c.z - start))}\n${c.t}\n`);
  writeFileSync(`/tmp/${name}.srt`, cues.join('\n'));
  const subs = captions && cues.length ? `,subtitles=/tmp/${name}.srt:fontsdir=/tmp/fonts:force_style='FontName=Plus Jakarta Sans SemiBold,FontSize=11,PrimaryColour=&H00FFFFFF,OutlineColour=&H00402E1A,BorderStyle=1,Outline=1.6,Shadow=0,Alignment=2,MarginV=80'` : '';
  band(`/tmp/${name}-band.png`, title, sub); if (endText) endCard(`/tmp/${name}-end.png`, endText);
  const fc = `[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=28,eq=brightness=0.04:saturation=0.9[bg];[b]scale=1080:-2[fg];[bg][fg]overlay=0:(H-h)/2-60[m];[m][1:v]overlay=0:0${subs}[t]` +
    (endText ? `;[t][2:v]overlay=0:1400:enable='gte(t,${(len - 3.2).toFixed(2)})',format=yuv420p[v]` : ';[t]format=yuv420p[v]');
  execFileSync(FF, ['-y', '-loglevel', 'error', '-ss', String(start), '-t', String(len), '-i', '/tmp/episode.mp4', '-i', `/tmp/${name}-band.png`, ...(endText ? ['-i', `/tmp/${name}-end.png`] : []), '-filter_complex', fc, '-map', '[v]', '-map', '0:a',
    '-af', `afade=t=in:d=0.3,afade=t=out:st=${(len - 0.8).toFixed(2)}:d=0.8,loudnorm=I=-14:TP=-1.5:LRA=11`, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', `${OUT}/${name}.mp4`]);
  execFileSync(FF, ['-y', '-loglevel', 'error', '-ss', String(Math.min(len - 1, 4)), '-i', `${OUT}/${name}.mp4`, '-frames:v', '1', '-q:v', '2', `${OUT}/${name}-cover.jpg`]);
  const d = execFileSync(FF, ['-i', `${OUT}/${name}.mp4`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  console.log(name, start.toFixed(1), len, 'bytes', readFileSync(`${OUT}/${name}.mp4`).length);
}
// P1 (21 Dec): the opening, theme in full
reel('post1-mon21dec-reel', 0, Math.min(30, at(ch[1].title) + 1.2), 'Something new is coming', 'A new Australian place every Monday', false);
// P6 (3 Jan): scene 1 hellos, ending on "Tomorrow, 6 am"
const s1 = at(ch[1].title); reel('post6-sun03jan-reel', s1 + 10, 20, 'Meet Gran, Ruby and Sam', 'Episode 1 · Mooloolaba', true, 'Tomorrow, 6 am');
// Launch reel (4 Jan) = the trailer and the YouTube Short (ep01-clip30): the script's Short scenes, else the pipis scene
const shortTitle = ep.script.scenes.find((s) => s.id === (ep.script.short || [])[0])?.title || 'The Spit and the Pipis';
const a = at(shortTitle) ?? at('The Spit and the Pipis'), b = ch[ch.findIndex((c) => c.at === a) + 1]?.at ?? a + 40;
reel('ep01-clip30', a, Math.min(55, b - a), 'Episode 1: Mooloolaba', 'Out now on YouTube', true);
