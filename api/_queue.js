// The reel render queue (one video render at a time, see api/reel.js). A render that dies without finishing
// (timed out, or cut off by a deploy) never starts the next one, so the queue would stall. kickQueue() restarts it:
// if nothing holds the render lock and reels are waiting, it starts the first. Called on every reel and content request.
export const LOCK = 'reel_video_lock';
export const QUEUE = 'reel_video_queue';

export async function kickQueue(redis, base) {
  try {
    if (await redis.exists(LOCK)) return;
    if (!(await redis.llen(QUEUE))) return;
    if (!(await redis.set('reel_queue_kick', 1, { nx: true, ex: 20 }))) return; // one kick at a time
    const id = await redis.lpop(QUEUE);
    if (id) await fetch(`${base}/api/reel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': process.env.ADMIN_API_KEY }, body: JSON.stringify({ locId: Number(id), step: 'auto', chain: true }) });
  } catch (e) { console.error('kickQueue', e.message); }
}
