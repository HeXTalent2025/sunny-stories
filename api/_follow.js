// Follow (Dec 2026): Instagram outreach for Gran's Van, modelled on Patch Report's Admin > Follow.
// A daily routine from the phone: message the accounts followed yesterday or earlier, then follow the next batch.
// Every account is a parent-facing or place account Jeff (via Muse) chose: never an account run by a child.
// First message: no link, a question. The link only goes once they say yes. One follow-up, FOLLOW_UP_DAYS later.
// Never the word "free", never next week's place.
//
// Redis: follow (hash) handle → JSON row
//   { handle, name, segment, region, followers, notes, addedAt, followedAt, back, messagedAt, replied, linkAt, fuAt, stopped, skipped }

export const LAUNCH = '2027-01-04';
export const FOLLOW_UP_DAYS = 5;
// New account: a slow start, then Patch Report's pace (Instagram blocks new accounts far sooner).
// Instagram capped @sunnystoriesco at 10 follows a day on 15 Dec 2026 (blocked on the 11th): stay at 10 until Jeff raises it.
export const DAILY_START = 10, DAILY = 10, WARM_DAYS = 14;

export const qldToday = (now = Date.now()) => new Date(now + 10 * 3600e3).toISOString().slice(0, 10);
export const launched = (day = qldToday()) => day >= LAUNCH;

export const SEGMENTS = {
  family: { label: 'Families', short: 'Family' },
  homeschool: { label: 'Homeschool families', short: 'Homeschool' },
  teacher: { label: 'Teachers and educators', short: 'Teacher' },
  place: { label: 'Places in the show', short: 'Place' },
  library: { label: 'Libraries, museums and parks', short: 'Library' },
};
const ALIASES = { families: 'family', parent: 'family', parents: 'family', mum: 'family', mums: 'family', dad: 'family', homeschooling: 'homeschool', 'home school': 'homeschool',
  teachers: 'teacher', educator: 'teacher', educators: 'teacher', school: 'teacher', places: 'place', business: 'place', tourism: 'place', council: 'place',
  libraries: 'library', museum: 'library', museums: 'library', park: 'library', parks: 'library' };
export const segmentOf = (s) => { const k = String(s || '').trim().toLowerCase(); return SEGMENTS[k] ? k : ALIASES[k] || 'family'; };

/** "@Some.Handle", "instagram.com/some.handle/" → "some.handle" */
export const handleOf = (s) => {
  const t = String(s || '').trim();
  const m = t.match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i) || t.match(/^@?([A-Za-z0-9._]{1,30})$/);
  return m ? m[1].toLowerCase() : null;
};

/** Pasted rows (CSV, tab or " | " separated): handle, name, segment, region, followers, notes[, rank]. A header row is skipped.
 *  rank (a number in the last column) sets the order they're followed in; "unverified" towns are left blank. */
export function parseRows(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = (line.includes('\t') ? line.split('\t') : (line.match(/,/g) || []).length >= 2 ? line.split(',') : line.split('|')).map((c) => c.trim().replace(/^"|"$/g, ''));
    const handle = handleOf(cells[0]);
    if (!handle || /^handle$/i.test(cells[0])) continue;
    const last = cells.length > 6 && /^\d+$/.test(cells[cells.length - 1]) ? Number(cells.pop()) : null;
    const region = /^(unverified|unknown|n\/a|-)$/i.test(cells[3] || '') ? '' : cells[3] || '';
    out.push({ handle, name: cells[1] || '', segment: segmentOf(cells[2]), region, followers: Number(String(cells[4] || '').replace(/[^\d.km]/gi, '').replace(/k$/i, '000').replace(/m$/i, '000000')) || 0, notes: cells.slice(5).join(', '), ...(last != null ? { rank: last } : {}) });
  }
  return out;
}

// ---- the messages (drafts in Jeff's voice: warm, plain, no link, a question at the end) ----
// Names on Instagram are often a business or page name, so no first names. The hook is one real detail from their
// recent posts, typed in before sending (Muse, 23 Dec 2026: it's what stops a hello reading as a mass DM, and Instagram
// blocks the same message sent ten times in a row).
const hi = (r) => r.hook ? `Hi 👋 ${r.hook.trim()}` : 'Hi 👋';
const sign = 'Kindest, Jeff from Sunny Stories';
const show = 'a little kids\u2019 show called Gran\u2019s Van: Gran and her grandkids Ruby and Sam visit one real Australian place every Monday, and every fact is checked against an official source';

// Sunshine Coast towns: these families hear that episode 1 is set "right here"; everyone else hears where it starts.
const LOCAL = /sunshine coast|mooloolaba|maroochydore|caloundra|noosa|coolum|buderim|nambour|kawana|alexandra headland|peregian|maleny|montville|mapleton|sippy downs|birtinya|pelican waters|currimundi|eumundi|yandina|palmwoods|landsborough|beerwah|glass house/i;
export const isLocal = (r) => LOCAL.test(`${r.region || ''} ${r.notes || ''}`);

export function firstDm(r, day = qldToday()) {
  const live = launched(day);
  const ask = live ? 'Would the kids like the link to episode 1?' : 'Would it be OK if I sent you the link when episode 1 is out on Monday 4 January?';
  const lines = {
    family: [`I’m Jeff, from the Sunshine Coast. I’ve made ${show}.`, isLocal(r) ? `The very first episode is set right here, at Mooloolaba.` : `It’s made for kids 5 to 11, and the trip starts at Mooloolaba on the Sunshine Coast, then heads right around Australia.`, ask],
    homeschool: [`I’m Jeff, from the Sunshine Coast. I’ve made ${show}.`, `Each week there’s also a page to print at sunnystories.co, with facts for ages 5 to 7 and 8 to 11.`, live ? 'Would it be useful if I sent you this week\u2019s?' : 'Would it be useful if I sent you the first one when it\u2019s out on Monday 4 January?'],
    teacher: [`I’m Jeff, from the Sunshine Coast. I’ve made ${show}.`, `Each place comes with three facts for ages 5 to 7 and three for 8 to 11, plus a page to print.`, live ? 'Would it be useful for your class? Happy to send the link.' : 'Would it be OK if I sent you the link when it starts on Monday 4 January?'],
    place: [`I’m Jeff, from the Sunshine Coast. I’ve made ${show}.`, `${r.region ? `The very first episode is set at ${r.region}` : 'Your patch is in one of the episodes'}, and I thought you’d like to know.`, live ? 'Would you like the link?' : 'Would you like the link when it\u2019s out on Monday 4 January?'],
    library: [`I’m Jeff, from the Sunshine Coast. I’ve made ${show}.`, `It’s made for kids 5 to 11, with a page to print each week.`, live ? 'Would it be worth sharing with your families? Happy to send the link.' : 'Would it be OK if I sent you the link when it starts on Monday 4 January?'],
  }[r.segment] || [];
  return [hi(r), '', ...lines.flatMap((l) => [l, '']), sign].join('\n');
}

export function followUpDm(r, day = qldToday()) {
  return [hi(r), '', launched(day)
    ? 'Just checking my last message landed. Gran\u2019s Van is out now, a new place every Monday at 6 am on YouTube. Happy to send the link if you\u2019d like it.'
    : 'Just checking my last message landed. Gran\u2019s Van starts Monday 4 January at 6 am on YouTube. Happy to send the link if you\u2019d like it.', '', sign].join('\n');
}

/** Once they say yes (and the show is out): the link. */
export function linkDm(r) {
  return ['Here it is 😊', '', 'Gran\u2019s Van on YouTube: youtube.com/@GransVan', r.segment === 'homeschool' || r.segment === 'teacher' ? 'This week\u2019s place and its page to print: sunnystories.co' : 'Each place, with a page to print: sunnystories.co', '', 'Thanks so much. Jeff'].join('\n');
}
