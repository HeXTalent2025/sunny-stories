// The Season 1 emails: a welcome on sign-up and one email each Monday, 6 am Queensland.
// Spam Act: every email says who it's from and has a working unsubscribe (link + one-click header).
// Rules: no prices, no offers, next week's place is never named.
import crypto from 'crypto';
import { Resend } from 'resend';
import { SEASON } from './_season-mail.js';

export const SITE = 'https://www.sunnystories.co';
export const FROM = 'Sunny Stories <stories@sunnystories.co>';
const YT = 'https://www.youtube.com/@GransVan';
// The Gran's Van Song (on YouTube 26 Dec 2026): in the welcome email from then on, and its own one-off email.
export const SONG = { url: 'https://www.youtube.com/watch?v=rsnQ0_A52bg', poster: `${SITE}/song-poster.jpg` };
const songPicture = (w = 494) => `<a href="${SONG.url}" style="display:block;text-decoration:none;margin:0 0 18px;"><img src="${SONG.poster}" width="${w}" alt="The Gran's Van Song: Gran, Ruby and Sam beside Gran's van. Tap to watch." style="display:block;width:100%;max-width:${w}px;height:auto;border:0;border-radius:14px;"></a>`;
const STATES = { QLD: 'Queensland', NSW: 'New South Wales', VIC: 'Victoria', TAS: 'Tasmania', SA: 'South Australia', WA: 'Western Australia', NT: 'Northern Territory', ACT: 'Australian Capital Territory' };

const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Today's date in Queensland (no daylight saving), YYYY-MM-DD.
export const qldToday = (now = Date.now()) => new Date(now + 10 * 3600e3).toISOString().slice(0, 10);
export const weekOn = day => SEASON.find(p => p.date === day) || null;
export const weekN = n => SEASON.find(p => p.n === Number(n)) || null;
export const started = (day = qldToday()) => day >= SEASON[0].date;

// Unsubscribe links are signed, so nobody can unsubscribe someone else and no token needs storing.
const secret = () => process.env.CRON_SECRET || process.env.ADMIN_API_KEY || '';
export const sign = email => crypto.createHmac('sha256', secret()).update('unsub:' + email).digest('base64url').slice(0, 24);
export const checkSig = (email, s) => {
  const a = Buffer.from(sign(email)), b = Buffer.from(String(s || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
export const unsubUrl = email => `${SITE}/api/unsubscribe?e=${encodeURIComponent(Buffer.from(email).toString('base64url'))}&s=${sign(email)}`;

function shell({ preheader, body, email }) {
  return `<!DOCTYPE html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>Sunny Stories</title></head>
<body style="margin:0;padding:0;background:#f5fbfd;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f5fbfd;">${E(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5fbfd;">
<tr><td align="center" style="padding:32px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 18px;font:600 15px/1 Georgia,'Times New Roman',serif;color:#306ca4;letter-spacing:-0.01em;">
  <a href="${SITE}/" style="color:#306ca4;text-decoration:none;">Sunny Stories</a></td></tr>
<tr><td style="background:#ffffff;border:1px solid #d6e6ee;border-radius:18px;padding:36px 32px 34px;font:400 17px/1.6 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#1a2e3a;">
${body}
</td></tr>
<tr><td style="padding:22px 6px 0;font:400 13px/1.6 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#4a6070;">
  Sunny Stories, made on the Sunshine Coast, Queensland.<br>
  You're getting this because you signed up at sunnystories.co. One email a week.<br>
  <a href="${unsubUrl(email)}" style="color:#4a6070;">Unsubscribe</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href, label, primary = true) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;"><tr><td style="border-radius:999px;background:${primary ? '#306ca4' : '#ffffff'};${primary ? '' : 'border:1.5px solid #306ca4;'}">
<a href="${href}" style="display:inline-block;padding:13px 24px;font:700 16px/1 'Helvetica Neue',Helvetica,Arial,sans-serif;color:${primary ? '#ffffff' : '#306ca4'};text-decoration:none;border-radius:999px;">${E(label)}</a></td></tr></table>`;

// FOLLOW THE JOURNEY (Muse's brief, 26 Dec 2026): three plain buttons near the top of the welcome email
const IG = 'https://www.instagram.com/sunnystoriesco/', FB = 'https://www.facebook.com/sunnystoriesco', YT_SUB = 'https://www.youtube.com/@GransVan?sub_confirmation=1';
const pill = (href, label, bg) => `<td style="padding:0 8px 8px 0;"><a href="${href}" style="display:inline-block;padding:12px 18px;font:700 15px/1 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#ffffff;background:${bg};text-decoration:none;border-radius:999px;">${E(label)}</a></td>`;
const followRow = () => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;"><tr>${pill(IG, 'Follow on Instagram', '#b23a6b')}${pill(YT_SUB, 'Subscribe on YouTube', '#c4302b')}</tr><tr>${pill(FB, 'Follow on Facebook', '#2a5bb7')}</tr></table>`;

const h1 = t => `<h1 style="margin:0 0 14px;font:500 34px/1.1 Georgia,'Times New Roman',serif;letter-spacing:-0.01em;color:#1a2e3a;">${E(t)}</h1>`;
const p = (t, style = '') => `<p style="margin:0 0 18px;${style}">${t}</p>`;

export function welcomeEmail(email, homeschool, day = qldToday()) {
  const first = SEASON[0];
  const when = started(day)
    ? 'The next one arrives on Monday at 6 am.'
    : `The first one arrives on Monday 4 January at 6 am: ${E(first.name)}, on the Sunshine Coast, where Gran, Ruby and Sam set off.`;
  const body = `${h1('You’re on the list')}
${p('Every Monday, one Australian place: where it is, a question to talk about together, and a new episode of Gran’s Van.')}
${p(when)}
${p('Follow the journey between Mondays, all the way around Australia:', 'margin:0 0 10px;font-weight:700;')}
${followRow()}
${homeschool ? p('Because you homeschool, each email also links the printable activity page when the place has one.') : ''}
<div style="height:6px"></div>
${button(`${SITE}/season`, 'See the season map')}
<div style="height:14px"></div>
${p('While you wait, learn the song. Gran, Ruby and Sam sing it at the start of every episode.', 'margin:0 0 14px;')}
${songPicture()}
${p(`<a href="${SONG.url}" style="color:#306ca4;font-weight:700;">Watch the Gran’s Van Song</a>, then subscribe at <a href="${YT}" style="color:#306ca4;">youtube.com/@GransVan</a> so every episode is in your Subscriptions.`, 'margin:0;font-size:15px;color:#4a6070;')}`;
  return {
    subject: 'You’re on the list for Gran’s Van',
    html: shell({ preheader: when.replace(/<[^>]+>/g, ''), body, email }),
    text: `You're on the list.\n\nEvery Monday, one Australian place: where it is, a question to talk about together, and a new episode of Gran's Van.\n\n${when}\n\nFollow the journey between Mondays:\nInstagram: instagram.com/sunnystoriesco\nYouTube: youtube.com/@GransVan\nFacebook: facebook.com/sunnystoriesco\n\nSee the season map: ${SITE}/season\n\nWhile you wait, learn the song: ${SONG.url}\nSubscribe at youtube.com/@GransVan so every episode is in your Subscriptions.\n\nSunny Stories, made on the Sunshine Coast, Queensland.\nUnsubscribe: ${unsubUrl(email)}`,
  };
}

export function weeklyEmail(place, email, homeschool) {
  const url = `${SITE}/place/${place.slug}`;
  const state = STATES[place.state] || place.state;
  const talk = place.talk
    ? `<div style="background:#eef6fa;border-radius:14px;padding:20px 22px;margin:6px 0 24px;">
  <p style="margin:0 0 6px;font:700 14px/1.3 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#2a7f99;">Talk about it together</p>
  <p style="margin:0;font:400 20px/1.4 Georgia,'Times New Roman',serif;color:#1a2e3a;">${E(place.talk)}</p>
  ${homeschool && place.talkOlder ? `<p style="margin:12px 0 0;font-size:15px;color:#4a6070;">For older kids: ${E(place.talkOlder)}</p>` : ''}
</div>` : '';
  const body = `<p style="margin:0 0 10px;font:700 14px/1.3 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#d86e59;">Week ${place.n} of 52</p>
${h1(place.name)}
${p(`${E(state)}. ${E(place.idea)}.`, 'color:#4a6070;')}
${talk}
${button(url, `Explore ${place.name}`)}
${button(YT, 'Watch Gran’s Van on YouTube', false)}
${homeschool && place.print ? p(`<a href="${url}/print" style="color:#306ca4;font-weight:700;">Print this week’s activity page</a>`, 'margin:10px 0 0;font-size:16px;') : ''}
${p('Next Monday, somewhere new. Gran isn’t saying where yet.', 'margin:22px 0 0;font-size:15px;color:#4a6070;')}`;
  return {
    subject: `Week ${place.n}: ${place.name}`,
    html: shell({ preheader: place.talk || `This week Gran, Ruby and Sam are at ${place.name}.`, body, email }),
    text: `Week ${place.n} of 52: ${place.name}, ${state}.\n${place.idea}.\n\n${place.talk ? 'Talk about it together: ' + place.talk + '\n\n' : ''}Explore it: ${url}\nWatch Gran's Van: youtube.com/@GransVan\n${homeschool && place.print ? 'Activity page: ' + url + '/print\n' : ''}\nNext Monday, somewhere new.\n\nSunny Stories, made on the Sunshine Coast, Queensland.\nUnsubscribe: ${unsubUrl(email)}`,
  };
}

// One-off: the Gran's Van Song is out (sent Monday 28 Dec 2026, 7 am Queensland, once Jeff approves it on /emails).
// Made-for-kids channels get no YouTube notifications, so the email list is the reminder: say so, don't promise alerts.
export function songEmail(email) {
  const body = `<p style="margin:0 0 10px;font:700 14px/1.3 'Helvetica Neue',Helvetica,Arial,sans-serif;color:#d86e59;">The Gran’s Van Song</p>
${h1('Sing along before we set off')}
${p('Gran, Ruby and Sam have a song, and it’s out now on YouTube. Two minutes, a chorus that sticks, and fifty-two Mondays all the way round.')}
${songPicture()}
${button(SONG.url, 'Watch the song')}
<div style="height:10px"></div>
${p(`Subscribe at <a href="${YT}" style="color:#306ca4;">youtube.com/@GransVan</a> and every new episode will be waiting in your Subscriptions.`)}
${p('YouTube doesn’t send alerts for children’s channels, so we’ll email you each Monday at 6 am when the new place is up. You won’t miss one.')}
${p('See you on Monday 4 January at Mooloolaba.', 'margin:0;')}`;
  return {
    subject: 'Sing along before we set off',
    html: shell({ preheader: 'The Gran’s Van Song is out. Learn the chorus before Monday 4 January.', body, email }),
    text: `The Gran's Van Song\n\nSing along before we set off.\n\nGran, Ruby and Sam have a song, and it's out now on YouTube. Two minutes, a chorus that sticks, and fifty-two Mondays all the way round.\n\nWatch the song: ${SONG.url}\n\nSubscribe at youtube.com/@GransVan and every new episode will be waiting in your Subscriptions.\n\nYouTube doesn't send alerts for children's channels, so we'll email you each Monday at 6 am when the new place is up. You won't miss one.\n\nSee you on Monday 4 January at Mooloolaba.\n\nSunny Stories, made on the Sunshine Coast, Queensland.\nUnsubscribe: ${unsubUrl(email)}`,
  };
}

const headers = email => ({ 'List-Unsubscribe': `<${unsubUrl(email)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
export const message = (email, m) => ({ from: FROM, to: email, subject: m.subject, html: m.html, text: m.text, headers: headers(email) });

let client;
export const resend = () => (client ||= new Resend(process.env.RESEND_API_KEY));
