// Sunny Stories tracking: our own analytics (Lookout, /api/track) + the Meta Pixel (ads).
// Loaded early in <head> on every public page with <script src="/track.js"></script> (not on admin pages),
// so the Pixel starts before the page draws and ssTrack() exists before the page's own scripts run.
// Privacy: a small notice offers "No thanks"; choosing it keeps the Pixel off for this browser (ss_consent=no).
(function () {
  var META_PIXEL_ID = '2037439683599758'; // dataset "Sunny Stories", ad account 367145873

  function send(data) {
    try {
      fetch('/api/track', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    } catch (e) { /* never break the page for analytics */ }
  }
  var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  // Lookout — first-party analytics. The first page of a visit carries where it came from.
  var landing = false;
  try { landing = !sessionStorage.getItem('ss_visit'); sessionStorage.setItem('ss_visit', '1'); } catch (e) { landing = true; }
  var q = new URLSearchParams(location.search);
  send({ type: 'visit', path: location.pathname, landing: landing, ref: document.referrer, utm: q.get('utm_source') || (q.get('fbclid') ? 'facebook' : ''), campaign: q.get('utm_campaign') || '' });

  // Campaign attribution: the latest ad click's UTMs are kept (30 days) and sent with the checkout, into Stripe.
  var utm = {};
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'].forEach(function (k) { if (q.get(k)) utm[k] = q.get(k).slice(0, 200); });
  if (Object.keys(utm).length) { utm.at = Date.now(); store.set('ss_utm', JSON.stringify(utm)); }
  window.ssUtm = function () {
    try { var u = JSON.parse(store.get('ss_utm') || 'null'); return u && Date.now() - u.at < 30 * 864e5 ? u : null; } catch (e) { return null; }
  };

  // Meta Pixel — on unless this browser said "No thanks".
  function startPixel() {
    if (window.fbq || !META_PIXEL_ID) return;
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', META_PIXEL_ID);
    window.fbq('track', 'PageView');
  }
  if (store.get('ss_consent') !== 'no') startPixel();

  // The notice: shown once, small, at the bottom. OK keeps things as they are; No thanks switches the Pixel off.
  function notice() {
    if (store.get('ss_consent')) return;
    var bar = document.createElement('div');
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Cookie notice');
    bar.style.cssText = 'position:fixed;left:10px;right:10px;bottom:10px;z-index:9999;max-width:560px;margin:0 auto;background:#1a2e3a;color:#fff;border-radius:12px;padding:10px 12px;font:13px/1.4 "Plus Jakarta Sans",system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 6px 24px rgba(0,0,0,.18)';
    bar.innerHTML = '<span style="flex:1">We use cookies, including Meta’s, to see which ads bring families here. <a href="/legal#privacy" style="color:#40dbe1">Privacy</a></span>'
      + '<button data-no style="background:none;border:0;color:#cfe3ec;font:inherit;cursor:pointer;padding:6px">No thanks</button>'
      + '<button data-ok style="background:#38a2c2;border:0;color:#fff;font:inherit;font-weight:600;border-radius:8px;padding:7px 14px;cursor:pointer">OK</button>';
    bar.querySelector('[data-ok]').onclick = function () { store.set('ss_consent', 'yes'); bar.remove(); };
    bar.querySelector('[data-no]').onclick = function () { store.set('ss_consent', 'no'); if (window.fbq) window.fbq('consent', 'revoke'); bar.remove(); };
    document.body.appendChild(bar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', notice); else notice();

  var PLAN_VALUE = { single: 2.99, bundle: 25, subscription: 9.99, year_gift: 99, year_art: 20 };
  var PRODUCT = { single: 'single story', bundle: 'collection', subscription: 'passport', year_gift: 'a year across australia', year_art: 'illustrations' };

  // ssTrack('Purchase', { plan: 'single', id: 'cs_...', value: 2.99 }) — Meta (if on) + Lookout.
  // An `id` makes the event fire once only (and is the Meta event ID, matching the server-side Conversions API event).
  window.ssTrack = function (event, opts) {
    opts = opts || {};
    if (opts.id) {
      var key = 'ss_tracked_' + event + '_' + opts.id;
      if (store.get(key)) return;
      store.set(key, '1');
    }
    var params = {};
    if (opts.plan) {
      params.content_name = PRODUCT[opts.plan] || opts.plan; params.content_type = 'product';
      params.value = typeof opts.value === 'number' ? opts.value : (PLAN_VALUE[opts.plan] || 0); params.currency = 'AUD';
    }
    if (window.fbq) {
      if (event === 'Subscribe') params.predicted_ltv = 9.99 * 6;
      window.fbq('track', event, params, opts.id ? { eventID: opts.id } : undefined);
    }
    // Lookout counts a Passport sign-up once, as its Purchase (Subscribe goes to Meta only).
    if (event !== 'Subscribe') send({ type: event, path: location.pathname, plan: opts.plan || '' });
  };
})();
