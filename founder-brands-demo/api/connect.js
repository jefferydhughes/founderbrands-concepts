// POST /api/connect { name, email, note, page }
// Re-checks availability, records the lead, locks the room, pings Collin, and returns the room link.
// If Collin went offline in the meantime, returns the booking link instead. Either way, the lead is kept.
const { env, availability, post, lockCall } = require('./_live');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const name = String(b.name || '').slice(0, 120).trim();
  const email = String(b.email || '').slice(0, 200).trim();
  const note = String(b.note || '').slice(0, 500).trim();
  if (!name || !EMAIL.test(email)) return res.status(400).json({ error: 'Name and a valid email are required.' });

  const a = await availability();
  if (a.mode === 'demo') return res.status(200).json({ mode: 'demo' });

  const lead = { name, email, note, page: String(b.page || ''), live: a.live, at: new Date().toISOString() };
  await post(env('LEAD_WEBHOOK_URL'), lead);

  if (!a.live) return res.status(200).json({ mode: 'live', live: false, book: a.book });

  // Hold the room for this visitor so the next one sees the booking button instead of walking into the call.
  try { await lockCall(name); } catch (e) { /* still connect them */ }
  await post(env('SLACK_WEBHOOK_URL'), {
    text: `:rotating_light: Live call: ${name} (${email}) is joining your room now from ${lead.page || 'the site'}.` +
      (note ? `\n> ${note}` : '') + `\nRoom: ${env('LIVE_ROOM_URL')}\nYou're marked on a call for ${env('LIVE_CALL_LOCK_MIN', '30')} minutes. Free again sooner? /live free`
  });
  res.status(200).json({ mode: 'live', live: true, room: env('LIVE_ROOM_URL'), book: a.book });
};
