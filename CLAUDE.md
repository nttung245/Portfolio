# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Shared agent rules (Bun only, keep both Vite plugins, verify with `bun run build`) live in AGENTS.md:

@AGENTS.md

## Commands

The only scripts are `bun run dev` and `bun run build`. The repo has no test runner, linter, formatter, or `tsconfig.json`, so the build is the only automated check. Vite strips TypeScript types without checking them, which means code with type errors still builds. To serve the production bundle locally, run `bunx vite preview` after building.

If `bun run dev` exits with `ENOSPC`, the machine has run out of inotify watchers; `CHOKIDAR_USEPOLLING=true bun run dev` works around it.

To check performance, open the page with `?perf` (or press P) for a HUD of fps, frame time p95, GPU time and the render resolution. `?scale=0.6` pins the render resolution and `?out=1.5` the output resolution, so two changes can be compared at equal cost; `?notimer` runs the governor as Safari would, without GPU timers. Test high-DPI screens with a Playwright context at `deviceScaleFactor: 2`. GPU timings on a laptop iGPU are only meaningful while the machine is otherwise idle: under CPU load the iGPU stays at low clocks and reads two or three times slower.

## Design language

The site is a star system around a black hole, laid out like the openrouter.ai homepage and shot like Interstellar (ADR 0008). The default Orbit view shows the Galaxy: seven Planets, one per Chapter, on tilted Orbits around a ray-traced Black hole, with the skills as Sprays on the outer Orbits. Choosing a Planet plays a Landing: Letterbox bars close, the camera flies down to just above the Planet with the Black hole rising over its horizon, a Title card names the Chapter, and the Chapter reads on the left. `GLOSSARY.md` defines the vocabulary (Galaxy, Black hole, Disk, Chapter, Topic, Planet, Orbit, Spray, Orbit view, Landing, Title card, Letterbox, HUD, Intro, Ink, Accent, Governor); use those words in code and conversation.

Ink is warm white and the one Accent is amber. Display lines are Jost, uppercase and tracked; body text is San Francisco on Apple devices and Inter elsewhere; the HUD and labels are IBM Plex Mono. Motion is slow and filmic: springs, long eases, a floating camera. Nothing steps, glitches or stretches type.

`docs/adr/` records decisions that are easy to undo by accident; 0008 is the current one, and 0001 to 0007 (the earlier day-cycle and iOS designs) are superseded.

## Architecture

**One page, no router.** `main.tsx` loads the self-hosted fonts and rewrites paths and hashes from older versions of the site (`/experience`, `#midday`, `#about`, …) to the matching Chapter's hash with `chapterIndex`, which knows the old Time slot ids. An open Chapter's address is its Topic id (`#experience`); the bare address is the Orbit view. `vercel.json` rewrites every path to `index.html` and caches the hashed files in `/assets/` for a year. Pushing a branch makes a Vercel preview; merging to `main` deploys production.

**React renders the shell; the engine runs it.** `components/Galaxy.tsx` renders the static DOM (canvases, header, the opening copy, the Chapter bar, Letterbox, panel, Title card, Intro) and calls `startGalaxy()` from `galaxy/engine.ts` in an effect. The engine finds those elements by id, drives everything that moves, and returns a cleanup that aborts its listeners, stops the loop and the sound, and drops the GL context.

**Data lives in two files.**
- `src/app/content.ts`: all portfolio text, including the galaxy's own lines (`galaxy`, `heroStats`). Edit copy there.
- `src/app/galaxy/chapters.ts`: the seven Chapters in order, each with its Planet's Orbit radius, size, surface type and starting phase, and the HTML for its panel, built from `content.ts`. It also holds the legacy address map.

**Rendering** (`galaxy/shaders.ts`, WebGL 2, linear HDR):
- **Scene.** It marches Schwarzschild geodesics (r_s = 1, `a = -1.5 h² r / |r|⁵`) for the lensed Disk and sky.
  - Rays that never come within 12.5 r_s bend analytically. The straight stretch down to r = 14 is skipped with its bend added in closed form, and a ray leaves the march once it is outbound past 14.
  - Planets use a straight-ray hit. Their edges are anti-aliased analytically: a ray within half a pixel of a limb takes that share of the Planet and passes the rest to what lies behind.
  - The photon ring is placed by impact parameter (b ≈ 2.63) and kept about a pixel wide, so it stays a clean line at any distance.
  - The Disk's turbulence and the galactic band are baked into textures once at start. Two flow layers re-seed and cross-fade so the Keplerian shear never smears.
  - Stars sit on a cube map so they stay round, and are sized in screen pixels.
- **Accum.** Temporal accumulation with 16-sample Halton jitter. History is reprojected by direction through last frame's camera, then clipped to the 3×3 neighbourhood's mean ± 1.25σ. It is relaxed during flights for a little shutter blur.
- **Bloom.** A 13-tap downsample and tent upsample chain, plus a faint anamorphic streak.
- **Final.** A Catmull-Rom upscale clamped to the nearest texels (only when the scene is noticeably smaller than the output), chromatic fringing near the edges, an ACES curve, a natural vignette and 24 fps grain.
- Never tone-map before Final.

**Frame budget.** Output is drawn at device pixels (up to 2×, within about 6 MP), and the scene may render up to that (within about 4.2 MP), so a retina screen is not stuck at half resolution.
- **With GPU timers.** The Governor reads GPU time from `EXT_disjoint_timer_query_webgl2` and holds it in an 8–12 ms band by changing the render scale every 200 ms, from 40% up to the output resolution.
- **Without timers** (Safari, some Macs). It watches for missed 60 Hz frames each second: it backs off and remembers that size as a ceiling for 20 s, and otherwise creeps up.
- **Compositor-bound.** If frames keep missing while the GPU has room, the compositor is the bottleneck. After two bad 2.5 s windows the output drops half a step (2× → 1.5× → 1×), and after 20 s of clean frames it tries one step back up. A failed retry holds off for a minute.
- Targets are allocated once at the largest size, and every pass draws into and samples a sub-rectangle (`region()`, with uv clamping). A resolution change therefore costs nothing and keeps the history.
- Do not reallocate targets per change, allocate in the overlay loop, put `backdrop-filter` over the canvas, or build DOM mid-flight.
- Chapter panels are built once while the browser is idle, with their images decoded ahead.

**Overlay.** A 2D canvas, projected with the same camera, draws the Orbit lines (hidden behind the shadow), the Sprays (each pre-rendered to a sprite), and the hover reticle. Planet labels are DOM buttons moved by transform, and they fade near the opening copy.

**Camera.** In the Orbit view, yaw, pitch and distance follow critically damped springs, with a slow drift, a floating wobble, pointer parallax and drag with a flick.
- A Landing interpolates in cylindrical coordinates round the hole, so it never cuts through it. It lifts at mid-flight, banks into the turn, widens the lens at speed and shakes slightly, on a long ease (`cubic-bezier(0.6, 0, 0.12, 1)`).
- The landing camera sits 13% of a radius above the Planet, tilted so the Black hole clears the limb, and its composition is set in screen terms.
- Orbits slow to a stop while landed.

**Sound.** WebAudio only, off until the visitor turns it on, and remembered.
- An organ pad of additive pipe tones moves through four chords.
- A rumble follows camera speed, and a whoosh plays on each flight.
- A clock ticks while landed, slowed by `1/sqrt(1 - 1/r)`.

**Assets and loading.** Inter, Jost and IBM Plex Mono come from Fontsource; only the subsets a page needs download. There is no third-party request. The profile photo and the Playground renders are imported through `content.ts` and load when the browser is idle. The live Agent Arena worlds are links only. `my_avatar.jpg`, the CV PDF, `music/`, `portfolio-assets/` and `abdul-reference.html` stay in the repo, but the site does not use them.
