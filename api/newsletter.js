// The Monday email. Vercel cron runs GET at 20:00 UTC Sunday = 6 am Monday Queensland (no daylight saving).
// Sends this Monday's place to everyone on signup_list who hasn't had it yet (mail_sent:{n}), so a retry never double-sends.
// Admin (x-admin-key, POST): {action:'preview', week, kind:'weekly'|'welcome', homeschool} → HTML
//                            {action:'test', week?, kind?, to?} → sends one sample (to CONTENT_EMAIL by default)
//                            {action:'stats'} → list size, unsubscribes, sent per week
//                            {action:'send', week, confirm:true} → sends a week by hand (same no-double-send rule)
//                            {action:'song', do:'approve'|'cancel'|'send', confirm} → the one-off song email (see SONG_DAY)
//                            {action:'welcomeMissing', confirm:true} → welcomes sign-ups from before the welcome email existed
import { Redis } from '@upstash/redis';
import { adminFromBasic as isAdmin } from './_guard.js';
import { qldToday, weekOn, weekN, weeklyEmail, welcomeEmail, songEmail, message, resend } from './_mail.js';
import { SEASON } from './_season-mail.js';
import { claimAll, claim, done, release, record, LABEL } from './_sent.js';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

// Every send: claim each address's slot in its sent record first (_sent.js), send, then mark it sent; a failed batch
// frees its slots. mail_sent:{key} keeps the running count per email.
async function sendTo(emails, id, setKey, build) {
  let sent = 0, failed = 0, skipped = 0;
  for (let i = 0; i < emails.length; i += 50) {
    const want = emails.slice(i, i + 50), chunk = await claimAll(want, id);
    skipped += want.length - chunk.length;
    if (!chunk.length) continue;
    const msgs = await Promise.all(chunk.map(build));
    const { data, error } = await resend().batch.send(msgs);
    if (error) { failed += chunk.length; await Promise.all(chunk.map((e) => release(e, id))); console.error('batch', id, error); continue; }
    const ids = data?.data || [];
    await Promise.all(chunk.map((e, j) => done(e, id, ids[j]?.id)));
    await redis.sadd(setKey, ...chunk);
    sent += chunk.length;
  }
  return { sent, failed, skipped };
}

async function sendWeek(place) {
  const list = (await redis.smembers('signup_list')) || [];
  const r = await sendTo(list, `week-${place.n}`, `mail_sent:${place.n}`, async (e) => message(e, weeklyEmail(place, e, Number(await redis.hget(`signup:${e}`, 'homeschool')) === 1)));
  return { week: place.n, place: place.name, list: list.length, ...r };
}

// THE SONG EMAIL (Jeff, 26 Dec 2026): one-off, sent by the cron at 7 am Queensland on SONG_DAY only if Jeff approved it
// (Redis broadcast_song.approved). Skips anyone whose welcome email already had the song; mail_sent:song stops doubles.
const SONG_DAY = '2026-12-28';
async function songTodo() {
  const list = (await redis.smembers('signup_list')) || [];
  const done = new Set((await redis.smembers('mail_sent:song')) || []);
  const had = await Promise.all(list.map((e) => redis.hget(`signup:${e}`, 'song')));
  return list.filter((e, i) => !done.has(e) && String(had[i]) !== '1');
}
async function sendSong() {
  const r = await sendTo(await songTodo(), 'song', 'mail_sent:song', (e) => message(e, songEmail(e)));
  await redis.set('broadcast_song', { ...((await redis.get('broadcast_song')) || {}), sentAt: Date.now(), sent: r.sent, failed: r.failed });
  return r;
}

export default async function handler(req, res) {
  const cron = process.env.CRON_SECRET;
  if (req.method === 'GET') {
    if (!cron || req.headers.authorization !== `Bearer ${cron}`) return res.status(401).json({ error: 'Not allowed' });
    if (req.query?.broadcast === 'song') {
      const st = (await redis.get('broadcast_song')) || {};
      if (qldToday() !== SONG_DAY) return res.json({ ok: true, skipped: 'not the song day', day: qldToday() });
      if (!st.approved) return res.json({ ok: true, skipped: 'Jeff has not approved the song email' });
      return res.json({ ok: true, ...(await sendSong()) });
    }
    const place = weekOn(qldToday());
    if (!place) return res.json({ ok: true, skipped: 'no place today', day: qldToday() });
    return res.json({ ok: true, ...(await sendWeek(place)) });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Not allowed' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const place = weekN(b.week || 1);

  if (b.action === 'preview') {
    if (b.kind === 'song') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.send(songEmail('preview@example.com').html); }
    const m = b.kind === 'welcome' ? welcomeEmail('preview@example.com', !!b.homeschool, b.day) : weeklyEmail(place, 'preview@example.com', !!b.homeschool);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(m.html);
  }
  if (b.action === 'test') {
    const to = b.to || process.env.CONTENT_EMAIL || 'jeff@hextalent.com.au';
    const m = b.kind === 'song' ? songEmail(to) : b.kind === 'welcome' ? welcomeEmail(to, !!b.homeschool) : weeklyEmail(place, to, !!b.homeschool);
    const { data, error } = await resend().emails.send({ ...message(to, m), subject: '[Test] ' + m.subject });
    return error ? res.status(502).json({ error }) : res.json({ ok: true, id: data?.id, to });
  }
  if (b.action === 'stats') {
    const [list, unsub] = await Promise.all([redis.scard('signup_list'), redis.scard('signup_unsub')]);
    const sent = {};
    for (const p of SEASON) { const n = await redis.scard(`mail_sent:${p.n}`); if (n) sent[p.n] = n; if (p.date > qldToday()) break; }
    const song = { ...((await redis.get('broadcast_song')) || {}), day: SONG_DAY, goesTo: (await songTodo()).length, sentCount: await redis.scard('mail_sent:song') };
    return res.json({ ok: true, list, unsubscribed: unsub, sent, today: qldToday(), song });
  }
  if (b.action === 'list') { // who's signed up (the form asks only for an email), newest first, with anyone who left
    const [list, unsub] = await Promise.all([redis.smembers('signup_list'), redis.smembers('signup_unsub')]);
    const rows = await Promise.all([...(list || []).map((e) => [e, false]), ...(unsub || []).map((e) => [e, true])].map(async ([email, left]) => {
      const [h, rec] = await Promise.all([redis.hgetall(`signup:${email}`), record(email)]);
      const sent = Object.entries(rec).map(([id, v]) => ({ id, label: LABEL(id), at: v?.at || null, status: v?.status || 'sent' }))
        .sort((a, b) => (a.at || 0) - (b.at || 0));
      return { email, at: Number(h?.at) || null, homeschool: String(h?.homeschool) === '1', page: h?.page || '', welcomed: !!h?.welcomed, unsubscribed: left, sent };
    }));
    rows.sort((a, b) => (b.at || 0) - (a.at || 0));
    return res.json({ ok: true, rows });
  }
  if (b.action === 'backfillSent') { // one-off: put what was sent before the sent record existed into it
    const list = [...((await redis.smembers('signup_list')) || []), ...((await redis.smembers('signup_unsub')) || [])];
    let added = 0;
    for (const e of list) {
      const h = (await redis.hgetall(`signup:${e}`)) || {};
      const fill = {};
      if (h.welcomed) fill.welcome = { status: 'sent', at: Number(h.welcomed), id: null };
      if (await redis.sismember('mail_sent:song', e)) fill.song = { status: 'sent', at: null, id: null };
      for (const p of SEASON) { if (p.date > qldToday()) break; if (await redis.sismember(`mail_sent:${p.n}`, e)) fill[`week-${p.n}`] = { status: 'sent', at: null, id: null }; }
      for (const [id, v] of Object.entries(fill)) if (await redis.hsetnx(`sent:${e}`, id, v)) added++;
    }
    return res.json({ ok: true, people: list.length, added });
  }
  if (b.action === 'remove') { // take an address off the list entirely (tests, typos); not an unsubscribe, so signing up again works
    const email = String(b.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Which email?' });
    const [a, u] = await Promise.all([redis.srem('signup_list', email), redis.srem('signup_unsub', email)]);
    await redis.del(`signup:${email}`); // sent:{email} is kept on purpose: if they come back, nothing is sent twice
    return res.json({ ok: true, removed: !!(a || u) });
  }
  if (b.action === 'song') {
    const st = (await redis.get('broadcast_song')) || {};
    if (b.do === 'approve') { await redis.set('broadcast_song', { ...st, approved: true, approvedAt: Date.now() }); return res.json({ ok: true }); }
    if (b.do === 'cancel') { await redis.set('broadcast_song', { ...st, approved: false, cancelledAt: Date.now() }); return res.json({ ok: true }); }
    if (b.do === 'send') { if (!b.confirm) return res.status(400).json({ error: 'Add confirm:true' }); return res.json({ ok: true, ...(await sendSong()) }); }
    return res.status(400).json({ error: 'do: approve, cancel or send' });
  }
  if (b.action === 'send') {
    if (!b.confirm) return res.status(400).json({ error: 'Add confirm:true' });
    if (!place || place.date > qldToday()) return res.status(400).json({ error: 'That week has not unlocked yet' });
    return res.json({ ok: true, ...(await sendWeek(place)) });
  }
  if (b.action === 'welcomeMissing') {
    if (!b.confirm) return res.status(400).json({ error: 'Add confirm:true' });
    const list = (await redis.smembers('signup_list')) || [];
    let sent = 0;
    for (const e of list) {
      const h = (await redis.hgetall(`signup:${e}`)) || {};
      if (h.welcomed || !(await claim(e, 'welcome'))) continue;
      const { data, error } = await resend().emails.send(message(e, welcomeEmail(e, Number(h.homeschool) === 1)));
      if (error) { await release(e, 'welcome'); continue; }
      await done(e, 'welcome', data?.id);
      if (!error) { await redis.hset(`signup:${e}`, { welcomed: Date.now() }); sent++; }
      await new Promise(r => setTimeout(r, 600)); // Resend allows about 2 a second
    }
    return res.json({ ok: true, list: list.length, sent });
  }
  return res.status(400).json({ error: 'Unknown action' });
}
