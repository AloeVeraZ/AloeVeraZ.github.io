# Working on this site

For any agent working in this repository. The README says how the site works and
OPTIMIZATION_LOG.md why it is built the way it is; these are the rules that are easy to miss.

## Every word comes from the data

- What a visitor reads (the hero, every section's headings, the About cards, skills, archive
  folders, projects and every link) is in `portfolio-data.json`, and Aloe edits it there and
  nowhere else. Don't type words into `index.html` or a script: give the element a
  `data-content` naming its field, or render it from the data.
- Every object of a kind has the same fields in the same order, empty where unused, and every
  link is `{ type, label, url }` (README, "Edit the site"; `portfolio-template.json`). A new
  field goes into the format in `tools/check-data.py`, the template and every object at once.
- Run `python tools/check-data.py` after touching the data; `--fix` also copies the words
  into `index.html`'s first-paint copy.
- The levels and looks never keep their own copy of the content: they show the one page.
- The one exception is the hidden admin panel (`admin.js`): a developer's tool, not content,
  so its words stay in that file. Typing "aloe" outside a text field, or five quick taps anywhere on
  the footer but its links, fetches it; its top bar drags it about. It drives the page only through `window.portfolioAdmin`
  in portfolio.js; a level picked there is held (`adminLock`) until "Return to automatic".

## The eye shuts when left alone

- Twenty seconds after the last press on the page a woken eye shuts again (`EYE_DOZE_MS`,
  `dozeEye` in portfolio.js, `doze()` in iris.js and ego.js): the rouse played backwards, back
  to the sleeping line, until the next press.

## Which switches have a transition

- Changing the backdrop (Eye to Space and back, at Medium and High) is never a cut: a crack in
  the background (`.vapor-rift`, `triggerVaporEvent` in `portfolio.js`) splits open, light
  spreads from it (`.rift-light`), the backdrop changes under the light, and the light clears.
  A click on a crack, or the Look switch in the hidden admin panel, starts one. Anything
  added later that switches the page's look at a press gets a transition too.
- Changing the effects level has none: the page picks levels for itself and applies them at
  once. Don't bring back `shift`/`warp` or the View Transition snapshots for it.
- As an eye wakes it sends `portfolio:eye-gather` (light pours into the iris) and pops out at
  the viewer; the ripple and the pour are drawn on the shared canvas (`fx`).
- Reduced motion skips them all. While one plays, a second press does nothing.

## The page picks its own level

- Three levels: **None**, **Medium**, **High** (`EFFECT_LEVELS`). There is no Low.
- No WebGL 2, a software renderer (graphics acceleration off), no 2D canvas, or a lost graphics
  context means None for good (`useNoEffects`): black page, no backdrop script loaded.
- Otherwise a fresh visit starts at High. The frame monitor (`monitorPerformance`) steps down a
  level after three slow one-second windows and tries the next one up after five smooth ones,
  doubling the wait after a failed trial. High's shader failing caps the tab at Medium
  (`limitToMedium`). There is no setting for visitors: the footer's Display settings were
  taken out, and only the hidden admin panel picks a level by hand.

## What each level has to run on

- **None** runs on anything: it draws nothing and asks for no frames.
- **Medium** runs on an ordinary 11th or 12th generation Intel laptop, or its AMD and Apple
  equivalents. Measure it on `-Config native` on this machine, an i7-1185G7 on Iris Xe.
- **High** has no ceiling. It is allowed to bring an old laptop to its knees.
- Keep the order: Medium costs less than High, in every look.

## The skies

- Medium and High paint the still sky once (`setupStillSky`) and draw `cosmos.js` over it: one
  engine, two budgets (`LEVELS` there).
- Both have the same background, dark and nearly without colour (aloeveraz.github.io as of
  early November 2026): near black, the light in it cold and grey, worlds dark and lit at the
  rim. Keep anything new that way; Aloe found a brighter, more colourful sky "a lot going on".
- What separates the levels is how much happens: Medium's things hold still on the screen (only
  comets, feeding and landers move), High's are spread down the page, evenly, and pass at
  their own depths. Things stand anywhere across the screen, the holes as much as the rest, and
  the galaxy (Medium's painted spiral and its feeding heart, High's living one) stands somewhere
  new each visit (`portfolioSkySpot`); Aloe found them all on the right side. The holes have no
  bright ring at their edge: Aloe had it taken off.
- Medium's sky draws thirty frames a second and stays there through a scroll, the cursor moving
  and a comet crossing; only a world going into a hole takes it to every frame. Most of what a
  frame costs is the glass over it blurred again, which any change under it sets off, so the
  way to make Medium cheaper is fewer frames, not a cheaper shader.
- Far is the still picture: stars and far galaxies as points of light. Near is the living sky,
  and what is in it acts on what is around it: holes pull things in and swallow them, worlds and
  orbs are lit by whatever burns nearest, comets bend round the holes, the cursor pushes and
  bends, and at High the orbs crowd in, can be pushed into holes, and break apart going in, with
  the fighters and landers round all of it. Anything added should do the same, not sit there as
  decoration. Nothing big and strange: the great ships and the wrecks were taken out. No
  pulsars or anything else with beams sweeping and blinking: Aloe took them out.
- Medium's and High's eyes build themselves in five seconds from the bones out (iris.js, ego.js,
  `uBirth`): wire skeleton, pieces locking in from an exploded view, veins, iris, skin, sealed.
  Aloe's reference was anatomy drawn skin to bones, done by a machine. Whole, the eye's own dots,
  loose and thousands of them, in its iris's colours, whirl in from the whole screen and are
  swallowed by its pupil in about half a second (`pourIntoIris`, `GATHER_MS`), and it wakes and
  goes wild for half a second. Each dot keeps a path of its own: a spiral with arms read as a
  swastika once it shrank, so nothing in a switch may make arms or any figure.
- Every eye is drawn in characters (Aloe's reference was ASCII-for-Nuke style
  footage). The eye is still worked out a cell at a time on its small picture; each character
  cell of the screen then takes the character that inks it about as much as the eye is bright
  there, in the eye's own colours (`portfolioGlyphs` in portfolio.js ranks the characters; the
  SCREEN passes in iris.js and ego.js). The characters never quite
  hold still: some step to the one either side a few times a second, and they roll through
  any character while the eye builds or is struck; at High a band of them also sweeps across.
  The characters are the eye: nothing under them shows its shape (no aura behind it, the page
  black), and High's bloom and shafts are made from the drawn characters and kept close round
  them. Aloe saw an eye with letters laid over it otherwise. The higher the level, the finer:
  Medium works the eye out on 1.5 times as many cells each way as the base grid and High on
  twice as many (`DETAIL`), with characters three
  of those cells tall (at least 8px and 7px), drawn on the screen's own pixels up to 2x.
  Plain Latin characters only. Everything a waking draws on the shared canvas
  (`fx` in portfolio.js: the ripple, the swirl into the iris) is turned into characters the
  same way, each frame, at the level's character size;
  what is drawn black stays black behind them. Draw the character strip from `glyphs.image`
  (a bitmap) on a 2D canvas, never the strip's own canvas: a screen of them stalled a second.
  The eye and everything round it stay purple: no colour split on the characters (it left
  them green), the press tint violet, nothing cyan or warm.
- Every eye wakes without tracking the cursor and looks about for itself. Two presses on
  the visible eye (away from page controls) tint the iris and start tracking for ten seconds,
  then the resting color returns and tracking stops. From one level's eye to another's there is
  no build: `show({ settled: true })`.
  A centred rainbow spiral between switches was tried and dropped as "kind of shitty".
- The sky goes black a few seconds after the last input and comes back alive
  when anyone moves (`IDLE_DARK_MS`). The eyes don't.

## The two looks

- Medium and High each have two looks, Eye and Space, and share which one is showing
  (`skyLook`). A reload goes back to the eye.
- The page loads with the eye asleep (`eyeAsleep`, `html[data-eye-asleep]`) until a page press
  wakes it (reduced motion starts awake). Switching back to the eye puts it asleep
  again, and changing levels leaves `eyeAsleep` as it is:
  the eye itself does not show, and the page is black with a closed eye's slit of light where it lies, stirring,
  drawn by the eye itself (`rest()`, `sleepingLine()` in iris.js and ego.js) in characters far
  smaller than the eye's (about 3.5-4px, packed close) so together they make one sharp line:
  hair-thin and long, its length breathing, waves running along it and swelling it open at
  points, a pulse out from the middle every few seconds, colour drifting through lilac, pink
  and blue-violet with white peering out of the core, a dust of faint characters round it like
  the old line's haze, characters scrambling where a wave or ripple passes, and opening toward
  the pointer with ripples out from it, to invite the press, with its pulsing middle and four
  glints running along it, the same length at Medium and High. At both the eye is trying to get
  out (`strainAt`, `uStrain`): every few seconds it strains, trembling, bulges open round one
  place far enough to glimpse its iris and dark pupil, rays of light forcing out, and is
  slammed shut with a flash. Medium does it gently and less often (no tear, no jolt); High
  harder, with a tear and a jolt as it slams, and more round it even at rest: sparks drifting
  off it, rays always flickering, waves running both ways, six glints. One shader body in both
  files with the amounts as constants at its head (TREMBLE, BULGE, RAYS...): Medium and High
  differ in how much happens, not in what. Aloe wanted it thin, tiny-charactered and
  enticing.
  Aloe found the shut lids drawn as dithered lines "cheap"; keep the idle state soft. One press on the page away from controls sends a ripple out
  from the press (`ripple`, `rouseEye` in portfolio.js) and calls the eye's `rouse()`: the lids
  open on a plain ball, the skin draws back to leave just a circle, and then the build and waking
  play. The plain ball
  is held no brighter than the eye awake: at High it used to white the screen out.
- Each look keeps to its level's budget: Medium little, High what it
  must. Measure a change against the plain level before keeping it.
- Every look has to hold up at any size and shape, from a folding phone to an ultrawide monitor.
- No lettering in backdrops, and no Japanese or other Asian-styled lettering anywhere.
