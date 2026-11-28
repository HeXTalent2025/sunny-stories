// Sunny Stories tracking: our own analytics (Lookout, /api/track) + Meta Pixel (for ads).
// Loaded on every page with <script src="/track.js" defer></script>.
// Paste the Pixel ID from Meta Events Manager below; until then the Pixel stays off and nothing is sent to Meta.
(function () {
  var META_PIXEL_ID = '';

  // Lookout — first-party analytics. The first page of a visit carries where it came from.
  function send(data) {
    try {
      fetch('/api/track', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    } catch (e) { /* never break the page for analytics */ }
  }
  var landing = false;
  try { landing = !sessionStorage.getItem('ss_visit'); sessionStorage.setItem('ss_visit', '1'); } catch (e) { landing = true; }
  var q = new URLSearchParams(location.search);
  send({ type: 'visit', path: location.pathname, landing: landing, ref: document.referrer, utm: q.get('utm_source') || (q.get('fbclid') ? 'facebook' : ''), campaign: q.get('utm_campaign') || '' });

  if (META_PIXEL_ID) {
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', META_PIXEL_ID);
    window.fbq('track', 'PageView');
  }

  var PLAN_VALUE = { single: 2.99, bundle: 25, subscription: 9.99 };

  // ssTrack('Purchase', { plan: 'single', id: 'cs_...' }) — sends to Meta (if on) and Vercel.
  // An `id` makes the event fire once only, even if the page is reloaded.
  window.ssTrack = function (event, opts) {
    opts = opts || {};
    try {
      if (opts.id) {
        var key = 'ss_tracked_' + event + '_' + opts.id;
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, '1');
      }
    } catch (e) { /* storage blocked: still track */ }
    var params = {};
    if (opts.plan) { params.content_name = opts.plan; params.value = PLAN_VALUE[opts.plan] || 0; params.currency = 'AUD'; }
    if (window.fbq) {
      if (event === 'Subscribe') window.fbq('track', 'Subscribe', Object.assign({ predicted_ltv: 9.99 * 6 }, params), opts.id ? { eventID: opts.id } : undefined);
      else window.fbq('track', event, params, opts.id ? { eventID: opts.id } : undefined);
    }
    send({ type: event, path: location.pathname, plan: opts.plan || '' });
  };
})();
