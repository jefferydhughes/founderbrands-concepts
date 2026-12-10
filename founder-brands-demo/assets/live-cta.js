// Live-call CTA: "Talk to Collin now" when he's free, "Book a call with Collin" when he isn't.
// Availability comes from /api/availability (Calendly busy times + live hours + kill switch).
// Collin decides when he's live, from /live/ or the /live Slack command; the server adds his calendar and an in-call lock.
// With no backend configured (local file, or no KV store) it runs in demo mode. The demo state is shared with
// the /live/ page through localStorage, so flipping the switch there changes this page within a second.
// ?live=0 / ?live=1 force a state, and a small switch in the corner flips it too.
(function () {
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var BOOK = 'https://calendly.com/collin-founderbrands/founderbrands-discovery-call';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var S = { mode: 'demo', live: false, reason: 'busy', book: BOOK };   // start safe: never promise a live call before we've checked
  var panel = document.querySelector('[data-live-panel]');
  var timer = null;

  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var OFFLINE_LINE = {
    away: "Collin's away from his desk right now.",
    incall: "Collin's on a call with another founder right now.",
    busy: "Collin's on a client call right now.",
    hours: "Collin's offline for the day.",
    switch: "Collin's heads-down right now.",
    error: "Collin's not taking live calls right now."
  };

  function render() {
    var live = S.live;
    document.documentElement.classList.toggle('is-live', live);
    qa('[data-live-cta]').forEach(function (a) {
      a.textContent = live ? 'Talk to Collin now' : 'Book a call with Collin';
      a.classList.toggle('btn-live', live);
      a.setAttribute('href', live ? '#offer' : S.book);
      if (live) { a.removeAttribute('target'); a.removeAttribute('rel'); }
      else { a.target = '_blank'; a.rel = 'noopener'; }
    });
    qa('[data-live-note]').forEach(function (n) {
      n.textContent = live ? "He's at his desk. One click and you're on a call with him." : (OFFLINE_LINE[S.reason] || OFFLINE_LINE.busy) + ' Grab a 30-minute slot.';
    });
    qa('[data-live-dot]').forEach(function (d) { d.hidden = !live; });
    if (!panel) return;
    if (panel.dataset.state === 'connecting') return;       // don't yank the screen out from under someone mid-call
    panel.dataset.state = live ? 'live' : 'offline';
    var off = q('[data-offline-line]', panel);
    if (off) off.textContent = OFFLINE_LINE[S.reason] || OFFLINE_LINE.busy;
    qa('[data-book-link]', panel).forEach(function (l) { l.href = S.book; });
    var sw = q('[data-demo-switch]');
    if (sw) qa('button', sw).forEach(function (b) { b.setAttribute('aria-pressed', String((b.dataset.set === 'on') === live)); });
  }

  function check() {
    var ctl = 'AbortController' in window ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 3000);
    return fetch('/api/availability', { cache: 'no-store', signal: ctl && ctl.signal })
      .then(function (r) { return r.ok ? r.json() : { mode: 'demo' }; })
      .catch(function () { return { mode: 'demo' }; })
      .then(function (a) {
        clearTimeout(t);
        if (a.mode === 'live') { S.mode = 'live'; S.live = !!a.live; S.reason = a.reason || 'busy'; S.book = a.book || BOOK; }
        else { S.mode = 'demo'; startDemo(); }
        render();
      });
  }

  var DEMO_KEY = 'fbLiveDemo';
  function demoLive() {
    try {
      var d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
      if (!d) return true;                                   // demo starts online until the switch says otherwise
      return d.until > Date.now();
    } catch (e) { return true; }
  }

  var demoStarted = false;
  function startDemo() {
    if (demoStarted) return;
    demoStarted = true;
    var forced = new URLSearchParams(location.search).get('live');
    S.live = forced ? forced !== '0' : demoLive();
    S.reason = 'away';
    addEventListener('storage', function (e) {
      if (e.key !== DEMO_KEY) return;
      S.live = demoLive();
      if (!S.live && panel && panel.dataset.state === 'connecting') reset();
      render();
    });
    setInterval(function () { if (!forced && S.live && !demoLive()) { S.live = false; render(); } }, 15000);
    var sw = document.createElement('div');
    sw.className = 'demo-switch';
    sw.setAttribute('data-demo-switch', '');
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', 'Demo: preview Collin as online or offline');
    sw.innerHTML = '<span>Demo</span><button type="button" data-set="on">Collin live</button><button type="button" data-set="off">Collin away</button><a href="../live/" target="_blank" rel="noopener">Open his switch</a>';
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      S.live = b.dataset.set === 'on';
      try { if (S.live) localStorage.setItem(DEMO_KEY, JSON.stringify({ until: Date.now() + 3600e3 })); else localStorage.setItem(DEMO_KEY, JSON.stringify({ until: 0 })); } catch (err) {}
      if (panel && panel.dataset.state === 'connecting') reset();
      render();
    });
    document.body.appendChild(sw);
  }

  // Hero and bar CTAs: when live, take people to the panel and put the cursor in the name field.
  qa('[data-live-cta]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (!S.live) return;                                   // offline: the link opens Calendly in a new tab
      e.preventDefault();
      var t = document.getElementById('offer');
      t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      var f = q('input', t);
      if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, reduce ? 0 : 450);
    });
  });

  function reset() {
    clearInterval(timer);
    if (panel) panel.dataset.state = S.live ? 'live' : 'offline';
  }

  function countdown(sec) {
    var out = q('[data-countdown]', panel);
    clearInterval(timer);
    var t0 = Date.now();
    function tick() {
      var left = Math.max(0, sec - Math.floor((Date.now() - t0) / 1000));
      out.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      if (!left) { clearInterval(timer); panel.classList.add('waited'); }
    }
    tick(); timer = setInterval(tick, 1000);
  }

  var form = panel && q('form', panel);
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    var status = q('[data-form-status]', form);
    var name = form.elements.name.value.trim(), email = form.elements.email.value.trim();
    var msg = !name ? 'Add your name so Collin knows who he is talking to.' : !EMAIL.test(email) ? 'Enter a work email in case the call drops.' : '';
    if (msg) { status.textContent = msg; status.hidden = false; (name ? form.elements.email : form.elements.name).focus(); return; }
    status.hidden = true;
    var data = { name: name, email: email, note: form.elements.note.value.trim(), page: location.pathname };
    if (window.fbq) window.fbq('track', 'Lead', { content_name: 'live-call' });
    q('[data-who]', panel).textContent = name.split(' ')[0];

    if (S.mode === 'demo') { connected(null); return; }

    // Open the tab inside the click so popup blockers allow it, then point it at the room.
    var w = window.open('', '_blank');
    fetch('/api/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r.live && r.room) { if (w) w.location.href = r.room; connected(r.room); }
        else { if (w) w.close(); S.live = false; S.reason = 'busy'; S.book = r.book || S.book; render(); }
      })
      .catch(function () { if (w) w.close(); status.textContent = "Couldn't reach Collin's line. Book a slot below and he'll see you then."; status.hidden = false; });
  });

  function connected(room) {
    panel.dataset.state = 'connecting';
    panel.classList.remove('waited');
    var join = q('[data-room-link]', panel);
    if (room) { join.href = room; join.hidden = false; } else { join.hidden = true; }
    q('[data-demo-note]', panel).hidden = S.mode !== 'demo';
    var focus = q('[data-connecting-head]', panel);
    if (focus) focus.focus();
    countdown(120);
  }

  var back = panel && q('[data-back]', panel);
  if (back) back.addEventListener('click', function () { reset(); render(); });

  render();
  check();
  setInterval(function () { if (S.mode === 'live') check(); }, 60000);
})();
