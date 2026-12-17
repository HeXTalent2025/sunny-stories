// Cost tracking: every paid call (Claude, ElevenLabs, fal) adds its cost to that day's totals in Redis,
// split by what it was for, so /costs can set it against Stripe revenue.
//   costs_{day} (hash) — "{group}|{service}|u" = micro-USD, "{group}|{service}|n" = units (tokens, credits, images)
//   groups:   stories (paying customers' stories, narration, moderation, subscriber stories) · content (Instagram engine:
//             posts, place research, pictures, reel narration) · samples (the /stories samples) · admin (voice lab, tests)
// Tracking never throws: a cost that can't be written must not break an order.
import { Redis } from '@upstash/redis';
import { AsyncLocalStorage } from 'node:async_hooks';

const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
const qldDay = (d = new Date()) => new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 10);

// Defaults (USD), editable on /costs (stored as cost_settings). Checked Nov 2026.
export const DEFAULT_SETTINGS = {
  claude: { 'claude-sonnet-4-6': [3, 15], 'claude-haiku-4-5': [1, 5] }, // $ per million tokens [input, output]
  webSearchPer1k: 10, // Claude web search, $ per 1,000 searches
  falPerMp: 0.025, // fal flux dev, $ per megapixel, billed per started megapixel
  elevenPlanUsd: 99, elevenPlanCredits: 600000, // ElevenLabs Pro: used to value credits (the plan itself is a fixed cost)
  usdToAud: null, // null = live rate
  fixed: [ // monthly subscriptions, counted pro rata by day
    { name: 'ElevenLabs Pro', amount: 99, currency: 'USD' },
    { name: 'Vercel', amount: 0, currency: 'USD' },
    { name: 'Upstash Redis', amount: 0, currency: 'USD' },
    { name: 'Resend', amount: 0, currency: 'USD' },
    { name: 'Domain (sunnystories.co)', amount: 0, currency: 'AUD' },
  ],
};

// Work done inside costScope.run({ key, stage }, fn) also adds its cost to that hash (e.g. episode_cost_1, field = stage),
// so each episode shows what each stage cost.
export const costScope = new AsyncLocalStorage();

let cached = null, cachedAt = 0;
export async function getSettings() {
  if (cached && Date.now() - cachedAt < 60_000) return cached;
  const s = (await redis.get('cost_settings').catch(() => null)) || {};
  cached = { ...DEFAULT_SETTINGS, ...s, claude: { ...DEFAULT_SETTINGS.claude, ...(s.claude || {}) } };
  cachedAt = Date.now();
  return cached;
}

export async function track(group, service, usd, units = 0) {
  try {
    const key = `costs_${qldDay()}`;
    const p = redis.pipeline();
    p.hincrby(key, `${group}|${service}|u`, Math.round(usd * 1e6));
    if (units) p.hincrby(key, `${group}|${service}|n`, Math.round(units));
    const scope = costScope.getStore();
    if (scope?.key) p.hincrby(scope.key, scope.stage || 'other', Math.round(usd * 1e6));
    await p.exec();
  } catch (e) { console.error('cost track', e.message); }
}

/** usage = Anthropic response usage. Counts cache reads/writes as input (slight overestimate is fine). */
export async function trackClaude(group, model, usage) {
  if (!usage) return;
  const s = await getSettings();
  const [inP, outP] = s.claude[model] || s.claude['claude-sonnet-4-6'];
  const input = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  const output = usage.output_tokens || 0;
  await track(group, 'claude', (input * inP + output * outP) / 1e6, input + output);
  const searches = usage.server_tool_use?.web_search_requests || 0;
  if (searches) await track(group, 'websearch', searches * s.webSearchPer1k / 1000, searches);
}

export async function trackFal(group, width = 1088, height = 1920) {
  const s = await getSettings();
  await track(group, 'fal', Math.ceil((width * height) / 1048576) * s.falPerMp, 1);
}

/** ElevenLabs credits (1 per character for speech). Valued at the plan rate; the plan fee is the real bill. */
export async function trackEleven(group, credits) {
  const s = await getSettings();
  await track(group, 'eleven', credits * s.elevenPlanUsd / s.elevenPlanCredits, credits);
}
