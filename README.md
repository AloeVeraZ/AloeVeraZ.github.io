[![Portfolio homepage with oversized cream typography, glass controls, and an animated space backdrop](docs/images/portfolio-hero.webp)](https://aloeveraz.github.io/)

<div align="center">

# Angelo Demetroulakos
**Mechanical Engineering & Robotics Portfolio**

Robots, mechanisms, and things I built from scratch — presented through glass, oversized type, and a living night sky.

[**Explore the portfolio ↗**](https://aloeveraz.github.io/)

</div>

## The look

Near-black backgrounds. Warm white lettering. Ice-blue accents. Barlow Condensed headlines paired with Inter body text. Translucent glass cards and a floating navigation bar catch the light over stars, planets, and black holes.

The site feels like a window into space, with the engineering work in the foreground.

| Detail | What gives it its character |
| --- | --- |
| **Glass & light** | Thin illuminated rims, frosted surfaces, and translucent buttons let the sky show through the interface. |
| **Scale & type** | Oversized condensed headings give the page its silhouette; quieter body text, small labels, and blue accents organize the details. |
| **Motion & depth** | The cosmic backdrop moves behind the page while cards respond to the cursor. Animated transitions connect the different looks. |
| **Images & space** | Large build photos sit inside a consistent card layout, with generous gaps between sections and compact tags for the technical details. |

The site chooses **High, Medium, or None** using graphics support and measured frame times. Sustained slow frames lower the effects. When performance recovers, the page can try a higher level again. **Display settings** in the footer shows the current level and lets you set a maximum for the tab or return to automatic selection. None keeps the portfolio on solid black without background animation or cracks.

## The work

![Featured engineering projects displayed as glass cards with build photos](docs/images/portfolio-projects.webp)

I'm a Mechanical Engineering Technology student at City Tech in New York City. I design mechanisms, build robots and devices, and work through the CAD, fabrication, electronics, and programming that make them run. This portfolio brings the finished builds together with the experiments, revisions, and lessons behind them.

- **Robotics & mechanisms** — swerve drivetrains, FTC competition robots, custom odometry pods, and club builds. These projects explore how mechanical design, sensors, and control software work together to make robots move accurately and reliably.
- **Devices & fabrication** — a custom CoreXY printer in development, an ESP32 digital camera, live NYC subway displays, and an animated electronic keychain. Each combines electronics and programming with CAD, printed parts, and physical assembly.
- **The process behind them** — CAD, source code, build photos, videos, and project write-ups that explain the original problem, design decisions, testing, and results, including the revisions made when a mechanism or prototype did not work as intended.
- **Experience & learning** — City Tech coursework, NYC FIRST internships, materials research, mentoring, and awards. The work spans engineering drawings, CNC toolpaths, machining, MATLAB, and helping other students build and understand their own robots.

The page moves from an introduction and About Me into Skills, Featured Projects, the project archive, and Contact. Featured cards open detailed project sheets over the page; archive folders group personal, work, club, research, and class projects into browsable collections. You can explore a build and return to where you left off.

## Alternate looks

Medium and High have two backdrops, Eye and Space. Click a crack in the background, or open **Display settings** in the footer and double-click or double-tap the slider. Pressing **Enter** on the focused slider does the same thing. The crack opens to white and reveals the other scene. Reduced-motion visits switch directly.

### The eye · High effects

![High-effects eye: a giant violet and pink iris with luminous fibres, visible dithering, and purple glass controls behind the portfolio](docs/images/portfolio-eye-high.webp)

**Violet light · Pixel texture · Living anatomy**

A giant eye fills the background with moving iris fibres, lit veins, sparks, and a flowing aura. Visible dithering, separated color channels, and light bleeding across the image give it the feel of a glowing digital display. Purple glass controls and luminous lettering carry that palette into the portfolio itself.

On Medium and High, the eye starts asleep until you click the background. Medium draws a WebGL character eye. High adds moving fibres, veins, sparks and bloom. Double-click the visible eye to tint the iris and have it follow your cursor for ten seconds.

### Space

Space shows a moving galaxy and orbiting objects. High adds more detail, depth and motion. Switching back through a crack returns to the resting eye while keeping your place in the portfolio.

## Behind the site

Built from scratch with **HTML, CSS, and JavaScript**, hosted directly on **GitHub Pages**. There is no framework, package installation, or production build step.

- **Structure:** `index.html` provides the page sections, navigation, and project-sheet shell. It includes initial text so the page can show useful content before the data loads.
- **Content:** `portfolio-data.json` holds the profile, headings, skills, collections, projects, and links. `portfolio.js` fetches it and builds the cards, galleries, project sheets, and other interactions.
- **Design:** `portfolio.css` defines the layout, typography, footer controls, responsive rules, and transitions. `navbar.css` handles the floating navigation. `glass.js` supplies the glass effects.
- **Backdrops:** `cosmos.js` draws the animated space scene. Medium and High load their respective eye scripts and styles on demand.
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
