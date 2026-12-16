// Puppet scene test: the painted place + the Gran puppet, mouth driven by the voice, pointing at a marked landmark.
// node scripts/puppet-test.mjs bg.jpg voice.mp3 out.mp4  (env FFMPEG, SECONDS, LX, LY = landmark as fractions)
import { Resvg } from '@resvg/resvg-js';
import { spawn, execFileSync } from 'child_process';
import { gran, granShoulder, defs } from './puppets.mjs';
const [bg, voice, out] = process.argv.slice(2);
const FF = process.env.FFMPEG || 'ffmpeg', FPS = 25, W = 1920, H = 1080, DUR = Number(process.env.SECONDS || 9);
const LX = Number(process.env.LX || 0.452) * W, LY = Number(process.env.LY || 0.573) * H;

// loudness per frame from the voice → mouth opening
const pcm = execFileSync(FF, ['-loglevel', 'error', '-i', voice, '-t', String(DUR), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const f32 = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), per = 16000 / FPS, rms = [];
for (let i = 0; i * per < f32.length; i++) { let s = 0; const a = i * per, b = Math.min(f32.length, a + per); for (let j = a; j < b; j++) s += f32[j] * f32[j]; rms.push(Math.sqrt(s / Math.max(1, b - a))); }
const peak = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1;
let sm = 0; const mouth = rms.map((r) => { const v = Math.min(1, Math.max(0, (r / peak - 0.08) * 1.25)); sm = sm * 0.35 + v * 0.65; return sm; });

const ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const pos = { x: 0.2 * W, y: 0.95 * H, scale: 0.5 };
const sh = granShoulder(pos);
const aim = Math.atan2(LY - sh.y, LX - sh.x) * 180 / Math.PI; // degrees, arm drawn along +x
const blinkAt = [1.6, 4.2, 7.9];

const ff = spawn(FF, ['-y', '-loglevel', 'error', '-loop', '1', '-i', bg, '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-i', voice,
  '-filter_complex', `[0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1[b];[b][1]overlay=0:0:shortest=1,format=yuv420p[v];[2]atrim=0:${DUR},afade=t=out:st=${DUR - 0.6}:d=0.6[a]`,
  '-map', '[v]', '-map', '[a]', '-t', String(DUR), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = (buf) => new Promise((r) => ff.stdin.write(buf) ? r() : ff.stdin.once('drain', r));
for (let f = 0; f < DUR * FPS; f++) {
  const t = f / FPS;
  const up = ease(5.15, 5.75, t) * (1 - ease(8.2, 8.9, t)); // raise to point on "This is Kabi Kabi Country"
  const swing = Math.sin(t * 2.1) * 3 + (mouth[f] || 0) * 4;
  const arm = 80 + swing * (1 - up) + (aim - 80) * up;
  const blink = blinkAt.some((b) => t > b && t < b + 0.14) ? 1 : 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${defs()}</defs>${gran({ ...pos, t, mouth: mouth[f] || 0, blink, arm, point: up > 0.4 ? 1 : 0, look: up, nod: (mouth[f] || 0) * 2.5 })}</svg>`;
  await write(new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng());
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
console.log('done', out, 'aim', Math.round(aim));
