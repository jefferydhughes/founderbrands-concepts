// Collin's presence switch.
//
// From the /live/ page (JSON, needs LIVE_ADMIN_KEY):
//   GET  /api/presence?key=...                         -> current state
//   POST /api/presence { key, action: "on", minutes }  -> live for N minutes (auto-expires)
//   POST /api/presence { key, action: "off" }          -> offline now
//   POST /api/presence { key, action: "free" }         -> clear the "on a call" lock
//
// From Slack (slash command pointed at this URL, verified with SLACK_SIGNING_SECRET):
//   /live on 60    /live off    /live free    /live      (status)
const crypto = require('crypto');
const { env, kvConfig, presence, setLive, setOff, clearCall, checkKey } = require('./_live');

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1e5) reject(new Error('too large')); });
    req.on('end', () => resolve(d));
    req.on('error', reject);
  });
}

function slackOk(req, raw) {
  const secret = env('SLACK_SIGNING_SECRET');
  const ts = req.headers['x-slack-request-timestamp'];
  const sig = req.headers['x-slack-signature'];
  if (!secret || !ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const mine = 'v0=' + crypto.createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex');
  return mine.length === sig.length && crypto.timingSafeEqual(Buffer.from(mine), Buffer.from(sig));
}

function describe(p) {
  const t = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: env('LIVE_TZ', 'America/New_York') });
  if (!p.live) return 'You are offline. The site shows "Book a call with Collin".';
  if (p.inCall) return `You are live, but marked on a call with ${p.inCall.name} until ${t(p.inCall.until)}. Visitors see the booking button. /live free to open the line again.`;
  return `You are LIVE until ${t(p.liveUntil)}. Visitors see "Talk to Collin now".`;
}

async function act(action, minutes) {
  if (action === 'on') await setLive(minutes);
  else if (action === 'off') await setOff();
  else if (action === 'free') await clearCall();
  return presence();
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!kvConfig()) return res.status(200).json({ configured: false });
  const raw = req.method === 'POST' ? await readRaw(req) : '';
  const isSlack = (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded');

  if (isSlack) {
    if (!slackOk(req, raw)) return res.status(401).send('Not verified');
    const [cmd, n] = (new URLSearchParams(raw).get('text') || '').trim().toLowerCase().split(/\s+/);
    const action = ['on', 'off', 'free'].includes(cmd) ? cmd : null;
    const p = await act(action, n);
    return res.status(200).json({ response_type: 'ephemeral', text: describe(p) });
  }

  let body = {};
  if (raw) { try { body = JSON.parse(raw); } catch (e) { return res.status(400).json({ error: 'Bad JSON' }); } }
  const key = req.method === 'GET' ? (req.query && req.query.key) || new URL(req.url, 'http://x').searchParams.get('key') : body.key;
  if (!checkKey(key)) return res.status(401).json({ error: 'Wrong key' });
  const p = req.method === 'POST' ? await act(body.action, body.minutes) : await presence();
  res.status(200).json({ configured: true, ...p, text: describe(p) });
};
