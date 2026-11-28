// Sunny Stories tracking: Meta Pixel (for ads) + Vercel Web Analytics (traffic).
// Loaded on every page with <script src="/track.js" defer></script>.
// Paste the Pixel ID from Meta Events Manager below; until then the Pixel stays off and nothing is sent to Meta.
(function () {
  var META_PIXEL_ID = '';

  // Vercel Web Analytics (turn on in Vercel → Project → Analytics).
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  var va = document.createElement('script');
  va.defer = true; va.src = '/_vercel/insights/script.js';
  document.head.appendChild(va);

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
    window.va('event', { name: event, data: { plan: opts.plan || '' } });
  };
})();
