// Shared helpers for the live-call CTA. Files starting with "_" are not routes on Vercel.
//
// Collin is "live" only when ALL of these hold:
//   1. He switched himself live (the /live/ page or the Slack command), and it hasn't expired
//   2. He isn't already on a live call from the site (the in-call lock)
//   3. His Calendly shows nothing booked in the next LIVE_BUFFER_MIN minutes (if Calendly is connected)
//   4. LIVE_SWITCH isn't "off" (the hard kill switch)
//
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   KV_REST_API_URL, KV_REST_API_TOKEN   Upstash Redis (Vercel Marketplace). UPSTASH_REDIS_REST_URL/_TOKEN also work.
//                                        Without these the site runs in demo mode.
//   LIVE_ADMIN_KEY      Long random string. Collin's private /live/?key=... link uses it.
//   LIVE_ROOM_URL       Collin's standing Google Meet or Zoom personal room link
//   CALENDLY_TOKEN      Optional. Calendly personal access token (server-side only)
//   CALENDLY_USER_URI   Optional. https://api.calendly.com/users/XXXX (from GET /users/me)
//   CALENDLY_BOOK_URL   Fallback booking page
//   LIVE_BUFFER_MIN     Minutes of clear calendar needed ahead (default 20)
//   LIVE_MAX_MIN        Longest he can switch live for in one go (default 240)
//   LIVE_CALL_LOCK_MIN  How long a started call blocks the next visitor (default 30)
//   LIVE_SWITCH         "off" forces offline no matter what
//   SLACK_WEBHOOK_URL   Optional. Pings Collin when someone starts a live call.
//   SLACK_SIGNING_SECRET Optional. Enables the /live Slack slash command.
//   LEAD_WEBHOOK_URL    Optional. Zapier/Make/CRM hook that receives every lead.

const crypto = require('crypto');
const env = (k, d) => (process.env[k] || d || '').trim();

// ---- Storage: Upstash Redis REST, no dependencies ----
function kvConfig() {
  const url = env('KV_REST_API_URL') || env('UPSTASH_REDIS_REST_URL');
  const token = env('KV_REST_API_TOKEN') || env('UPSTASH_REDIS_REST_TOKEN');
  return url && token ? { url, token } : null;
}
async function kv(cmd) {
  const c = kvConfig();
  const r = await fetch(c.url, { method: 'POST', headers: { Authorization: 'Bearer ' + c.token }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('kv ' + r.status);
  return (await r.json()).result;
}
const K = { live: 'fb:live', call: 'fb:incall' };

async function presence() {
  const [live, liveTtl, call, callTtl] = await Promise.all([
    kv(['GET', K.live]), kv(['TTL', K.live]), kv(['GET', K.call]), kv(['TTL', K.call])
  ]);
  const until = s => (s > 0 ? new Date(Date.now() + s * 1000).toISOString() : null);
  return {
    live: live === '1',
    liveUntil: live === '1' ? until(liveTtl) : null,
    inCall: call ? { name: call, until: until(callTtl) } : null
  };
}
async function setLive(minutes) {
  const max = Number(env('LIVE_MAX_MIN', '240'));
  const m = Math.max(5, Math.min(max, Math.round(Number(minutes) || 60)));
  await kv(['SET', K.live, '1', 'EX', m * 60]);
  return m;
}
const setOff = () => kv(['DEL', K.live, K.call]);
const clearCall = () => kv(['DEL', K.call]);
const lockCall = name => kv(['SET', K.call, String(name).slice(0, 60), 'EX', Number(env('LIVE_CALL_LOCK_MIN', '30')) * 60]);

function checkKey(k) {
  const want = env('LIVE_ADMIN_KEY');
  if (!want || !k) return false;
  const a = Buffer.from(String(k)), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---- Calendly: anything booked between now and now + buffer? ----
async function calendarClear(now = new Date()) {
  if (!env('CALENDLY_TOKEN') || !env('CALENDLY_USER_URI')) return true;
  const buffer = Number(env('LIVE_BUFFER_MIN', '20')) * 60e3;
  const start = new Date(now.getTime() + 60e3);           // Calendly wants a start time in the future
  const end = new Date(now.getTime() + buffer + 60e3);
  const url = 'https://api.calendly.com/user_busy_times?user=' + encodeURIComponent(env('CALENDLY_USER_URI')) +
    '&start_time=' + start.toISOString() + '&end_time=' + end.toISOString();
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + env('CALENDLY_TOKEN') } });
  if (!r.ok) throw new Error('calendly ' + r.status);
  const { collection = [] } = await r.json();
  return collection.length === 0;
}

async function availability() {
  if (!kvConfig()) return { mode: 'demo' };
  const book = env('CALENDLY_BOOK_URL');
  const off = reason => ({ mode: 'live', live: false, reason, book });
  try {
    if (env('LIVE_SWITCH').toLowerCase() === 'off') return off('switch');
    if (!env('LIVE_ROOM_URL')) return off('switch');
    const p = await presence();
    if (!p.live) return off('away');
    if (p.inCall) return off('incall');
    if (!(await calendarClear())) return off('busy');
    return { mode: 'live', live: true, reason: 'free', book };
  } catch (e) {
    return off('error');                                   // fail closed: never promise a call we can't check
  }
}

async function post(url, body) {
  if (!url) return;
  try { await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { /* notifications are best effort */ }
}

module.exports = { env, kvConfig, presence, setLive, setOff, clearCall, lockCall, checkKey, availability, post };
