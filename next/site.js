// Sunny Stories (2027 site): age tabs on the learning layer, the Monday sign-up, and the map's entrance.
document.documentElement.classList.add('js');

// Age bands: a real tab list (arrow keys move between them).
document.querySelectorAll('.ages').forEach(function (list) {
  var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
  function pick(t) {
    tabs.forEach(function (x) {
      var on = x === t;
      x.setAttribute('aria-selected', on);
      x.tabIndex = on ? 0 : -1;
      document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { pick(t); });
    t.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      pick(n); n.focus();
    });
  });
});

// Sign-up: stays on the page and says what happened.
document.querySelectorAll('form.signup').forEach(function (f) {
  var note = f.querySelector('.note'), btn = f.querySelector('button'), input = f.querySelector('input[type=email]');
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      note.textContent = 'Check the email address, then try again.'; note.className = 'note err'; input.focus(); return;
    }
    btn.disabled = true; btn.textContent = 'Adding you';
    var hs = f.querySelector('[name=homeschool]');
    fetch('/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, homeschool: !!(hs && (hs.type === 'checkbox' ? hs.checked : hs.value === 'on')), website: f.querySelector('.hp').value, page: location.pathname }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d; }); })
      .then(function () {
        note.textContent = "You're on the list. The first place arrives Monday 4 January."; note.className = 'note ok';
        btn.textContent = 'Added'; input.value = '';
        if (window.ssTrack) window.ssTrack('Lead', { content_name: 'season1_signup' });
      })
      .catch(function (err) { note.textContent = err.message + '. Try again in a moment.'; note.className = 'note err'; btn.disabled = false; btn.textContent = "Send me Monday's place"; });
  });
});

// The Gran's Van Song: swap the poster for the player on tap (youtube-nocookie, made-for-kids video)
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a.yt[data-yt]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  var f = document.createElement('iframe');
  f.src = 'https://www.youtube-nocookie.com/embed/' + a.getAttribute('data-yt') + '?autoplay=1&rel=0&playsinline=1';
  f.title = "The Gran's Van Song"; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
  var box = document.createElement('div'); box.className = 'yt'; box.appendChild(f);
  a.replaceWith(box); f.focus();
});
