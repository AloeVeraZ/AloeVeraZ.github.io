# How the page looks

The rules for anyone changing the front end: which face, which size, which gap, which colour.
Every number here is a token in `portfolio.css`'s `:root` (copied into `page.css` for the
policy pages and 404). Use the token, never the number: a change to the look is then one edit.
The words themselves, the eye and the sky have their own rules in `CLAUDE.md`.

## Faces

Three faces, all from one design family (GitHub's Mona Sans set), so they share their
proportions and their cut. Self-hosted, built by `tools/build-fonts.py` into `fonts.css`.

| Token | Face | Weight | Used for |
|---|---|---|---|
| `--font-display` | Hubot Sans, condensed (`wdth` 75) | 800, capitals | Names: the hero name, section titles, card and project titles, sheet headings |
| `--font-text` | Mona Sans | 400; 550-600 for controls | Sentences, and the words on controls: nav, link cards, buttons |
| `--font-label` | Martian Mono, narrow (`wdth` 87.5) | 500, capitals, tracked | Labels only: a folder's number, a card's category, tags, dates |

The fourth is the eye's own: the characters it is drawn in are the system monospace on a canvas
(`portfolioGlyphs`). That is art, not type; leave it alone.

- Nothing else. No Inter, no Space Grotesk, no serif for "elegance", no script, no Asian-styled
  lettering. The 3D room keeps its own Inter for canvas labels in `cad/fonts.css` (and `crew.js`
  loads it by URL); nothing on the 2D page may use it.
- Pick by role, not by look: if it names a thing it is display, if it is read as a sentence it is
  text, if it sorts or tags a thing it is a label. A label is never a sentence, never an eyebrow
  over a heading, never a link or a cue. The line under the hero name, an About card's
  "Education" and a folder's "Open" are Mona Sans in sentence case.
- No italics, no serif, no gradient type, no negative tracking on body text or the nav.
- Swapping a face is an edit to the token and to `tools/build-fonts.py`, then
  `tools/measure-faces.js` for the new `--face-*` metrics. Nothing else names a face.

## Sizes

One scale (`--type-*`); a new piece of text takes the role it plays, not a new size.

| Role | Token | Size |
|---|---|---|
| Hero name | set on `.hero-name` | 72-164px |
| Section title | `--type-section` | 44-112px |
| Sub-section (the archive) | `--type-subsection` | 38-72px |
| Sheet title / sheet heading | `--type-sheet-title` / `--type-sheet-heading` | 32-56px / 26-40px |
| Card title | `--type-card-title` | 26-32px |
| Lead (the bio) | `--type-lead` | 18-24px |
| Intro under a title | `--type-intro` | 16-18px |
| Card copy, controls | `--type-small` | 15px |
| Meta, captions | `--type-meta` | 14px |
| Label (mono) | `--type-label` | 13px |

Two voices, far apart: names at 26px and up, sentences at 14-18px. Nothing sits between them
to blur the two. Labels stay small: a mono label shouts at any size over 15px.

## Leading: one per role

| Token | Value | For |
|---|---|---|
| `--leading-text` | 1.5 | Every sentence anywhere: the bio, cards, sheets, policy pages, captions, labels |
| `--leading-title` | 1.1 | A title that may wrap to two lines (card titles, sheet headings) |
| `--leading-display` | .84 | The big capitals: hero name, section titles, the numbers in a sheet |

So the gap from one line to the next is the same in every paragraph of the site, at its size.
Never write a bare `line-height`: set `--lh: var(--leading-…)` and `line-height: var(--lh)`.

Every block of type is trimmed to its letters (cap height to baseline: the "leading trim" block
in `portfolio.css`) so a gap written in CSS is the gap you see. A new element with text goes into
the trim list for its face (display, text or label); a new face needs `tools/measure-faces.js`.

## Spacing

Spacing comes from one ladder (`--space-1` … `--space-9`: 4, 8, 12, 16, 24, 32, 48, 64, 96px)
through the rhythm tokens, which say what the gap is *between*:

| Token | Size | Between |
|---|---|---|
| `--rhythm-label` | 12px | an eyebrow and the title it names |
| `--rhythm-heading` | 16px | a title and the line under it |
| `--rhythm-rule` | 16px | a rule in a card and what is either side |
| `--rhythm-block` | 24px | one block and the next inside a section (also `--gutter`, `--pad-card`) |
| `--rhythm-header` | 48px | a section's header and its content |
| `--rhythm-section` | 48-96px | one section and the next |

- **Every seam between sections is the same.** From the last thing a section shows to the next
  section's eyebrow is `--rhythm-section`, at every width: 48px on a phone, 86px at 1440, 96px
  wide. The hero's last row of links to "Overview" is the same gap as the Education card to
  "Toolkit".
- A section's last thing is what it shows last: the cards, or on a phone the dots under them.
  The dots belong to the cards (one `--space-4` under them); they never stretch the gap.
- No literal `margin`, `padding` or `gap` in rem or px. The exceptions are hairlines (`-1px`
  overlaps) and the backdrop art.
- Check with numbers, not eyes: measure seams at 280, 390, 1440 and 2560 (the sections are
  `content-visibility: auto`, so render them all first or the off-screen ones read wrong).

## Colour

The page is near black, off-white and warm greys. Purple is the one accent, used solid and
rarely.

| Token | Value | For |
|---|---|---|
| `--bg` | #080808 (`#040209` behind the eye) | The page |
| `--surface` | #111111 | Every card, sheet, button and bar: solid, never see-through |
| `--surface-hover` / `--surface-press` | #1b1b1b / #262626 | A control under the cursor / pressed |
| `--ink` | #f7f4ed | Titles, nav, the words on controls, links |
| `--ink-soft` | #dedee0 | Sentences read at length: the bio, a sheet's summary and copy |
| `--muted` | #b4b1a9 | Secondary text: intros, card copy, tags, dates, footer, hover on text links |
| `--line` | ink at 16% | Every border and rule |
| `--line-strong` | ink at 42% | A border under the cursor |
| `--accent` | #b49cff | Focus rings and nothing else on the 2D page (8.4:1 on the page) |
| `--tint` | #cdbcff | The eye's lilac, lighter, on the small labels only: dates, tags, categories, folder numbers, the hero line and a case study's line labels. Never on headings or sentences |

- Purple belongs to the eye, its press tint and a focus ring. No blue, no cyan, no second accent.
- No gradients outside the eye and its art (and the band of light that crosses "Explore Projects" until it is pressed), no coloured glow, no neon edge, no gradient text.
- Text is at least 4.5:1 on whatever it stands on; a focus ring at least 3:1.
- A new colour is a token with a comment saying what it is for, or it is not added.

## Surfaces

- A surface is a solid `--surface` fill and a 1px `--line` border. No frosted glass, no
  `backdrop-filter`, no blur, no decorative shadow. `glass.js` is gone.
- One corner for everything: 8px (`--radius-surface`, `--radius-control` and the rest all
  point at `--radius-floor`).
- No card inside a card: inside a sheet, parts are separated by a rule and space.
- The bar at the top has no surface until the page is scrolled or the menu is open.

## Motion

- A project card grows into its sheet: 400ms easing out from the card's own rectangle, and
  shrinks back into the same slot in 300ms easing in when it closes, if the card is still on
  screen (`aimSheetAt`). With no card to come from it only fades.
- The phone menu grows out of its button's corner in 250ms (scale and opacity; its height switches at once).
- Every control answers a press within 100ms (`.is-pressed`, `setupPressFeedback`): darker
  fill, a slight push in.
- On a mouse or trackpad, the near edge of an About, Skills or project card tilts toward
  the pointer, up to 4° vertically and 5° horizontally. It settles flat on exit or scroll.
  Other controls change a border or fill. Sections stay still on scroll.
- One thing moves at a time; staggers 30-80ms. Animate transform and opacity only; no live blur.
- Reduced motion: the sheet crossfades, everything else is instant; press feedback stays.
- The eye's own motion is its own (`CLAUDE.md`) and none of this applies to it.

## Controls

- Every control is a squared box with the 8px corner (`--radius-control`): link cards, buttons,
  arrows, close buttons, the menu toggle.
- **No pills and no circles**, anywhere: not `999px`, not `50%`, not on a badge or a dot.
- A link card is an icon beside its word, in `--font-text` at 15px, weight 550, sentence case,
  a 1px `--line` border, `--control-size` tall. Never an icon alone without its word on screen.
- The nav is plain text set like the name in the corner: no boxes, no underline bars, no pills.
  Hover turns it `--muted`.
- No gloss, no gel, no drop-shadow glow, no glassy pill behind a control. Hover changes the
  border or the fill, nothing more. An arrow on a button only where it opens somewhere else.
- Every link is rendered from the data (`{ type, label, url }`); its words are never typed into
  HTML or JS (`CLAUDE.md`).
- **No words leave their box**, at any width (Aloe): a boxed label wraps onto more lines, and a
  word too long for its box breaks inside it (`overflow-wrap: anywhere; min-width: 0;
  max-width: 100%` on buttons, tags, badges and link cards). Nothing is `white-space: nowrap`
  inside a box unless it is sure to fit. The 3D room does the same in `cad/viewer.css`,
  stacking one-word-of-two names ("Motion/Module") at the capital.

## Flat UI in the 3D room

The room's flat things (its cards, panels, buttons, chips, hints and loading bar, in `cad/**`)
look like the 2D page's. Reuse these tokens, or their values where `cad/viewer.css` can't reach
`portfolio.css`:

| What | Token | Value |
|---|---|---|
| Corner of a control (button, chip, tag, close, arrow) | `--radius-control` | 8px (`.5rem`) |
| Corner of a panel or card | `--radius-surface` | 8px (`.5rem`), the same as a control |
| Bars and marks (progress, carousel marks, icon lines) | none | square ends, radius 0 |
| Border | `--line` | 1px, `rgba(247,244,237,.16)` |
| Surface | `--surface` | `#111111`, solid: no glass or blur |
| Words | `--ink`, `--ink-soft`, `--muted` | `#f7f4ed`, `#dedee0`, `#b4b1a9` |
| Accent | `--accent` | `#b49cff`, focus rings only; no blue |
| Label (tag, chip, date, number) | `--font-label`, `--type-label` | Martian Mono 500, 13px, capitals, tracking `.06em`; never a sentence or cue |
| Button and link card | `--font-text`, `--control-size` | Mona Sans 550 at 15px, sentence case, icon beside its word, 44px tall, 1px `--line` border |
| Heading on a card | `--font-display` | Hubot Sans 800, condensed, capitals |
| Paragraph | `--font-text` | Mona Sans 400 at 16px on 1.5 |
| Spacing | `--space-1` to `--space-9` | 4, 8, 12, 16, 24, 32, 48, 64, 96px; card padding and gutter 24px (16px on a phone) |

Same rules as the page: no pills or circles on anything that isn't background art, no side
stroke on a card, no italics, no label that repeats its heading.

## Pictures in a project page

- Each picture stands with the paragraph it belongs to, its caption under it, floated right
  at the start of that paragraph with the words wrapping round both. One picture to a
  paragraph, and the next only once the words have run past the last, so they spread down
  the page (`placePictures` in portfolio.js measures the laid-out words to decide). Never a
  column of pictures beside blank space.
- A picture ends with its own section's words (48px of slack), never running into the next
  section: it is made smaller, down to 65% of its width, if that is what it takes. A case study's
  iteration counts as one section, all its lines together.
- From 900px a detail section stands on the overview's three columns: heading, words, picture. The
  picture is one column wide and keeps the column's left edge when it is made smaller. The section
  holds it, so there it may run 192px past its words: at 48px most sections were too short for
  their own picture, and it stood at the end of the page instead. A picture there never moves on
  to another section: its own, or the row at the end.
- Pictures with no room left stand together in a captioned row after the last words (before a
  class's "Want to see more?"), never between paragraphs, each as wide as its shape so the ones
  side by side are one height and a tall one leaves no hole. A page with far more pictures than
  paragraphs ends in that row: trim its pictures in the data rather than wedging them in.
- From 900px the lead picture stands on the title's left edge at its own shape, the summary right
  beside it. No picture or player is taller than the sheet shows at once (`--picture-max`).
- On a phone each paragraph gets at most one picture, before it, at full width.

## What reads as generated

Things to keep off the page, because they are what a template or a generator reaches for:

- Inter, Space Grotesk, Poppins or a geometric sans everywhere; a serif headline "for class".
- Pills, rounded-full buttons and badges, icon-in-a-circle, gradient borders.
- Purple-to-blue gradients on text, glows behind cards, frosted glass, cards that lift or tilt
  under the cursor, sections that slide in on scroll.
- A kicker over a title that says it again, "01 / 02 / 03" numbering, three equal cards with
  an icon on top. A label stays only where it tells the reader something its heading doesn't
  (an About card's "Education"). The section kickers, the sheet's kickers, the "main parts"
  numbers and the write-ups' "What it was" were taken out for this.
- A coloured stroke or accent bar down one side of a card or block. Separate with space and
  the heading alone.
- Italics, and above all subheadings in an italic serif. The site uses none.
- Emoji as icons, sparkle marks, pulsing dots, marketing copy, centring everything; ` · ` as a
  separator in copy (a comma or a new line).
- Gaps that differ by a few pixels for no reason; line spacing that changes from card to card.

## Before you keep a change

1. `python tools/check-data.py` (and `--fix` if first-paint copy changed).
2. Look at 280, 390, 1440 and 2560 wide, at None, Medium and High, with the eye asleep and awake.
3. Measure the section seams and a paragraph's line pitch; they should match the tables above.
4. Bump the `?v=` on any stylesheet or script you changed, on every page that loads it.
