// Story generation: streams Claude's response for one batch of story blueprints.
// Only for paying customers: the request must carry the Stripe checkout session it belongs to,
// and the model, token budget and message shape are fixed here rather than trusted from the browser.

import { Redis } from '@upstash/redis';
import { trackClaude } from './_costs.js';
import { verifySession, underLimit, isAdmin } from './_guard.js';
const redis = new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });

export const config = { maxDuration: 300 };

const MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 8000;
const MAX_PROMPT_CHARS = 40000;
// 10 stories = 3 batches; leave room for "Try again" after a failed batch.
const CALLS_PER_SESSION = 12;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.APP_URL || 'https://sunnystories.co');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'API key not configured — add ANTHROPIC_API_KEY to Vercel environment variables.' });

  const { sessionId, messages } = req.body || {};

  // Only a single user message with a text prompt — the shape the app sends.
  const prompt = Array.isArray(messages) && messages.length === 1 && messages[0]?.role === 'user' ? messages[0].content : null;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
    return res.status(400).json({ error: 'Invalid request' });
  }

  if (!isAdmin(req)) {
    const session = await verifySession(sessionId);
    if (!session) return res.status(402).json({ error: 'Payment not verified' });
    if (!(await underLimit(redis, `gen_calls_${sessionId}`, CALLS_PER_SESSION))) {
      return res.status(429).json({ error: 'Too many generation attempts for this order — please contact hello@sunnystories.co.' });
    }
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, stream: true, messages: [{ role: 'user', content: prompt }] }),
    });

    // If Anthropic returned an error, surface it properly rather than streaming garbage
    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`Anthropic API error ${response.status}:`, errorBody);
      return res.status(response.status).json({ error: `Anthropic API error ${response.status}` });
    }

    // Stream the Anthropic SSE response straight through to the client
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let streamed = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      streamed += chunk;
      res.write(chunk);
    }
    res.end();
    // Cost: token counts arrive in the stream (message_start = input, message_delta = output).
    const inTok = Number(/"input_tokens":\s*(\d+)/.exec(streamed)?.[1] || 0);
    const outTok = Number([...streamed.matchAll(/"output_tokens":\s*(\d+)/g)].at(-1)?.[1] || 0);
    await trackClaude(isAdmin(req) ? 'admin' : 'stories', MODEL, { input_tokens: inTok, output_tokens: outTok });
  } catch (err) {
    console.error('Generate handler error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      res.end();
    }
  }
}
