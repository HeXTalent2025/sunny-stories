# Builds the Sunny Stories site (served at the root since 22 Dec 2026; files live in next/) from _season.json.
# Places stay locked until their Monday: before then the site shows only the number, the state and the date.
# Names, ideas and facts of locked places never reach a public file (next/_* is kept off the site by .vercelignore).
# A GitHub Action rebuilds every Monday morning so the week's place unlocks. SS_TODAY=YYYY-MM-DD overrides the date.
# Run from this folder: python3 _build.py   (writes index.html, season.html, homeschool.html, place/*.html)
# Pages are static HTML: no framework, one shared site.css and site.js.
import json, math, datetime, html, os

HERE = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(HERE, '_season.json')))
TODAY = os.environ.get('SS_TODAY') or (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=10)).date().isoformat()
def open_(s): return s['date'] <= TODAY          # unlocked: the place, its page and its learning layer
def known(s): return open_(s) or s['n'] == 1     # named: unlocked places, plus where the season starts
STATE_NAME = {'QLD': 'Queensland', 'NT': 'the Northern Territory', 'WA': 'Western Australia', 'SA': 'South Australia', 'VIC': 'Victoria', 'TAS': 'Tasmania', 'NSW': 'New South Wales', 'ACT': 'the ACT'}
AUS = json.load(open(os.path.join(HERE, '_aus.json')))
E = html.escape

# ---------- the map: real coastline (Natural Earth), the season's route, one dot per place ----------
K = 9.4; C = math.cos(math.radians(26)); X0 = 112.6; Y0 = -10.0; OX = 14; OY = 10
def P(lon, lat): return (OX + (lon - X0) * K * C, OY + (Y0 - lat) * K)
W, H = 486, 340

def rdp(pts, eps):
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy) or 1e-9
    dmax, idx = 0, 0
    for i in range(1, len(pts) - 1):
        d = abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L
        if d > dmax: dmax, idx = d, i
    if dmax > eps: return rdp(pts[:idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [pts[0], pts[-1]]

def coast():
    out = []
    for poly in AUS['features'][0]['geometry']['coordinates']:
        ring = [c for c in poly[0]]
        if not all(112 < c[0] < 160 and -45 < c[1] < -9 for c in ring): continue
        full = [P(*c) for c in ring]; h = len(full) // 2
        pts = rdp(full[:h + 1], 0.35)[:-1] + rdp(full[h:], 0.35)  # a closed ring is simplified in two halves
        if len(pts) < 5: continue
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        if (max(xs) - min(xs)) * (max(ys) - min(ys)) < 4: continue  # specks
        out.append('M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z')
    return out

def route():
    # each leg is a gentle arc, like a line drawn on a travel map; longer hops arc more
    R = [P(s['lon'], s['lat']) for s in S]
    d = f'M{R[0][0]:.1f} {R[0][1]:.1f}'
    for i in range(len(R) - 1):
        (x1, y1), (x2, y2) = R[i], R[i + 1]
        dist = math.hypot(x2 - x1, y2 - y1)
        if dist < 0.5: continue
        bend = min(0.22, 0.06 + dist / 900)
        cx = (x1 + x2) / 2 - (y2 - y1) * bend; cy = (y1 + y2) / 2 + (x2 - x1) * bend
        d += f' Q{cx:.1f} {cy:.1f} {x2:.1f} {y2:.1f}'
    return d

def locator(s):
    x, y = P(s['lon'], s['lat'])
    return f'''<svg class="map locator" viewBox="0 0 {W} {H}" role="img" aria-label="Map of Australia showing where {E(s['name'])} is">
  <g class="land">{''.join(f'<path d="{p}"/>' for p in coast())}</g>
  <circle class="here-ring" cx="{x:.1f}" cy="{y:.1f}" r="11"/><circle class="here" cx="{x:.1f}" cy="{y:.1f}" r="5"/>
</svg>'''

def map_svg(label='Map of Australia with the 52 places of Season 1 joined in a loop from Mooloolaba'):
    dots = []
    seen = set()
    sx, sy = P(S[0]['lon'], S[0]['lat'])
    for s in S:
        x, y = P(s['lon'], s['lat'])
        key = (round(x), round(y))
        if key in seen: continue
        seen.add(key)
        first = ' class="dot first"' if s['n'] == 1 else ' class="dot"'
        dots.append(f'<circle{first} cx="{x:.1f}" cy="{y:.1f}" r="{4.2 if s["n"] == 1 else 2.6}" style="--i:{s["n"]}"><title>{s["n"]}. {E(s["name"]) if known(s) else "Unlocks " + when(s["date"])}</title></circle>')
    return f'''<svg class="map" viewBox="0 0 {W} {H}" role="img" aria-label="{E(label)}">
  <g class="land">{''.join(f'<path d="{p}"/>' for p in coast())}</g>
  <path class="route" d="{route()}" pathLength="1"/>
  <g>{''.join(dots)}</g>
  <g class="start-label" transform="translate({sx:.1f} {sy:.1f})"><path d="M6 -4 L22 -16"/><text x="26" y="-22">Starts here</text><text class="sub" x="26" y="-9">Monday 4 January</text></g>
</svg>'''

# ---------- passport stamps: one per place, drawn, never a photo ----------
STATE = {'QLD': '#ffeebb', 'NT': '#ffbbce', 'WA': '#d9bbff', 'SA': '#ffd9c2', 'VIC': '#bbdeff', 'TAS': '#daffbb', 'NSW': '#c6f2f4', 'ACT': '#c6f2f4'}
INK = {'QLD': '#7a5a00', 'NT': '#9b2c4b', 'WA': '#5a3596', 'SA': '#9a4422', 'VIC': '#235b8f', 'TAS': '#3e6a1d', 'NSW': '#1f6b70', 'ACT': '#1f6b70'}
ICON = {  # simple stroke drawings, 24-unit box
    'coast': 'M2 14c3-3 6-3 9 0s6 3 9 0 M2 19c3-3 6-3 9 0s6 3 9 0 M17 4a3 3 0 1 1 0 6',
    'reef': 'M4 21c1-5 1-9-1-13 M4 13c3-1 4-4 4-7 M12 21c0-5 2-8 5-10 M14 15c2 0 4-1 5-3 M20 21c-1-3 0-6 2-8',
    'island': 'M2 17c3-2 6-2 9 0s6 2 9 0 M7 15c0-4 2-7 5-7s5 3 5 7',
    'forest': 'M12 3c5 4 7 9 3 14H9C5 12 7 7 12 3z M12 7v14',
    'mountain': 'M2 20l7-12 4 6 3-4 6 10z M9 8l2 3',
    'desert': 'M2 19c4-4 8-5 12-3s6 1 8-1 M12 9a3 3 0 1 0 0-0.1 M12 3v2 M6 6l1.4 1.4 M18 6l-1.4 1.4',
    'wetland': 'M3 20h18 M7 20V9 M7 9c-2 0-3-2-3-3 M12 20V6 M12 6c2 0 3-2 3-3 M17 20v-8 M17 12c2 0 3-1 3-3',
    'wildlife': 'M7 10a2 2 0 1 0 0-.1 M12 7a2 2 0 1 0 0-.1 M17 10a2 2 0 1 0 0-.1 M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 3s-4-1-4-3z',
    'landmark': 'M3 20h18 M5 20v-6c0-4 3-7 7-7s7 3 7 7v6 M9 20v-5 M15 20v-5',
    'science': 'M4 18c4-1 7-4 8-8 M12 10l6-6 M7 7c3 0 6 3 6 6 M4 21h8',
    'history': 'M12 21a8 8 0 1 1 8-8 M12 17a4 4 0 1 1 4-4 M12 13h0',
}

def stamp(s, size=96, cls='stamp'):
    st = s['state']; bg = STATE[st]; ink = INK[st]; n = s['n']
    rot = ((n * 37) % 11) - 5
    locked = not known(s)
    name = ('Mystery place, ' + st) if locked else s['name'].split(' (')[0]
    if len(name) > 22: name = name[:21].rstrip() + '…'
    pid = f's{n}-{cls}'
    mark = (f'<text x="60" y="58" text-anchor="middle" font-family="Fraunces, serif" font-size="26" font-weight="600" fill="{ink}">?</text>' if locked
            else f'<g transform="translate(48 38)" fill="none" stroke="{ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="{ICON[s["theme"]]}"/></g>')
    return f'''<svg class="{cls}" viewBox="0 0 120 120" width="{size}" height="{size}" style="--r:{rot}deg" aria-hidden="true">
  <circle cx="60" cy="60" r="56" fill="{bg}"/>
  <circle cx="60" cy="60" r="53" fill="none" stroke="{ink}" stroke-width="1.4" stroke-dasharray="2 3"/>
  <circle cx="60" cy="60" r="34" fill="none" stroke="{ink}" stroke-width="1.4"/>
  <path id="{pid}" d="M60 60 m-43 0 a43 43 0 1 1 86 0 a43 43 0 1 1 -86 0" fill="none"/>
  <text font-family="Plus Jakarta Sans, sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2" fill="{ink}"><textPath href="#{pid}" startOffset="50%" text-anchor="middle">{E(name.upper())}</textPath></text>
  {mark}
  <text x="60" y="79" text-anchor="middle" font-family="Fraunces, serif" font-size="15" font-weight="600" fill="{ink}">{n}</text>
</svg>'''

def when(d, long=False):
    t = datetime.date.fromisoformat(d)
    return t.strftime('%A %-d %B %Y' if long else '%-d %b')

# ---------- shared page frame ----------
def page(path, title, desc, body, active=''):
    nav = [('/season', 'Season 1', 'season'), ('/homeschool', 'Homeschool', 'homeschool')]
    links = ''.join(f'<a href="{h}"{" aria-current=\"page\"" if k == active else ""}>{t}</a>' for h, t, k in nav)
    return f'''<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="https://sunnystories.co{path}">
<meta property="og:title" content="{E(title)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:image" content="https://sunnystories.co/og-season.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Gran, Ruby and Sam beside Gran's van on the beach, in cut paper. Learn Australia, one place at a time.">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#f5fbfd">
<link rel="icon" type="image/svg+xml" href="/logo.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,400..650,100&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/next/site.css">
<script>document.documentElement.classList.add('js')</script>
<script src="/track.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="mark" href="/" aria-label="Sunny Stories home"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="13" r="6"/><path d="M3 23c4-3 9-3 13 0s9 3 13 0"/></svg><span>Sunny Stories</span></a>
  <nav aria-label="Main">{links}<a class="btn small" href="#join">Get Monday's place</a></nav>
</header>
<main id="main">
{body}
</main>
<footer class="foot">
  <div class="wrap">
    <p class="foot-mark">Sunny Stories</p>
    <p>Made on the Sunshine Coast, on Kabi Kabi and Jinibara Country.</p>
    <ul class="foot-social" role="list" aria-label="Sunny Stories elsewhere">
      <li><a href="{IG}" rel="noopener" aria-label="Instagram, @sunnystoriesco">{SOCIAL['ig']}</a></li>
      <li><a href="{YT_SUB}" rel="noopener" aria-label="YouTube, Gran's Van">{SOCIAL['yt']}</a></li>
      <li><a href="{FB}" rel="noopener" aria-label="Facebook, Sunny Stories">{SOCIAL['fb']}</a></li>
    </ul>
    <p><a href="/season">Season 1</a> <a href="/homeschool">Homeschool</a> <a href="/about">Meet the creator</a> <a href="https://www.youtube.com/@GransVan" rel="noopener">Gran's Van on YouTube</a> <a href="/legal">Privacy and terms</a></p>
  </div>
</footer>
<div class="follow-bar" aria-label="Follow the journey" hidden>
  <a class="fb-ig" href="{IG}" rel="noopener">{SOCIAL['ig']}<span>Follow</span></a>
  <a class="fb-yt" href="{YT_SUB}" rel="noopener">{SOCIAL['yt']}<span>Subscribe</span></a>
</div>
<script src="/next/site.js" defer></script>
</body>
</html>
'''

def join(id_='join', heading='Get each new place on Monday', note='One email a week. Leave whenever you like.', homeschool=False):
    hs = '' if homeschool else '<label class="check"><input type="checkbox" name="homeschool"> We homeschool</label>'
    hidden = '<input type="hidden" name="homeschool" value="on">' if homeschool else ''
    return f'''<section class="join" id="{id_}" aria-labelledby="{id_}-h">
  <div class="wrap join-in">
    <h2 id="{id_}-h">{heading}</h2>
    <form class="signup" novalidate>
      <label class="sr" for="{id_}-email">Email address</label>
      <div class="field"><input id="{id_}-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required><button class="btn" type="submit">Send me Monday's place</button></div>
      {hs}{hidden}
      <input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="note" role="status" aria-live="polite">{note}</p>
    </form>
  </div>
</section>'''

# ---------- FOLLOW THE JOURNEY (Muse's brief, 26 Dec 2026: turn visitors and subscribers into followers; a plain invitation, no bait) ----------
IG = 'https://www.instagram.com/sunnystoriesco/'
FB = 'https://www.facebook.com/sunnystoriesco'
YT_SUB = 'https://www.youtube.com/@GransVan?sub_confirmation=1'
SOCIAL = {
  'ig': '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.1" class="dot"/></svg>',
  'fb': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8.5h2.5V5H14c-2.2 0-3.5 1.5-3.5 3.7V11H8v3.4h2.5V21H14v-6.6h2.4L17 11h-3V9.2c0-.4.3-.7.7-.7z" class="fill"/></svg>',
  'yt': '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" class="fill"/></svg>',
}
def follow_links(cls='follow-links'):
    return f'''<ul class="{cls}" role="list">
      <li><a class="fl fl-ig" href="{IG}" rel="noopener">{SOCIAL['ig']}<span>Follow on Instagram</span></a></li>
      <li><a class="fl fl-yt" href="{YT_SUB}" rel="noopener">{SOCIAL['yt']}<span>Subscribe on YouTube</span></a></li>
      <li><a class="fl fl-fb" href="{FB}" rel="noopener">{SOCIAL['fb']}<span>Follow on Facebook</span></a></li>
    </ul>'''

def follow_block(heading, sub=''):
    return f'''<section class="follow" aria-labelledby="follow-h">
  <div class="wrap follow-in">
    <div><h2 id="follow-h">{heading}</h2>{f'<p>{sub}</p>' if sub else ''}</div>
    {follow_links()}
  </div>
</section>'''

# ---------- learning layer (verified facts only; one place filled so far) ----------
REEF = {  # every line below is on the GBRMPA reef facts page
  'young': {
    'facts': ["The Reef is made of about 3,000 coral reefs.",
              "It stretches about 2,300 km along Queensland. That's longer than the drive from Brisbane to Cairns.",
              "More than 1,600 kinds of fish live in the Marine Park."],
    'dyk': "Six different kinds of sea turtle live on the Reef.",
    'talk': "If you could be one reef animal for a day, which would you be, and why?"},
  'older': {
    'facts': ["The Marine Park holds some 3,000 coral reefs, 600 continental islands and 300 coral cays.",
              "It runs about 2,300 km down the Queensland coast, and it's a World Heritage Area.",
              "Scientists count 1,625 types of fish in the Marine Park."],
    'dyk': "Coral reefs make up only about 7% of the Marine Park. So what fills the rest? Find out together.",
    'talk': "Why do you think so many animals choose to live on a reef?"},
  'country': "The Reef is Sea Country for more than 70 Traditional Owner groups.",
  'sources': [('the Great Barrier Reef Marine Park Authority', 'https://www2.gbrmpa.gov.au/learn/reef-facts')],
}

MOOLOOLABA = {  # every line below is on one of the Sunshine Coast Council heritage pages listed in sources
  'young': {
    'facts': ["Mooloolaba sits where the Mooloolah River meets the sea.",
              "Its name may come from 'mulu', a word for snapper fish, or 'mullu', which means red-bellied black snake.",
              "Lots of little shellfish called pipis, or eugarie, live in the sand around The Spit."],
    'dyk': "Before it was called Mooloolaba, this place was called Mooloolah Heads.",
    'talk': "If you named a beach after an animal that lives there, which animal would you choose?"},
  'older': {
    'facts': ["In 1861 Lieutenant Heath surveyed the mouth of the Mooloolah River and its harbour.",
              "From 1870 to 1884 Mooloolah Heads was the way into the Maroochy district: a port sheltered by the headland at Point Cartwright.",
              "The name Mooloolaba was adopted when the first blocks of land were sold here, on 1 January 1921."],
    'dyk': "The Spit formed across the river mouth on a bar of sandstone, later covered by 'coffee rock': squashed plant matter and sand.",
    'talk': "Why would a rocky headland like Point Cartwright make a river mouth a safer place for boats?"},
  'country': "Mooloolaba is Kabi Kabi Country. The Murulla people of Jhdungah Country, within the Kabi Kabi Nation, are saltwater people: shellfish eaters, canoe makers and people of the fishing nets. The Kabi Kabi had a permanent camp at Point Cartwright, and large shell middens have been found at The Spit.",
  'sources': [('Sunshine Coast Council: Mooloolaba town history', 'https://heritage.sunshinecoast.qld.gov.au/museums-and-places/town-histories/mooloolaba'),
              ('Mooloolaba Spit Heritage Trail: natural history', 'https://heritage.sunshinecoast.qld.gov.au/museums-and-places/walks/mooloolaba-spit-heritage-trail/natural-history'),
              ('Mooloolaba Spit Heritage Trail: Jhdungah Country', 'https://heritage.sunshinecoast.qld.gov.au/museums-and-places/walks/mooloolaba-spit-heritage-trail/jhdungah-country')],
}

def layer(L, s):
    def band(k, label, hidden):
        b = L[k]
        facts = ''.join(f'<li>{E(f)}</li>' for f in b['facts'])
        return f'''<div class="band" id="band-{k}" role="tabpanel" aria-labelledby="tab-{k}"{" hidden" if hidden else ""}>
      <ol class="facts">{facts}</ol>
      <div class="dyk"><h3>Did you know?</h3><p>{E(b['dyk'])}</p></div>
      <div class="talk"><h3>Talk about it together</h3><p>{E(b['talk'])}</p></div>
    </div>'''
    src = ', '.join(f'<a href="{u}" rel="noopener">{E(t)}</a>' for t, u in L['sources'])
    return f'''<section class="layer" aria-labelledby="layer-h">
  <div class="layer-head">
    <h2 id="layer-h">Learn the place</h2>
    <div class="ages" role="tablist" aria-label="Choose an age">
      <button role="tab" id="tab-young" aria-selected="true" aria-controls="band-young">Ages 5 to 7</button>
      <button role="tab" id="tab-older" aria-selected="false" aria-controls="band-older" tabindex="-1">Ages 8 to 11</button>
    </div>
  </div>
  {band('young', 'Ages 5 to 7', False)}
  {band('older', 'Ages 8 to 11', True)}
  <div class="country"><h3>First Peoples</h3><p>{E(L['country'])}</p></div>
  <p class="src">Facts checked against {src}.</p>
</section>'''

PLACES = {'great-barrier-reef': REEF, 'mooloolaba': MOOLOOLABA}

# ---------- HOME ----------
SONG_ID = 'rsnQ0_A52bg'  # the Gran's Van Song on YouTube (26 Dec 2026)

def home():
    first = S[0]
    preview = ''.join(
        f'''<li><a class="pv" href="/place/{s['slug']}">{stamp(s, 112, 'stamp')}<span class="pv-name">{E(s['name'])}</span><span class="pv-date">{when(s['date'])}</span></a></li>''' if known(s)
        else f'''<li><div class="pv locked">{stamp(s, 112, 'stamp')}<span class="pv-name">Place {s['n']}, {s['state']}</span><span class="pv-date">Unlocks {when(s['date'])}</span></div></li>'''
        for s in S[:9])
    L = REEF
    # THE SONG (Jeff, 26 Dec 2026: the Gran's Van Song went up on YouTube on Boxing Day; on the home page beside the launch).
    # Click to play: our own poster until then, so the page loads nothing from YouTube until someone asks for it.
    song = f'''
<section class="song" aria-labelledby="song-h">
  <div class="wrap song-in">
    <a class="yt" href="https://www.youtube.com/watch?v={SONG_ID}" data-yt="{SONG_ID}" rel="noopener" aria-label="Play the Gran's Van Song">
      <img src="/song-poster.jpg" alt="Gran, Ruby and Sam beside Gran's van, with the words The Gran's Van Song" width="1280" height="720" loading="lazy" decoding="async"/>
      <span class="yt-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>Play the song</span>
    </a>
    <div class="song-copy">
      <h2 id="song-h">Sing along before we set off</h2>
      <p>The Gran's Van Song: Gran's hat, Ruby's notebook, Sam's binoculars and fifty-two Mondays all the way round. Learn the chorus now and you'll be singing it on the first Monday.</p>
      <a class="link" href="https://www.youtube.com/@GransVan" rel="noopener">More on Gran's Van</a>
    </div>
  </div>
</section>
'''
    body = f'''
<section class="hero">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <h1>Learn Australia, one place at a time.</h1>
      <p class="lede">Every Monday in 2027, a new place. A story your child steps into, then the facts that make it matter.</p>
      <div class="hero-follow"><p>Hit follow to take your kids all the way around Australia with us.</p>{follow_links('follow-links hero-links')}</div>
      <div class="hero-cta"><a class="btn" href="#join">Get Monday's place by email</a><a class="link" href="/season">See all 52 places</a></div>
      <p class="starts"><a href="https://www.youtube.com/@GransVan" rel="noopener">Gran's Van</a>, Season 1, starts {when(first['date'], True)}, at {E(first['name'])}.</p>
    </div>
    <div class="hero-map">{map_svg()}</div>
  </div>
</section>
{song}
<section class="how" aria-labelledby="how-h">
  <div class="wrap how-in">
    <div class="how-copy">
      <h2 id="how-h">An episode first. Then the place comes alive.</h2>
      <p>Each place starts with a short Gran's Van episode to watch together on YouTube. Straight after, the learning layer: three facts, one surprise, a question to talk about, the First Peoples of the place, and a stamp for their passport.</p>
      <p>Every fact is checked against an official source and linked, so you can trust what they learn.</p>
      <a class="link" href="/sample">See the full sample place</a>
    </div>
    <div class="how-demo">
      <div class="demo-head">{stamp(dict(S[5], n=6), 72, 'stamp sample')}<div><p class="demo-no">A sample place</p><p class="demo-name">Great Barrier Reef</p></div></div>
      {layer(L, S[5])}
    </div>
  </div>
</section>

<section class="season-peek" aria-labelledby="peek-h">
  <div class="wrap">
    <div class="peek-head"><h2 id="peek-h">The first weeks of the journey</h2><a class="link" href="/season">All 52 places</a></div>
    <ol class="peek" role="list">{preview}</ol>
  </div>
</section>

<section class="bands" aria-labelledby="bands-h">
  <div class="wrap bands-in">
    <h2 id="bands-h">Grows with them, from 5 to 11</h2>
    <div class="band-cols">
      <div><h3>Ages 5 to 7</h3><p>Big, simple ideas they can say back to you. Why the sand squeaks. Which animal lays eggs.</p></div>
      <div><h3>Ages 8 to 11</h3><p>The same place, deeper. Numbers, history and the question of why, ready for a project or a debate at dinner.</p></div>
    </div>
  </div>
</section>

<section class="hs" aria-labelledby="hs-h">
  <div class="wrap hs-in">
    <h2 id="hs-h">Ready-made for homeschool weeks</h2>
    <p>A new place each Monday, a printable with the facts and the question, and sources you can check. Plan the week around it, or just press play.</p>
    <a class="btn ghost" href="/homeschool">How families use it</a>
  </div>
</section>

<section class="maker" aria-labelledby="maker-h">
  <div class="wrap maker-in">
    {photo_card('small')}
    <div>
      <h2 id="maker-h">Who makes Gran\'s Van</h2>
      <p>{E(BIO.split(' In another life')[0])}</p>
      <a class="link" href="/about">Meet the creator</a>
    </div>
  </div>
</section>

{join()}
'''
    return page('/', 'Sunny Stories: learn Australia, one place at a time', 'A new Australian place every Monday in 2027: a story your child steps into, then checked facts, a question to talk about and a passport stamp.', body)


# ---------- THE CREATOR (Jeff, 24 Dec 2026: a real person behind Gran's Van). The bio is Jeff's own words: change them only with him ----------
BIO = "I'm Jeff Teale, dad of three (6, 4 and 2) on the Sunshine Coast. In another life I travelled the world as a singer with The Ten Tenors, performed with Opera Australia and in professional musical theatre — and one of my most memorable, fulfilling experiences was taking the original adaptation of the children's picture book Pete the Sheep to theatres in every state and territory of Australia. Gran's Van takes me back to that joy: stories, songs and a van full of kids discovering this country. Only now the audience is my own three — and, I hope, yours. Every Monday in 2027, Gran, Ruby and Sam visit a real Australian place. Come along."
PHOTO_ALT = 'Jeff Teale, creator of Gran\'s Van, smiling in a navy jacket'
def photo_card(cls=''):
    return f'''<figure class="pcard {cls}"><img src="/jeff-teale.jpg" width="900" height="1125" alt="{E(PHOTO_ALT)}" loading="lazy" decoding="async"><figcaption>Jeff Teale, creator</figcaption></figure>'''

def about():
    import re
    sents = re.split(r'(?<=[.!?]) (?=[A-Z])', BIO)          # Jeff's words, only broken into paragraphs
    first, rest = sents[0], sents[1:]
    groups = [' '.join(x for x in rest if x.startswith('In another life')), ' '.join(x for x in rest if x.startswith(("Gran's Van takes", 'Only now'))), ' '.join(x for x in rest if x.startswith(('Every Monday', 'Come along')))]
    body = f'''
<section class="creator">
  <div class="wrap creator-in">
    {photo_card('big')}
    <div class="creator-copy">
      <h1>Meet the creator</h1>
      <p class="lede">{E(first)}</p>
      {''.join(f'<p>{E(g)}</p>' for g in groups if g)}
      <div class="hero-cta"><a class="btn" href="https://www.youtube.com/@GransVan" rel="noopener">Gran\'s Van on YouTube</a><a class="link" href="/season">See all 52 places</a></div>
    </div>
  </div>
</section>
{join()}
'''
    return page('/about', 'Meet the creator of Gran\'s Van | Sunny Stories', 'Jeff Teale, dad of three on the Sunshine Coast and former touring singer, made Gran\'s Van: a real Australian place every Monday in 2027.', body, 'about')

# ---------- SEASON ----------
def season():
    legs = []
    for leg in dict.fromkeys(s['leg'] for s in S):
        rows = ''
        for s in [x for x in S if x['leg'] == leg]:
            if known(s):
                t = f'<h3><a href="/place/{s["slug"]}">{E(s["name"])}</a></h3><p>{E(s["idea"])}</p>'
            else:
                t = f'<h3 class="mystery">A mystery place in {STATE_NAME[s["state"]]}</h3><p>Guess it from the clue on Instagram the Friday before</p>'
            rows += f'''<li class="stop{'' if known(s) else ' locked'}" id="p{s['n']}">{stamp(s, 76)}<div class="stop-t">{t}</div><p class="stop-d"><time datetime="{s['date']}">{when(s['date'])}</time><span>{s['state']}</span></p></li>'''
        legs.append(f'<section class="leg" aria-labelledby="leg-{len(legs)}"><h2 id="leg-{len(legs)}">{E(leg)}</h2><ol class="stops" role="list">{rows}</ol></section>')
    body = f'''
<section class="page-hero">
  <div class="wrap season-hero">
    <div>
      <h1>Season 1: 52 places, one every Monday</h1>
      <p class="lede">Gran, Ruby and Sam drive a loop around Australia in Gran's van, from Mooloolaba and back again, through every state and territory.</p>
    </div>
    <div class="hero-map">{map_svg()}</div>
  </div>
</section>
<div class="wrap legs">{''.join(legs)}</div>
{join(heading='Follow the whole journey')}
'''
    return page('/season', 'Season 1: 52 places across Australia | Sunny Stories', 'The 52 places of Sunny Stories Season 1, one every Monday in 2027, from Mooloolaba around Australia and home.', body, 'season')

# ---------- PLACE ----------
def place(slug, sample=False):
    s = next(x for x in S if x['slug'] == slug); i = s['n'] - 1
    prev = S[i - 1] if i else None; nxt = S[i + 1] if i < 51 else None
    def nb(x, lbl, cls):
        if not x: return '<span></span>'
        if not known(x): return f'<div class="{cls} locked"><span>{lbl}</span>Unlocks {when(x["date"])}</div>'
        return f'<a class="{cls}" href="/place/{x["slug"]}"><span>{lbl}</span>{E(x["name"])}</a>'
    L = PLACES.get(slug) if (sample or open_(s)) else None
    if L:
        main = layer(L, s) + f'<p class="print-link"><a class="btn ghost" href="{'/sample' if sample else '/place/' + slug}/print">Print the activity page</a></p>'
    else:
        main = f'''<section class="coming" aria-labelledby="coming-h">
      <h2 id="coming-h">What arrives on {when(s['date'], True).rsplit(' ', 1)[0]}</h2>
      <ul class="coming-list" role="list">
        <li><b>The episode</b> of Gran's Van, set at {E(s['name'].split(' (')[0])}, to watch together</li>
        <li><b>Three checked facts</b> for ages 5 to 7, and three deeper ones for 8 to 11</li>
        <li><b>A did-you-know</b> and <b>a question</b> to talk about together</li>
        <li><b>The First Peoples</b> of the place, where there's a story to tell</li>
        <li><b>A printable page</b> and the stamp for their passport</li>
      </ul>
    </section>'''
    body = f'''
<article class="place">
  <header class="place-hero">
    <div class="wrap place-hero-in">
      {stamp(s, 168, 'stamp big')}
      <div class="place-hero-t">
        <p class="place-no">{'A sample place, ' + E(s['state']) if sample else f"Place {s['n']} of 52, {E(s['state'])}"}</p>
        <h1>{E(s['name'])}</h1>
        <p class="lede">{E(s['idea'])}.</p>
        <div class="episode" role="note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8.5v7l6-3.5z"/></svg><p>The episode arrives <time datetime="{s['date']}">{when(s['date'], True)}</time>.</p></div>
      </div>
      <div class="place-map">{locator(s)}</div>
    </div>
  </header>
  <div class="wrap place-body">{main}</div>
  {'' if sample else f'<nav class="wrap pn" aria-label="Other places">' + nb(prev, 'Previous place', 'pn-prev') + nb(nxt, 'Next place', 'pn-next') + '</nav>'}
</article>
{follow_block('Follow for next Monday', 'A new place every Monday. Follow along and you\'ll see where Gran\'s van goes next.')}
{join()}
'''
    return page('/sample' if sample else f'/place/{slug}', f'{s["name"]}{" (sample)" if sample else ""} | Sunny Stories Season 1', f'{s["idea"]}. Place {s["n"]} of 52 in Sunny Stories Season 1.', body, 'season')

# ---------- PRINTABLE (A4, one page) ----------
def printable(slug, back=None):
    s = next(x for x in S if x['slug'] == slug); L = PLACES[slug]; back = back or f'/place/{slug}'
    y, o = L['young'], L['older']
    lines = '<span></span>' * 4
    hosts = list(dict.fromkeys(u.split('/')[2] for t, u in L['sources']))
    src = ', '.join(E(t) for t, u in L['sources']) + ' (' + ', '.join(E(h) for h in hosts) + ')'
    return f'''<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(s['name'])}: activity page | Sunny Stories</title>
<meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,400..650,100&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/next/print.css">
</head>
<body>
<div class="bar"><a href="{back}">Back to {E(s['name'])}</a><button type="button" onclick="window.print()">Print this page</button></div>
<main class="sheet">
  <header class="sh-head">
    {stamp(s, 104, 'stamp')}
    <div><p class="sh-no">Place {s['n']} of 52, {E(s['state'])}</p><h1>{E(s['name'])}</h1><p class="sh-idea">{E(s['idea'])}.</p></div>
    <div class="sh-map">{locator(s)}</div>
  </header>
  <section class="sh-facts">
    <div><h2>Three facts</h2><ol>{''.join(f'<li>{E(f)}</li>' for f in y['facts'])}</ol></div>
    <div class="older"><h2>For older explorers</h2><ol>{''.join(f'<li>{E(f)}</li>' for f in o['facts'])}</ol></div>
  </section>
  <section class="sh-row">
    <div class="dyk"><h2>Did you know?</h2><p>{E(y['dyk'])}</p></div>
    <div class="fp"><h2>First Peoples</h2><p>{E(L['country'])}</p></div>
  </section>
  <section class="sh-talk"><h2>Talk about it together</h2><p>{E(y['talk'])}</p><div class="lines" aria-hidden="true">{lines}</div></section>
  <section class="sh-draw"><h2>Draw what you'd see here</h2><div class="box" aria-hidden="true"></div></section>
  <footer class="sh-foot"><p>Gran's Van, Season 1. sunnystories.co</p><p>Facts from {src}</p></footer>
</main>
</body>
</html>
'''

# ---------- HOMESCHOOL ----------
def homeschool():
    body = f'''
<section class="page-hero">
  <div class="wrap narrow">
    <h1>A place a week for your homeschool</h1>
    <p class="lede">Sunny Stories gives you one Australian place every Monday, ready to use: a Gran's Van episode, checked facts at two levels, a question to talk about and a printable.</p>
  </div>
</section>
<section class="wrap hs-steps" aria-label="How a week can look">
  <ol role="list">
    <li><h2>Monday: watch</h2><p>The new episode of Gran's Van goes up at 6 am. Watch it together on YouTube. It’s short: under ten minutes.</p></li>
    <li><h2>Midweek: learn</h2><p>Work through the facts for their age, then the "did you know?". Older kids can chase a source and find one more fact.</p></li>
    <li><h2>Any day: talk</h2><p>Use the question at dinner or in a walk. There's no right answer, only good reasons.</p></li>
    <li><h2>Friday: stamp</h2><p>Print the page, add it to their passport and find the place on the map.</p></li>
  </ol>
</section>
<section class="wrap hs-points" aria-label="Why families trust it">
  <div><h2>Checked, then linked</h2><p>Every fact comes from an official source, like a national park authority, and the link is on the page.</p></div>
  <div><h2>Told with care</h2><p>First Nations knowledge comes from Traditional Owner groups and park authorities, never invented.</p></div>
  <div><h2>Two levels, one place</h2><p>Siblings aged 5 and 10 can learn the same place together, each at their own level.</p></div>
</section>
{join(heading='Join the homeschool list', note='One email each Monday with the place and the printable.', homeschool=True)}
'''
    return page('/homeschool', 'Sunny Stories for homeschool families', 'One Australian place every Monday for homeschool families: a Gran\'s Van episode, checked facts at two levels, a question to talk about and a printable.', body, 'homeschool')

def write(p, s):
    full = os.path.join(HERE, p); os.makedirs(os.path.dirname(full), exist_ok=True)
    open(full, 'w').write(s)

write('index.html', home())
write('season.html', season())
write('homeschool.html', homeschool())
write('about.html', about())
import shutil
shutil.rmtree(os.path.join(HERE, 'place'), ignore_errors=True)   # locked places must not linger from an older build
live = [x for x in S if known(x)]
for x in live: write(f'place/{x["slug"]}.html', place(x['slug']))
for x in live:
    if x['slug'] in PLACES and open_(x): write(f'place/{x["slug"]}-print.html', printable(x['slug']))
write('sample.html', place('great-barrier-reef', sample=True))
write('sample-print.html', printable('great-barrier-reef', back='/sample'))

# The Monday email reads the season from here (api/_* files are never served, so future places stay private).
mail = [{**{k: x[k] for k in ('n', 'slug', 'name', 'state', 'leg', 'idea', 'date')},
         'talk': PLACES[x['slug']]['young']['talk'] if x['slug'] in PLACES else None,
         'talkOlder': PLACES[x['slug']]['older']['talk'] if x['slug'] in PLACES else None,
         'print': x['slug'] in PLACES} for x in S]
open(os.path.join(HERE, '..', 'api', '_season-mail.js'), 'w').write(
    '// Generated by next/_build.py. Do not edit.\nexport const SEASON = ' + json.dumps(mail, ensure_ascii=False, indent=1) + ';\n')
print('built for', TODAY, ':', len(live), 'of 52 places named,', sum(open_(x) for x in S), 'unlocked')
