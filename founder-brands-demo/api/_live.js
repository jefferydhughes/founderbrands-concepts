// Shared helpers for the live-call CTA. Files starting with "_" are not routes on Vercel.
//
// Environment variables (set in Vercel > Project > Settings > Environment Variables):
//   CALENDLY_TOKEN      Calendly personal access token (server-side only, never in the page)
//   CALENDLY_USER_URI   Collin's user URI, e.g. https://api.calendly.com/users/XXXX (GET /users/me)
//   CALENDLY_BOOK_URL   Fallback booking page, e.g. https://calendly.com/collin-founderbrands/founderbrands-discovery-call
//   LIVE_ROOM_URL       Collin's standing room: a Google Meet or Zoom personal meeting link
//   LIVE_TZ             Collin's time zone (default America/New_York)
//   LIVE_DAYS           ISO weekdays he takes live calls, e.g. 1-5 (default Mon-Fri)
//   LIVE_START, LIVE_END  Live window in his time zone, 24h "HH:MM" (default 09:00-17:00)
//   LIVE_SWITCH         "off" forces offline (the kill switch). Anything else = follow the calendar.
//   LIVE_BUFFER_MIN     Minutes of clear calendar needed ahead (default 20)
//   SLACK_WEBHOOK_URL   Optional. Pings Collin when someone starts a live call.
//   LEAD_WEBHOOK_URL    Optional. Zapier/Make/CRM hook that receives every lead (live or booked).
//
// With no CALENDLY_TOKEN set, the endpoints answer {mode:"demo"} and the page runs its demo states.

const env = (k, d) => (process.env[k] || d || '').trim();

function inLiveWindow(now = new Date()) {
  const tz = env('LIVE_TZ', 'America/New_York');
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(now).map(p => [p.type, p.value])
  );
  const iso = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[parts.weekday];
  const [d0, d1] = env('LIVE_DAYS', '1-5').split('-').map(Number);
  const mins = (+parts.hour % 24) * 60 + +parts.minute;
  const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  return iso >= d0 && iso <= (d1 || d0) && mins >= toMin(env('LIVE_START', '09:00')) && mins < toMin(env('LIVE_END', '17:00'));
}

// Calendly: is anything on Collin's calendar between now and now + buffer?
async function calendarClear(now = new Date()) {
  const buffer = Number(env('LIVE_BUFFER_MIN', '20')) * 60e3;
  const start = new Date(now.getTime() + 60e3);          // Calendly wants a start time in the future
  const end = new Date(now.getTime() + buffer + 60e3);
  const url = 'https://api.calendly.com/user_busy_times?user=' + encodeURIComponent(env('CALENDLY_USER_URI')) +
    '&start_time=' + start.toISOString() + '&end_time=' + end.toISOString();
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + env('CALENDLY_TOKEN') } });
  if (!r.ok) throw new Error('calendly ' + r.status);
  const { collection = [] } = await r.json();
  return collection.length === 0;                        // any busy block inside the window means "not now"
}

async function availability() {
  if (!env('CALENDLY_TOKEN')) return { mode: 'demo' };
  const book = env('CALENDLY_BOOK_URL');
  if (env('LIVE_SWITCH').toLowerCase() === 'off') return { mode: 'live', live: false, reason: 'switch', book };
  if (!inLiveWindow()) return { mode: 'live', live: false, reason: 'hours', book };
  try {
    const clear = await calendarClear();
    return { mode: 'live', live: clear && !!env('LIVE_ROOM_URL'), reason: clear ? 'free' : 'busy', book };
  } catch (e) {
    return { mode: 'live', live: false, reason: 'error', book };   // fail closed: never promise a call we can't check
  }
}

async function post(url, body) {
  if (!url) return;
  try { await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { /* notifications are best effort */ }
}

module.exports = { env, availability, post };
