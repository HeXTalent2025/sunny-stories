# Sunny Stories

Personalised audio stories for Australian families, set in 113 real places (21 on the Sunshine Coast).
Single story $2.99 · 10 stories $25 · Story Passport subscription $9.99/mo (a new story every Monday) · A Year Across Australia $99 Christmas gift (52 weekly stories, one payment; +$20 illustrations).
Not bedtime-only — read anywhere, any time.

## The show: Gran's Van
The YouTube series is called **Gran's Van** (Jeff, 18 Dec 2026): a Sunny Stories show. Sunny Stories stays the brand, channel and site; Gran's Van is the show's name on the opening stamp, end cards, YouTube titles ("<episode title> | Gran's Van, Episode N | Sunny Stories"), thumbnails, playlist and banner line. The van itself is still "Gran's van" in lines. YouTube channel: **Gran's Van, youtube.com/@GransVan** (renamed from Sunny Stories @sunnystoriesco on 18 Dec 2026: 16+ channels share that name). Instagram and Facebook stay @sunnystoriesco. In captions, point to YouTube as "youtube.com/@GransVan", never a bare @GransVan (Muse, 22 Dec 2026: on Instagram a bare @ tags an account that isn't ours). PAID: "Sunny Stories Followers Dec 2026" (Meta campaign 52687768564738), followers only, $15/day 22 Dec–3 Jan, run by Muse; no traffic ads to the site until email sending is live.

## Design standard (applies to everything on Sunny Stories)

Work as a world-class product designer, award-winning digital creative director, UX/UI specialist and front-end engineer. The aim is a remarkable experience that impresses from the first interaction, not just a product that works.

- **Design excellence:** distinctive, premium, contemporary and bespoke. Never generic, templated or recognisably AI-made.
- **User experience:** anticipate needs, remove friction, make complex things feel effortless.
- **Visual craft:** deliberate typography, whitespace, composition, colour, hierarchy, imagery, motion and interaction. Every detail matters.
- **Creative intelligence:** challenge convention; add original, memorable moments where they help, never needless complexity.
- **Emotional impact:** delight, confidence and an immediate sense of quality.
- **Consistency:** the whole product is one experience; every page, screen, component and interaction meets the same standard.
- **Mobile:** every screen size designed on purpose, not adapted from desktop.
- **Technical excellence:** never trade performance, accessibility, reliability or maintainability for looks.

Use creative autonomy, elevate beyond the brief, and keep critiquing your own work: functional is not finished. Know when sophistication helps and when simplicity is stronger.

Guiding question: if this were the flagship portfolio piece of an internationally recognised, award-winning design studio, would it be good enough?

## URLs
- Live site: sunnystories.co
- GitHub: github.com/HeXTalent2025/sunny-stories
- Instagram: @sunnystoriesco
- YouTube: youtube.com/@GransVan (channel name Gran's Van)

## Stack
- Frontend: HTML/CSS/JS (no framework)
- Hosting: Vercel (auto-deploys from push to main)
- AI: Anthropic Claude API (claude-sonnet-4-6) via /api/generate.js
- Payments: Stripe (live mode, checkout sessions, promo codes enabled)
- Storage: Upstash Redis via Vercel integration (KV store)
- Email: Resend (transactional, from stories@sunnystories.co)
- Domain: sunnystories.co

## File Structure
- next/             → THE SITE, LIVE AT THE ROOT since 22 Dec 2026 (Jeff: "get the new site changes live asap"): / season homeschool place/<slug>[/print] sample[/print] are rewrites in vercel.json onto the files in next/; old /next/... addresses redirect. The old sales landing page is kept as home-2026.html (not deployed, .vercelignore); /app, /stories, /give, /gift, /year still work for existing customers. Generated: edit next/_build.py, next/_season.json (the 52 places, route order, dates from Mon 4 Jan 2027; next/_* is kept off the site by .vercelignore), next/site.css, next/site.js, next/print.css, then run `python3 next/_build.py` and commit the built HTML. Places unlock on their Monday: before then only number, state and date are public, and no page exists (Mooloolaba, the start, is always named). .github/workflows/unlock.yml rebuilds at 00:01 Monday AEST and commits; SS_TODAY=YYYY-MM-DD previews a date. /next/sample (+ /print) is the full Great Barrier Reef example. Pages: home, /next/season, /next/homeschool, /next/place/<slug> (unlocked places; learning layer only where PLACES in _build.py holds checked facts, else a "what arrives" preview), /next/place/<slug>/print (A4 activity page). Learning layer = 3 facts per age band (5–7, 8–11), did you know, talk about it, First Peoples (label decided by Jeff: not "Whose Country"), stamp; every fact must be on the linked official source. Map = Natural Earth 50m coastline (next/_aus.json). Sign-up → api/notify.js (Redis signup_list + signup:{email})
- home-2026.html    → the retired sales landing page (was index.html until 22 Dec 2026; not deployed)
- app.html          → the app (sunnystories.co/app)
- stories.html      → sample stories page (/stories) — 3 examples: age 3, 5, 7
- legal.html        → privacy policy + terms of service (/legal)
- gift.html         → gift reveal page (/gift?token=T&name=N) — recipient opens this
- give.html         → gift marketing page (/give) — use cases, personas, how gifting works
- christmas.html    → RETIRED Dec 2026 (/christmas redirects home; new sales return 410). Was the "A Year Across Australia" ($99) sales page; giver fills in child, note, parent's email → /api/year checkout → back with ?session → confirm → gift link, share, print
- year.html         → /year?token=T: the gift page (child, giver's note, countdown, 52 passport stamps, read button, print=1 gift card)
- api/year.js       → POST checkout / confirm (creates sub_{token} with journey:true, plan 'year_gift', startDate = Christmas or today), GET ?token or ?route=1
- api/_style.js     → THE illustration style (STYLE, styled(), plainPlants) shared by post reels, ad reels and illustrated stories — change it here only
- api/_storyart.js  → illustrated Year gifts: 3 pictures per story = [arriving (shared), this child's big moment (personal), goodbye (shared)]; character drawn once per gift (sub.character, FLUX dev) and every personal picture made from it (FLUX Kontext, $0.04) so the child stays the same; friends join ~every 3rd story
- api/journey-art.js → admin: draws the shared arriving/goodbye pictures for all 51 stops (journey_art_{locId}, checked against the Place Truth Sheet); panel on /content; action 'test' makes a sample character + personal picture
- Year gift form asks boy/girl (required, sets he/she and the pictures), up to 4 friends (name + boy/girl), optional illustrations (+$20, sub.illustrated, optional hair colour); /year offers "Add illustrations · $20" later (action addArt → artConfirm, plan 'year_art')
- Story pages show s.art[i] above page i (app.html pageArt)
- content/journey.json → the 52 location ids of the journey, in order (Mooloolaba → QLD → NT → WA → SA → VIC → TAS → NSW → home)
- api/generate.js   → Anthropic API proxy (SSE streaming, batches of 4 blueprints)
- api/checkout.js   → creates Stripe checkout session, saves form data to Redis
- api/session.js    → verifies payment, retrieves form data from Redis by tempKey
- api/save.js       → saves stories to Redis (1yr TTL), sends magic link email via Resend
- api/stories.js    → fetches stories from Redis by token
- api/_guard.js     → shared checks: paid Stripe session, per-order limits, admin key (not a deployed function)
- api/narrate.js    → ElevenLabs narration; only for saved stories, the /stories samples, paid in-session orders or admin
- api/_voice.js     → narration voice/model/quality (Redis narration_config, chosen in /voice-lab) + the ElevenLabs call
- api/voice-lab.js + voice-lab.html → /voice-lab: audition Australian voices/models on a story excerpt, switch the site's voice
- api/characters.js + cast.html → /cast (admin): the Season 1 cast as pictures. CAST holds each brief (Ruby 8, Sam 6, Gran, the Sunny campervan); draw makes options (fal: Imagen 4 if the account has it, else FLUX Pro; also recraft, fluxUltra, flux), clear drops a character's options and Claude scores each against the brief; choose sets the reference (Redis season_cast) every episode is drawn from. Cast sets (the way to approve): action 'sets' draws one set per look in LOOKS (ink and wash, gouache, pencil and watercolour), each character twice with one illustrator and seed, then Claude sees all eight and picks the four that match best (match + brief scores, Redis season_cast_sets); 'approveSet' makes that four the chosen cast and stores the look in season_cast.look
- api/episode.js + episode.html → Season 1 episodes. /episode?n=1 (admin) reviews one: video, Short, fact check, each scene's picture, voice and lines. Brief per episode in content/episodes/NN-slug.json (facts and First Peoples lines copied from the place's official sources, trees the illustrator must draw, the next-week teaser rule); SLUGS in episode.js maps n → slug. Steps (POST action): truth (Place Truth Sheet) → script (Claude writes, a second read checks every place claim against the brief's facts, one rewrite) → lines (an edited script, e.g. content/episodes/01-mooloolaba-script.json, re-checked) → audio (cast voices found by name in the ElevenLabs library → Redis season_voices; castMix with room:true so every voice sounds like one session) and images (two stages: the empty place drawn and checked first, then the approved cast painted in from one cast sheet with Kontext multi, checked again) → cards → render. Steps save only their own fields, so audio and images can run together; batches of 4 scenes keep each call under 5 minutes. The ElevenLabs key has no sound_generation permission, so the renderer makes a soft surf bed itself.
- scripts/render-episode.mjs → renders the 16:9 episode (title card, scenes timed to their audio with a slow drift and page-turn fades, end card, mixed to -14 LUFS) and the 9:16 Short (script.short scenes) with ffmpeg outside Vercel (a Vercel sandbox or a laptop: SITE, ADMIN_KEY, N, FFMPEG), then uploads both to Blob with a token from action uploadToken and saves them (saveVideo). Episode 1 (Mooloolaba, 6:03 + 0:54 Short) made 16 Dec 2026.
- scripts/puppets.mjs → THE CUT-PAPER CAST (Dec 2026 direction: puppets over painted real places, South Park for kids). Gran, Ruby, Sam and Gran's van (always "Gran's van", never "Sunny": Jeff, 17 Dec 2026) built once from flat paper shapes in the approved cast's colours; parts move in code (mouth 0–1, blink, look, nod, head tilt, a front arm on a shoulder pivot, Ruby's notebook "write", van wheels roll). Units: 1000 = full height, feet at 0,0; heights in frame Gran 0.46H, Ruby 0.37H, Sam 0.30H. Nothing about the cast is ever AI-drawn per scene again
- scripts/puppet-scene.mjs → renders one scene: painted place (images[id].bg from action 'backgrounds'), the scene's voice track, each speaker's mouth only on their own lines (audio.scenes[id].timings from the mixer; older audio fitted to the pauses), gestures from STAGE (who stands where, point/open/nod/write by line), aims at a landmark found by action 'mark' (aim at its top, arm lifted a touch). Camera like TV, planned from the voice timings: wide to open, head-and-shoulders on whoever talks (background softened like a lens), quick reaction cuts on short lines from someone new, a mid shot halfway through any close held over 7s, wide whenever someone points at or presents the place; no cut within 1.2s of another; close shots never leave a neighbour half in frame. Walk-ons (moves kind 'walkin'), sea sparkles between the mark's horizonY and shoreY, the odd gull. Rendered with resvg frame by frame, split across all cores (PART/PARTS), joined with the voice and one paper grain; a Vercel sandbox with 8 vCPUs does a 37s scene in a few minutes (fetches the scripts from sunnystories.co/scripts/). LOCAL=ep.json STILLS=t1,t2 previews frames on a laptop. Action 'look' asks Claude vision to critique a rendered frame. LANDMARKS: vision is unreliable at locating them (three runs gave the Point Cartwright lighthouse at 19%, 33% and 46% across), so 'mark' takes the median of three looks or a manual position, and scenes stand characters either side of the landmark and point level towards it (8–30° up), so the gesture reads right wherever it sits. resvg panics on shapes completely outside a zoomed view: cull anything off camera
- scripts/scene-core.mjs → the planning half of a puppet scene (staging, timings, mouths, gestures, camera plan, frame SVG), shared by puppet-scene.mjs and the server storyboard. Must not touch process.env/argv (it loads inside the episode function; a module-level error there takes the whole function down, so episode.js imports it lazily)
- STORYBOARD BEFORE RENDER (/episode?n=N): per scene Jeff sees one still per camera shot, the staging in words, the painted place, the photo it came from; Approve or Send notes (action boardReview, stage[id].ok/note). Actions: backgrounds (paint the place from the scene photo), stage (Claude drafts cast/van/mark/moves from the painted place and lines, finds the mark with three looks; pointers turn to face it), setStage, board (server draws the stills with resvg, ~12s a scene), saveBoard. "Use a different photo" on a scene runs photo → backgrounds → stage → board; "Restage this scene" runs stage → board. Only approved scenes should be rendered. The earlier video, fact check and voices sit folded under Workings
- MOVE BANK AND SETTINGS (scene-core.mjs, Dec 2026, built for episodes far from the beach). Moves by line (from/to): point, open, wave, cheer, shrug, nod, write (Ruby), binoculars (Sam), wow (O mouth, raised brows, small hop), think (brows, eyes up), laugh (happy eyes, open mouth), jump, crouch (legs fold, looks down), lookup, lookdown, shiver; moving: walkin {fromX, at, dur}, walkto {from, toX}, walkout {from}, turn {from, facing}, drive (van). One arm pose wins (point > binoculars > wave > cheer > shrug > shiver > open). posAt() gives where anyone is at any moment, and the camera frames close-ups and pointing shots from that. stage.env picks the place's own life, drawn in place space and culled off camera: beach/river (sea sparkle between horizonY and shoreY, gulls), bush (falling leaves, butterflies), rainforest (leaves, blue butterflies, drips), desert (blowing dust, circling hawk), snow, rain, night (stars, fireflies), city/indoor (dust in the light), lookout (birds). stage.groundY (0.6–0.985 of the height) is where feet stand; stage.size (0.55–1.3) scales the cast and van. Claude's staging draft (draftStage in episode.js) chooses setting, groundY, size and moves from the whole bank, and follows Jeff's notes on the last staging when restaging. scripts/sheets.mjs draws moves.png and settings.png through the real planner (FFMPEG=… node scripts/sheets.mjs /tmp/out): check them after changing puppets or scene-core
- THE EPISODE PROCESS (Dec 2026; the tracker at the top of /episode?n=N). Six stages, cheapest changes first (words before voices before pictures before video): 1 Brief (Claude: facts and First Peoples lines from official sources, content/episodes/NN-slug.json incl. segments {lon, lat, theme, hint, nextDLat, nextDLon}) → 2 Script (Jeff reads ~5 min; Approve, or Send notes = action 'script' with notes, rewritten and re-checked) → 3 Voices (Jeff listens; notes name scene + line, only those redone) → 4 Storyboard (Jeff approves each scene or sends notes; only approved scenes render) → 5 Final cut (scripts/assemble-episode.mjs in a sandbox; Jeff watches once; notes name the scene, only that scene re-renders) → 6 YouTube (action 'museHandover': thumbnail, title, description with chapters, tags, made for kids, posting time Monday 6:00 am Queensland; Muse uploads; Jeff ticks Handed → Scheduled → Live and saves the link). Approvals in ep.approvals {script, voices, cut}; a new script clears them. Costs per stage: _costs.js costScope (AsyncLocalStorage) adds every paid call to episode_cost_{n} by stage (STAGE_OF in episode.js); sandbox render time is logged by action 'renderLog' (billed by Vercel, shown as minutes). Air date = 4 Jan 2027 + 7 × (n − 1). Muse can take files up to 25 MB, so episodes go to Muse as download links in the pack, not attachments. The pack email goes to CONTENT_EMAIL (set in Vercel) when set. Process write-up: the Project doc claude/episode-process.md
- scripts/assemble-episode.mjs → the final cut: renders each approved scene with puppet-scene.mjs unless a saved render has the same hash (stage, place, mark, voices, RENDERER version: bump RENDERER when the renderer changes), keeps each scene in Blob (action saveSceneVideo), then title card → scenes (Ruby's notebook after the scene she writes in) → stamp → map → end card, 0.3s dips through paper, -14 LUFS, chapters (≥10s each) → saveVideo {final:true, chapters}; the Short = script.short scenes framed 9:16 over a blurred copy + end card. FORCE=s3 re-renders a scene; ALLOW_UNAPPROVED=1 renders unapproved ones
- scripts/scenery.mjs → cut-paper FOREGROUND per setting (dune grass, reeds, ferns, spinifex and red rock, snow drifts, dark grass, a lookout post) in the bottom corners, on its own layer; and PROPS for close-ups (turtle, shell, leaf, fish, feather, crab, starfish, flower, banksia, rock). DEPTH: scene-core compose() draws the place at 0.9 of the camera's movement, the cast at 1, the foreground at 1.22 (fades out on close shots), so push-ins and cuts have parallax. A 'prop' move {what, from, to} cuts to a close look at the thing (max 4s, then back to the speaker). Small life on every character: breathing, a slow weight shift, listeners nodding now and then
- scripts/sound.mjs → each setting's sound made in code (waves with a far-off gull, creek, wind with birds, rainforest drips, desert wind, snow, rain, crickets at night, city rumble, room tone) plus footsteps on every walk (sand, grass, snow or hard floor); puppet-scene mixes it under the voices at -40 LUFS (BED_LUFS), Jeff's level
- WEEKLY BEATS: every script follows Arrive → Explore → A close look → First Peoples → Sam's big question → Ruby's notebook → Stamp and away; the script also returns notebook (Ruby's line, ≤12 words, a true fact), question, closeLook {scene, what}. The notebook segment (segments.mjs notebook, NOTE=…) writes it in Ruby's hand (content/fonts/patrick-hand-400.ttf, SIL OFL)
- EPISODE NOTES ROUND 2 (17 Dec 2026): LIP SYNC from speech-to-text: action 'align' (ElevenLabs scribe_v1, key needs speech_to_text) times every word and matches it to the script's lines → audio.scenes[id].timings[{who,start,end,words}]; 'audio' aligns new recordings automatically; mouths open only inside the speaker's own words, a frame ahead of the sound. REDO ONE LINE: 'lineTakes' {sceneId, line, text} makes three takes (respell a word to steer the accent), 'useTake' splices the chosen take into the scene at the line's timed place, matched in loudness, and re-aligns; the rest of the scene stays as approved (page: Lines and voices → Redo this line). TIMED GESTURES: a move with at/dur (seconds) instead of from/to; a wave with cam:true cuts to that character (scene 1 "hello" on each name). ORDER in assemble-episode: Ruby's notebook just before the stamp scene, the stamp animation straight after it, map to next week at the end. CAPTIONS: the assembler writes episode-N.srt from the word times (≤38 characters a cue) and the Muse pack says how to upload it on YouTube; burned-in captions are for the social cuts. The SHORT is only made with SHORT=1, after Jeff approves the episode. THEME TUNE: 'themeTry' {prompt, seconds} (ElevenLabs music, key needs music_generation) → Redis season_theme options; 'themeChoose'; the assembler plays its opening under the title card (≤10s) and its ending under the end card. Puppets: fingers on every hand (hand()), necks reach under the head, far legs the same colour as near legs with a light shade
- EPISODE NOTES ROUND 3 (17 Dec 2026, episode 1 final cut 6:25): OPENING = scripts/opening.mjs, the full theme over Ruby's notebook opening (Week N, date, place, cast wave, van, map "We start here!", title), then a 1.5s dissolve into scene 1 with the place's sound leading in. STAMP = an overlay on the stamp scene (segments.mjs 'stamp-overlay'): the passport card lands on the stamp line; the assembler picks the corner and size clear of the cast (castBoxes() in scene-core). No standalone stamp or notebook segment (Jeff: the learning lives on the website). PLAY-OUT: the theme comes in quietly under the last scene, rises after its last word, carries the map and end card, ends on its final chord. PREVIEW=opening|stamp|ending renders just that part and saves it under Previews on /episode (action savePreview) — iterate there, full render only after sign-off. Back arms are drawn as sleeve + forearm + hand, angled out, so nobody looks one-armed.
- MUM, DAD AND SOUND (17 Dec 2026, Jeff): SOUND = scripts/sound.mjs fxWav(): action sounds and musical stings made in code (hop, whoosh, cheer, rustle, pencil scratch, binoculars click, van door, engine, phone buzz; stings wow, discover, curious, giggle, hmm, warm, hello in D major pentatonic). scene-core sounds.fx ties them to the move bank (jump→hop, wave→whoosh, write→scratch, binoculars→click, wow/laugh/think→stings, drive→door+engine, prop close-up→discover, Sam's question line→curious, cam wave→hello); a move {kind:'fx', sound, at|from, delay} asks for one; no two within 0.6s, stings 6s apart; puppet-scene mixes them at FX_GAIN 0.7, under the voices. MUM AND DAD = CAST mum/dad (role 'parent' in _cast.js), voices by audition (action 'audition' role mum|dad, chosen on /episode in "Choose voices for Mum and Dad"); puppets.mjs parent({who}) (Mum shares Ruby's curls and skin, Dad Sam's sandy colouring) and callScreen() (Gran's phone held sideways, their kitchen). A scene with mum/dad lines is a VIDEO CALL: their lines cut to the phone screen (shot kind 'call'), Gran holds the phone up between the first and last caller lines (stage.call {from,to} overrides). Episode 1 gains s9b "Calling Home" (action addScene after s9; copyPlace copies s9's painting) with next week's clue. The episode's end keeps next week a mystery: a clue, never the name.
- EPISODE 1 POLISH (18 Dec 2026, Jeff: "start strong"): MOUTH SHAPES: alignment keeps each word's text (words [start, end, word]); scene-core visAt() turns the word's letters into shapes (O round, E wide with teeth, F lip under teeth, M/B/P pressed, A open by loudness), a frame ahead; puppets shapeMouth(). Words heard a little differently still get a timing. THE HOOK (replaces the cold open, Jeff 18 Dec: the mid-scene clip read as a render error): every episode opens on Sam's big question to camera and Gran's "Only one way to find out!", a short scene of its own (addScene after '^' puts it first; episodeSettings hook: sceneId), then the van door and the theme. The assembler keeps the hook out of the story's order and captions it. coldOpen still works if no hook is set (episodeSettings coldOpen: null clears it). PLACE LOOK (Jeff, 18 Dec: painted grainy places didn't belong with the flat cast): places are FLAT CUT PAPER, PLACE_LOOKS.paper in episode.js; action backgrounds {look:'paper', trial?} (trial keeps it in images[id].alt to compare); images[id].look='paper' makes the renderer keep close shots crisp (no lens blur) and drop the film grain. Scenes sharing a place get copyPlace after restyling, so they match. The paper prompt traces only what is in the picture (naming landmarks made Kontext invent a lighthouse and village); backgrounds {src: {sceneId: url}} restyles from another picture. If a view still won't draw true, move the scene onto a neighbouring scene's place (episode 1: s2 uses s1's beach, s4 uses s5's spot at The Spit). Episode 1 cut with the hook and paper places: 7:41, 18 Dec 2026. NO VAN TRIPS between scenes (Jeff, 18 Dec: "doesn't work at all"); scripts/vanhop.mjs is unused. MUSIC UNDER SCENES: action cueTry {mood, prompt} → Redis season_cues (explore, warm, playful: D major, ~84 bpm, sparse); episodeSettings moods {sceneId: mood|'none'}; the assembler mixes each scene's cue at MUSIC_DB (-18) and ducks it under the voices (not under the opening or play-out, which have the theme). QUESTION TO THE KIDS: a short scene before the van leaves where Gran asks the activity page's "talk about it" question to camera (episode 1: s9c "One for You"). LINE FIXES: lineTakes {lineText} for a reworded line updates the script, captions and lip sync when the take is used; splices replace the whole gap around the old line (no stutter). PREVIEW=scene:<id> renders one scene for the page.
- scripts/reel-vertical.mjs → THE WEEKLY REEL, made for the phone (Jeff, 21 Dec 2026: not the episode squeezed into a tall frame). 1080×1920, ~24 s: hook (Sam's question, Gran's answer, word-by-word burned-in captions) → three moments cut on the theme's beat (ep.reel.beats {scene, label, sub, shot: pelican|notebook|stamp}) → end card (van drives in, Gran's Van stamp, A new place every Monday, YouTube · @GransVan, the question again so it loops). Places from images[id].tall (action backgrounds {look:'paper', aspect:'9:16'}). COVER=out.png draws the cover: the week's question, cast, "Gran's Van · Ep N · place", inside the grid's 3:4 crop. Text kept clear of Instagram's right-hand buttons and bottom caption. Episode 1: reel-ep1-v1.mp4 + reel-ep1-cover-v1.png (saved as preview 'reel').
- scripts/segments.mjs + segments-map.json → standard segments drawn by code: 'stamp' (this week's passport stamp lands on the passport page, "Stamp N of 52") and 'map' (all of Australia with the season's dots, zoom to this week's place, dotted line to a "?" for next Monday: never named, only the direction). segments-map.json holds coastline and dot positions only, no place names (regenerate from next/_build.py)
- api/_cast.js      → cast narration mixer (POST /api/voice-lab action 'cast'): each line in its character's voice with its own delivery (narrator / elder / teen / child), trimmed, levelled to -18 LUFS, paced with natural pauses, joined and mastered to -16 LUFS / -1.5 dBTP; returns a per-line loudness report. Season 1 test cast: narrator Wally, Gran Julieanne, Ruby "Ruby Roo", Sam "Tilly" (ElevenLabs library, Australian). action 'search' looks voices up for casting
- api/cron-weekly.js → Monday subscriber story (needs CRON_SECRET). Fans out one background run per sub_active token (?token=…, x-cron-secret). Journey gifts: story N = journey.json[N], nothing before startDate, ends itself after 52. ?christmas=1 (cron 21:00 UTC 24 Dec = 7am 25 Dec AEST) sends only first journey stories
- track.js          → loaded first in <head> on public pages: Lookout visit tracking + Meta Pixel (dataset 2037439683599758, ad account 367145873) + cookie notice (No thanks = Pixel off) + UTM keeping (ssUtm → Stripe metadata); ssTrack() events: Lead (builder step 1 done), InitiateCheckout (Stripe opening), Purchase (value, AUD, product; eventID = Stripe session id), Subscribe
- api/_meta.js      → Conversions API Purchase from /api/session + /api/subscribe-session (deduped with the Pixel by session id; off until META_CAPI_TOKEN)
- api/track.js      → Lookout: daily totals in Redis (stats_{day}, visitors_{day}); sources, campaigns, funnel, revenue
- api/_costs.js     → cost tracking: every Claude / ElevenLabs / fal call adds its cost to costs_{day} (groups: stories, content, samples, admin); rates + monthly subscriptions in cost_settings
- api/costs.js + costs.html → /costs: Stripe revenue (balance transactions) vs usage costs + subscriptions pro rata, profit, cost per sale, ElevenLabs plan usage (password = ADMIN_API_KEY)
- api/stats.js + lookout.html → /lookout dashboard (password = ADMIN_API_KEY)
- content.html      → /content admin: the weekly Instagram content engine (password = ADMIN_API_KEY); Hand to Muse panel = same handoff as On Record (Save all files in posting order post1-…, sunny-stories-week-<monday>.md captions file, Handed to Muse → scheduled → posted)
- api/_muse.js      → the Muse handover in one place: files per post in posting order (post1-mon14dec-reel.mp4 …), the captions file, and zips of both kept in Blob (muse_zip_last.parts: one per week, split so each is under 25 MB, Muse's limit). Reels whose pictures fail the place check never go in. No prices on Instagram (noPrice in _content.js strips them). Crons: Thursday 7pm QLD writes next week; Saturday 9am QLD (?action=cron-muse) builds next week's zip and emails the link (CONTENT_EMAIL, default jeff@hextalent.com.au)
- api/content.js    → content engine API + Sunday cron that writes next week's six posts
- api/_content.js   → week rhythm, location rotation, post-pack prompt (Claude)
- api/_truth.js     → reel place accuracy: web research → Place Truth Sheet (Jeff approves on /content) → storyboard from the sheet → Claude-vision check of every picture, redraw on failure
- api/_reel.js + api/reel.js → storybook reels. Default: one tap "Make reel" (step 'auto') runs research → auto-approve → pictures (checked) → video in the background via waitUntil, each step calling the next; status in storybook.job; the Sunday cron starts next week's reels. Jeff only opens "Something looks off?" to fix the sheet/photos. Steps (truth → approve [plans scenes + suggested photos] → optional photo uploads per scene/cover [fal flux image-to-image, strength 0.8] → images → video; 1080×1920, 30fps, ~42–45s, no text in frames unless withText): Claude storyboard → fal.ai illustrations → narration (site voice) + ElevenLabs ambience → ffmpeg MP4 + cover, kept in Vercel Blob (BLOB_READ_WRITE_TOKEN)
- api/ad-reel.js    → Christmas ad reels for A Year Across Australia (two ~22s versions, A 'The journey' / B 'The gift'); panel at the top of /content; same pipeline as the post reels (fal pictures checked against short truth sheets, site voice, captions, custom end card), one step per invocation, Redis ad_reel_year
- api/slide.js      → carousel/tile slides as 1080×1350 PNGs (satori + resvg, bundled fonts in content/fonts)
- content/locations.json → the 113 app locations (copy of LOCS in app.html — keep in sync)
- vercel.json       → routing config (explicit routes for all pages + APIs). New routes go BEFORE the final "/(.*)" → index.html catch-all. /admin → content.html
- package.json      → stripe, @upstash/redis, resend
- CLAUDE.md         → this file

## Key User Flows

### Standard purchase
1. User fills form (children, ages, locations, vibe, story length) → /api/checkout
2. Form data saved to Redis (2hr TTL, key: form_TIMESTAMP_RANDOM)
3. Stripe checkout → success redirect to /app?session=SESSION_ID
4. handlePaymentReturn() → /api/session → runGeneration() (3 batches of 4 stories via SSE)
5. saveAndEmail() → /api/save → stories saved as stories_{token} (1yr TTL) → Resend email with magic link
6. User sees story list

### Gift flow
- Entry via /app?gift=true (nav, /give page, pricing section)
- giftMode + giftRecipient name persisted to localStorage across Stripe redirect
- After generation: shows gift-ready screen with shareable /gift?token=T&name=N link
- Email also includes gift link button

### Magic link access
- /app?token=TOKEN → fetches stories from /api/stories → story list

### Gift page
- /gift?token=TOKEN&name=Claire → beautiful gift reveal UI → inline story reader

## Brand
- Tagline: "Your child. Their favourite place. Their very own story."
- Fonts: Fraunces (headings/excerpts) + Plus Jakarta Sans (body/UI)
- Ocean Deep:   #306ca4  — headings, footer
- Ocean:        #38a2c2  — buttons, links, labels
- Ocean Bright: #40dbe1  — accents, hover states
- Terracotta:   #d86e59  — badges, accents (use sparingly)
- Pastels:      #ffbbce #d9bbff #bbdeff #daffbb #ffeebb (chips, tags, step indicators)
- Bg Primary:   #ffffff
- Bg Soft:      #f5fbfd
- Bg Section:   #eef6fa
- Text Dark:    #1a2e3a
- Text Soft:    #4a6070

## Voice
- Warm, lyrical, locally proud
- Celebrate the Sunshine Coast first, product second
- Never salesy, never bedtime-only framing
- Story excerpts read like literature, not marketing

## Environment Variables (set in Vercel dashboard — never commit)
- ANTHROPIC_API_KEY
- STRIPE_SECRET_KEY (live mode: sk_live_...)
- KV_REST_API_URL — Upstash Redis (injected by Vercel-Upstash integration)
- KV_REST_API_TOKEN — Upstash Redis (injected by Vercel-Upstash integration)
- RESEND_API_KEY
- APP_URL — https://sunnystories.co
- ELEVENLABS_API_KEY (Pro account), ELEVENLABS_VOICE_ID (original voice; /voice-lab can override it via Redis)
- STRIPE_SUB_PRICE_ID, STRIPE_WEBHOOK_SECRET
- CRON_SECRET — Vercel sends it as a Bearer token to both crons; without it they refuse to run
- ADMIN_API_KEY — x-admin-key for scripts and the /content page
- META_CAPI_TOKEN — Conversions API token (optional META_TEST_EVENT_CODE sends server events to Events Manager → Test Events)
- FAL_API_KEY — illustrations for storybook reels; BLOB_READ_WRITE_TOKEN — reel videos, covers and scenes

## Critical Notes
- Redis env vars MUST be KV_REST_API_URL and KV_REST_API_TOKEN — not UPSTASH_REDIS_* variants. The Vercel integration injects these specific names. Using the wrong names causes a silent timeout and 500 errors on checkout.
- Story generation is split into batches of 4 blueprints per API call (3 calls for 10 stories) to prevent mobile SSE timeouts.
- Stripe promo codes are enabled (allow_promotion_codes: true in checkout.js).
- All story data stored under stories_{token} key. Magic link = /app?token={token}.
- /api/generate and /api/narrate are NOT open proxies: the browser must send the paid Stripe sessionId
  (or a saved story token / subToken for narration). Never pass model or max_tokens through from the client.
- A 100%-off promo order has payment_status 'no_payment_required' — treat it as paid (isPaidSession).
