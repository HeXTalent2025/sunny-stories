// THE SENT RECORD (Jeff, 26 Dec 2026: "never double up"). One Redis hash per subscriber, sent:{email}, field = the
// email's id, value = {at, id (Resend), status}. Every send goes through claim() first: HSETNX means only one run can
// take a slot, so a retry, a second cron or a manual send can never deliver the same email twice. The record is kept
// even if the address is removed or unsubscribes, so a re-sign-up doesn't get the welcome (or any week) again.
//   Email ids: 'welcome', 'song', 'week-1' … 'week-52'. Not a deployed function.
import { Redis } from '@upstash/redis';

export const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
const key = (email) => `sent:${email}`;
const STALE = 15 * 60e3; // a claim left 'sending' this long (a crashed run) may be taken again

export const LABEL = (id) => id === 'welcome' ? 'Welcome' : id === 'song' ? 'The Gran’s Van Song' : /^week-\d+$/.test(id) ? `Week ${id.slice(5)}` : id;

// Take the slot. True = this run may send; false = already sent (or another run is sending it now).
export async function claim(email, id) {
  if (await redis.hsetnx(key(email), id, { status: 'sending', at: Date.now() })) return true;
  const v = await redis.hget(key(email), id);
  if (v?.status === 'sending' && Date.now() - (v.at || 0) > STALE) { await redis.hset(key(email), { [id]: { status: 'sending', at: Date.now() } }); return true; }
  return false;
}
export const done = (email, id, resendId = null) => redis.hset(key(email), { [id]: { status: 'sent', at: Date.now(), id: resendId } });
export const release = (email, id) => redis.hdel(key(email), id); // the send failed: free the slot to try again
export const record = async (email) => (await redis.hgetall(key(email))) || {};

// Claim a batch, returning only the addresses this run may send to.
export async function claimAll(emails, id) {
  const ok = await Promise.all(emails.map((e) => claim(e, id)));
  return emails.filter((_, i) => ok[i]);
}
