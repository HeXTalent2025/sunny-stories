// The admin's one way around (Dec 2026): the same bar on every admin page, and one sign-in that sticks on this device.
// Load it in <head> before the page's own script: <script src="/admin-shell.js"></script>
(() => {
  // One sign-in per device: pages read sessionStorage 'ss_admin'; keep a copy in localStorage so a new tab is already signed in.
  try {
    const saved = localStorage.getItem('ss_admin');
    if (saved && !sessionStorage.getItem('ss_admin')) sessionStorage.setItem('ss_admin', saved);
    const set = sessionStorage.setItem.bind(sessionStorage);
    sessionStorage.setItem = (k, v) => { set(k, v); if (k === 'ss_admin') try { localStorage.setItem('ss_admin', v); } catch {} };
  } catch {}

  const SECTIONS = [
    { id: 'today', label: 'Today', href: '/admin', paths: ['/admin'], icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>' },
    { id: 'episodes', label: 'Episodes', href: '/episodes', paths: ['/episodes', '/episode'], icon: '<rect x="2.5" y="5" width="19" height="13" rx="3"/><path d="M10 9l5 2.5-5 2.5z" fill="currentColor"/><path d="M8 21h8"/>' },
    { id: 'content', label: 'Content', href: '/content', paths: ['/content'], icon: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>' },
    { id: 'follow', label: 'Follow', href: '/follow', paths: ['/follow'], icon: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M19 8v6M16 11h6"/>' },
    { id: 'numbers', label: 'Numbers', href: '/lookout', paths: ['/lookout', '/costs', '/emails', '/numbers'], icon: '<path d="M4 20V11M10 20V5M16 20v-7M22 20H2"/>',
      sub: [['/lookout', 'Visitors'], ['/emails', 'Emails'], ['/costs', 'Costs']] },
    { id: 'studio', label: 'Studio', href: '/studio', paths: ['/studio', '/cast', '/voice-lab'], icon: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.6 1.2-2.4 2.6-2.4H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="11" cy="7" r="1.2" fill="currentColor"/><circle cx="16" cy="8.5" r="1.2" fill="currentColor"/>',
      sub: [['/studio', 'Studio'], ['/cast', 'Cast'], ['/voice-lab', 'Voices']] },
  ];
  const path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/admin';
  const here = SECTIONS.find((s) => s.paths.includes(path)) || SECTIONS[0];

  const css = `
  .sx-bar { position:fixed; left:0; right:0; bottom:0; z-index:50; background:rgba(255,255,255,.94); -webkit-backdrop-filter:saturate(1.4) blur(14px); backdrop-filter:saturate(1.4) blur(14px);
    border-top:1px solid rgba(48,108,164,.12); padding:6px 6px max(6px, env(safe-area-inset-bottom)); font-family:'Plus Jakarta Sans',system-ui,sans-serif; }
  .sx-bar ul { list-style:none; margin:0 auto; padding:0; max-width:620px; display:grid; grid-template-columns:repeat(6,1fr); }
  .sx-bar a { display:flex; flex-direction:column; align-items:center; gap:2px; padding:6px 0 4px; border-radius:12px; color:#6b7f8c; text-decoration:none; font-size:.66rem; font-weight:600; letter-spacing:.01em; }
  .sx-bar svg { width:23px; height:23px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
  .sx-bar a[aria-current="page"] { color:#306ca4; }
  .sx-bar a[aria-current="page"] svg { stroke-width:2.1; }
  .sx-bar a[aria-current="page"]::after { content:''; width:5px; height:5px; border-radius:50%; background:#f2b33d; margin-top:1px; }
  .sx-bar a:not([aria-current="page"])::after { content:''; height:6px; }
  .sx-bar a:focus-visible { outline:2px solid #38a2c2; outline-offset:-2px; }
  .sx-sub { display:flex; gap:6px; justify-content:center; padding:10px 12px 2px; font-family:'Plus Jakarta Sans',system-ui,sans-serif; }
  .sx-sub a { font-size:.8rem; font-weight:600; color:#4a6070; text-decoration:none; padding:6px 12px; border-radius:999px; background:#fff; box-shadow:inset 0 0 0 1px rgba(48,108,164,.14); }
  .sx-sub a[aria-current="page"] { background:#306ca4; color:#fff; box-shadow:none; }
  body { padding-bottom:calc(74px + env(safe-area-inset-bottom)) !important; }
  @media (min-width:900px) {
    .sx-bar { top:0; bottom:0; right:auto; width:84px; border-top:0; border-right:1px solid rgba(48,108,164,.12); padding:18px 6px; }
    .sx-bar ul { grid-template-columns:1fr; gap:6px; }
    .sx-bar a { padding:10px 0; font-size:.7rem; }
    .sx-bar a:hover { background:#eef6fa; }
    body { padding-bottom:0 !important; padding-left:84px !important; }
  }
  @media print { .sx-bar, .sx-sub { display:none; } }`;

  function mount() {
    if (document.querySelector('.sx-bar')) return;
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const nav = document.createElement('nav'); nav.className = 'sx-bar'; nav.setAttribute('aria-label', 'Admin');
    nav.innerHTML = `<ul>${SECTIONS.map((s) => `<li><a href="${s.href}"${s === here ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${s.icon}</svg>${s.label}</a></li>`).join('')}</ul>`;
    document.body.appendChild(nav);
    if (here.sub) {
      const sub = document.createElement('nav'); sub.className = 'sx-sub'; sub.setAttribute('aria-label', here.label);
      sub.innerHTML = here.sub.map(([h, l]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}>${l}</a>`).join('');
      document.body.prepend(sub);
    }
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  window.adminSignOut = () => { try { localStorage.removeItem('ss_admin'); sessionStorage.removeItem('ss_admin'); } catch {} location.href = '/admin'; };
})();
