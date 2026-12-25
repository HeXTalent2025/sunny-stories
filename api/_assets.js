// Asset details for the Muse feed (Muse brief, 26 Dec 2026): bytes, sha256, width, height, duration and aspect of every
// file, so Muse can check a download and catch a wrong-shaped or broken file before posting. Worked out once per URL
// (Blob files are never overwritten: a new render gets a new name) and kept in Redis hash 'asset_meta'. Not a function.
import crypto from 'node:crypto';
import { redis } from './_posts-store.js';

const HASH = 'asset_meta';
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const aspect = (w, h) => { if (!w || !h) return null; const g = gcd(w, h), r = `${w / g}:${h / g}`; const near = [['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', 4 / 5], ['3:4', 3 / 4], ['1:1', 1]].find(([, v]) => Math.abs(w / h - v) < 0.01); return near ? near[0] : r; };

function png(b) { return b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null; }
function jpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  return null;
}
// MP4: walk the boxes for mvhd (length) and the first tkhd with a picture size (16.16 fixed point at its end)
function mp4(b) {
  let duration = null, width = null, height = null;
  const walk = (s, e) => {
    for (let i = s; i + 8 <= e;) {
      let size = b.readUInt32BE(i), head = 8; const type = b.toString('latin1', i + 4, i + 8);
      if (size === 1) { size = Number(b.readBigUInt64BE(i + 8)); head = 16; } else if (size === 0) size = e - i;
      if (size < head || i + size > e) break;
      const c = i + head;
      if (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(type)) walk(c, i + size);
      else if (type === 'mvhd') { const v = b[c]; const ts = v ? b.readUInt32BE(c + 20) : b.readUInt32BE(c + 12); const d = v ? Number(b.readBigUInt64BE(c + 24)) : b.readUInt32BE(c + 16); if (ts) duration = Math.round((d / ts) * 100) / 100; }
      else if (type === 'tkhd' && !width) { const w = b.readUInt32BE(i + size - 8) / 65536, h = b.readUInt32BE(i + size - 4) / 65536; if (w && h) { width = Math.round(w); height = Math.round(h); } }
      i += size;
    }
  };
  if (b.toString('latin1', 4, 8) !== 'ftyp') return null;
  walk(0, b.length);
  return { width, height, duration_seconds: duration };
}

export async function probe(url) {
  const r = await fetch(url);
  if (!r.ok) return { url, ok: false, error: `HTTP ${r.status}`, checked_at: new Date().toISOString() };
  const b = Buffer.from(await r.arrayBuffer());
  const dims = png(b) || jpeg(b) || mp4(b) || {};
  return {
    url, ok: true, bytes: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex'),
    content_type: r.headers.get('content-type') || null,
    width: dims.width ?? null, height: dims.height ?? null, duration_seconds: dims.duration_seconds ?? null,
    aspect: aspect(dims.width, dims.height), checked_at: new Date().toISOString(),
  };
}

// Details for these URLs. Missing ones are worked out within the time budget (the rest come back pending and fill in
// on a later call); fresh results are saved. A failed fetch is retried next time rather than kept.
export async function assetMeta(urls, budgetMs = 9000) {
  const uniq = [...new Set(urls.filter(Boolean))];
  if (!uniq.length) return {};
  const got = (await redis.hmget(HASH, ...uniq)) || {};
  const out = {}, todo = [];
  for (const u of uniq) { const v = got[u]; if (v) out[u] = typeof v === 'string' ? JSON.parse(v) : v; else todo.push(u); }
  const until = Date.now() + budgetMs, fresh = {};
  for (let i = 0; i < todo.length && Date.now() < until; i += 3) {
    const left = until - Date.now();
    const batch = await Promise.all(todo.slice(i, i + 3).map((u) => Promise.race([probe(u).catch((e) => ({ url: u, ok: false, error: e.message })), new Promise((res) => setTimeout(() => res(null), left))])));
    for (const m of batch) if (m) { out[m.url] = m; if (m.ok) fresh[m.url] = m; }
  }
  if (Object.keys(fresh).length) await redis.hset(HASH, fresh);
  return out;
}
