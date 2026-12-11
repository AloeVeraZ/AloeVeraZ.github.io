[![Portfolio homepage with oversized cream typography, flat dark buttons, and a giant eye drawn in characters behind it](docs/images/portfolio-hero.webp)](https://aloeveraz.github.io/)

<div align="center">

# Angelo Demetroulakos
**Mechanical Engineering & Robotics Portfolio**

Robots, mechanisms, and things I built from scratch — presented in oversized type over an eye drawn in characters.

[**Explore the portfolio ↗**](https://aloeveraz.github.io/)

</div>

## The look

Near-black backgrounds. Warm white lettering and warm greys; purple only in the eye. Hubot Sans headlines paired with Mona Sans body text. Flat, solid cards with a thin border and a quiet navigation bar sit over a giant eye drawn in characters.

The engineering work stays in the foreground; the eye sleeps behind it until you wake it.

| Detail | What gives it its character |
| --- | --- |
| **Flat surfaces** | Solid near-black cards and buttons with a 1px border and one 8px corner; nothing frosted, nothing glowing. |
| **Scale & type** | Oversized condensed headings give the page its silhouette; quieter body text and small mono labels organize the details. |
| **Motion** | The eye builds and wakes behind the page; a project card grows into its page and shrinks back when it closes. |
| **Images & space** | Large build photos sit inside a consistent card layout, with generous gaps between sections and compact tags for the technical details. |

The site chooses **High, Medium, or None** using graphics support and measured frame times. Sustained slow frames lower the effects. When performance recovers, the page can try a higher level again. There is no setting for visitors. None keeps the portfolio on solid black without background animation.

## The work

![Featured engineering projects as flat dark cards with build photos](docs/images/portfolio-projects.webp)

I'm a Mechanical Engineering Technology student at City Tech in New York City. I design mechanisms, build robots and devices, and work through the CAD, fabrication, electronics, and programming that make them run. This portfolio brings the finished builds together with the experiments, revisions, and lessons behind them.

- **Robotics & mechanisms** — swerve drivetrains, FTC competition robots, custom odometry pods, and club builds. These projects explore how mechanical design, sensors, and control software work together to make robots move accurately and reliably.
- **Devices & fabrication** — a custom CoreXY printer in development, an ESP32 digital camera, live NYC subway displays, and an animated electronic keychain. Each combines electronics and programming with CAD, printed parts, and physical assembly.
- **The process behind them** — CAD, source code, build photos, videos, and project write-ups that explain the original problem, design decisions, testing, and results, including the revisions made when a mechanism or prototype did not work as intended.
- **Experience & learning** — City Tech coursework, NYC FIRST internships, materials research, mentoring, and awards. The work spans engineering drawings, CNC toolpaths, machining, MATLAB, and helping other students build and understand their own robots.

The page moves from an introduction and About Me into Skills, Featured Projects, the project archive, and Contact. Featured cards open detailed project sheets over the page; archive folders group personal, work, club, research, and class projects into browsable collections. You can explore a build and return to where you left off.

## The eye at High effects

![High-effects eye: a giant violet and pink iris drawn in characters behind the portfolio's flat cards](docs/images/portfolio-eye-high.webp)

A giant eye fills the background, drawn entirely in characters: moving iris fibres, lit veins and sparks, each cell of the screen taking the character that inks it about as bright as the eye is there. The purple stays in the eye; the page over it is flat near-black cards and warm white lettering.

On Medium and High, the eye starts asleep until you click the background. Medium draws a WebGL character eye. High adds moving fibres, veins, sparks and bloom. Double-click the visible eye to tint the iris and have it follow your cursor for ten seconds.

## Behind the site

Built from scratch with **HTML, CSS, and JavaScript**, hosted directly on **GitHub Pages**. There is no framework, package installation, or production build step.

- **Structure:** `index.html` provides the page sections, navigation, and project-sheet shell. It includes initial text so the page can show useful content before the data loads.
- **Content:** `portfolio-data.json` holds the profile, headings, skills, collections, projects, and links. `portfolio.js` fetches it and builds the cards, galleries, project sheets, and other interactions.
- **Design:** `portfolio.css` defines the layout, typography, footer controls, responsive rules, and transitions. `navbar.css` handles the navigation bar.
- **Backdrops:** Medium and High load their eye's script and styles (`iris.js`, `ego.js`) on demand; None loads neither.
- **Assets:** WebP photos, smaller card images, fonts, and icons are served from the repository. Project videos use YouTube embeds when opened.

Content and presentation are kept separate: adding a build usually means adding its media and a project record, while the shared rendering code gives it the same card and sheet layout as the rest.

<details>
<summary><strong>Run locally or edit the portfolio</strong></summary>

From the repository root:

```bash
python -m http.server 8000
```

Open [localhost:8000](http://localhost:8000). A local server is needed to load the project data.

Edit `portfolio-data.json` for content; use `portfolio-template.json` for the format. Validate with:

```bash
python tools/check-data.py
```

See the [maintenance guide](docs/MAINTENANCE.md) for file roles, media tools, design tokens, caching, and content editing, or the [performance tools](tools/perf/README.md) for browser checks.

</details>
