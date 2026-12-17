// Upload every file in a folder to Blob as episodes/1/muse-<name> (tokens from /api/episode uploadToken); prints name → URL.
// SITE=… ADMIN_KEY=… node scripts/muse/upload.mjs <dir>
import { put } from '@vercel/blob/client';
import { readdirSync, readFileSync } from 'node:fs';
const [dir] = process.argv.slice(2), { SITE, ADMIN_KEY } = process.env;
const type = (f) => f.endsWith('.png') ? 'image/png' : f.endsWith('.jpg') ? 'image/jpeg' : f.endsWith('.mp4') ? 'video/mp4' : f.endsWith('.pdf') ? 'application/pdf' : f.endsWith('.srt') ? 'application/x-subrip' : 'application/octet-stream';
for (const f of readdirSync(dir).sort()) {
  const name = `muse-${f}`;
  const { token } = await (await fetch(`${SITE}/api/episode?n=1`, { method: 'POST', headers: { 'x-admin-key': ADMIN_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'uploadToken', name }) })).json();
  const b = await put(`episodes/1/${name}`, readFileSync(`${dir}/${f}`), { access: 'public', token, contentType: type(f), allowOverwrite: true }).catch(async (e) => put(`episodes/1/${name}`, readFileSync(`${dir}/${f}`), { access: 'public', token, contentType: type(f) }));
  console.log(f, b.url);
}
