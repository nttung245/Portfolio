# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Shared agent rules (Bun only, keep both Vite plugins, verify with `bun run build`) live in AGENTS.md:

@AGENTS.md

## Commands

The build is the only automated check: the repo has no test runner, linter, formatter or `tsconfig.json`. Vite strips TypeScript types without checking them, so code with type errors still builds. After a build, `bunx vite preview` serves the production bundle locally.

If `bun run dev` exits with `ENOSPC`, the machine has run out of inotify watchers; `CHOKIDAR_USEPOLLING=true bun run dev` works around it.

Pushing a branch makes a Vercel preview; merging to `main` deploys production.

## Current design

The live page is the maple portfolio (PR #14): one scrolling page with a maple branch in autumn colours and leaves that fall now and then. It is `main.tsx` → `App.tsx` → `components/{Cover,Branch,FallingLeaves,MarginLines,Work}.tsx`, with the Work figures in `components/figures/`. `index.css` styles it and imports `tailwind.css`, `cover.css` and `figures.css`.

`GLOSSARY.md` names the parts of the page (Cover, Rail, Branch, Margin lines, Guides, Paused and others); use those words in code and conversation. ADR 0009 in `docs/adr/` is the current design. ADRs 0001 to 0008 are superseded and describe designs whose code is gone.

## Architecture

**Addresses.** There is no router; sections are anchors on one page. `main.tsx` turns paths and old hashes (`/experience`, `#midday`, `#playground`) into the matching section hash, using its `sections` and `aliases` lists. A new section needs its id in `sections` before `/its-id` will work. `App.tsx` scrolls to the hash again after mounting, because the anchors do not exist when the page first loads. The `#research` anchor is an experience's `id` in `content.ts`, not markup in `App.tsx`.

**Navigation.** The links are the `navigation` array in `Cover.tsx`, but the marker beside the active link is placed by the `--row` rules in `cover.css`, which name each `href`. Adding or reordering a link means changing both.

**Text.** Portfolio text lives in `src/app/content.ts`. Two places repeat facts from it by hand and need the same edit: the cover paragraphs in `Cover.tsx`, and the title, description and Open Graph tags in `index.html`.

**Figures.** A project in `content.ts` names its `figure`, and `Work.tsx` maps that name to a component.
- `Ask.tsx` imitates a private product. Keep its company and data invented, and keep the product and its customers unnamed.
- `src/assets/hiagi-{wide,tall}.svg` are exports of `docs/diagrams/*.excalidraw`. Edit the source in Excalidraw, then export it as SVG with embedded fonts and no background. The alt text in `Diagram.tsx` describes the same steps.
- `flights.json` holds two real recordings of the trained policy from NT549-Project (run `PPO_Run_20260527_052819`, test engines, seeds 26 and 12), with one entry per simulated cycle: altitude in steps of 500 m, fuel out of 225, and action 0 cruise, 1 descend, 2 climb. The sentences in `endings` in `Flight.tsx` describe these two flights.
- Figures respond to their own width through container queries, not the window breakpoints.

**Layout.** `--left`, `--gutter`, `--start`, `--measure`, `--right` and `--top` on `:root` in `index.css` define one column grid, shared by the navigation rail, the vertical guides, the intro and every `.spread` section. The breakpoints (1050px and 740px) redefine these variables, so position new elements with them.

**Styles.** Styling is plain CSS in `index.css`, `cover.css` and `figures.css`; Tailwind supplies its reset and `sr-only`. These rules are unlayered, so they beat a Tailwind utility that sets the same property, whatever the specificity.

**Type and colour.** Body text is Georgia, headings and controls are Inter, and dates are IBM Plex Mono. The accent has two strengths in `index.css`: `--accent` (coral red) is dark enough for small text, and `--accent-bright` (orange) is for bars, chart lines and other marks. It fails as a text colour on Paper. Some files repeat colours because they cannot read the variables: `public/maple.svg`, `MarginLines.tsx`, the HiAGI diagrams (sources and exports), the tint in `Artwork.tsx`, and the leaf palettes in `scripts/draw-leaves.py`. The link preview shows them too. `theme-color` in `index.html` repeats `--paper`.

**Motion.**
- `Branch.tsx` hangs four leaf pictures from their stem ends. Three transforms sit on three elements: `.leaves` (entrance), `.hang` (leaning with the pointer, and the shake when a leaf is pressed) and `.leaf` (the looping sway). Keep them separate, or one overwrites another. No script runs per frame.
- `FallingLeaves.tsx` starts a leaf on a random timer, or three when the branch is shaken (`App.tsx` passes the shake along). CSS moves it, again with one transform per element (`.fall`, `.sway`, `.tumble`).
- `play-state` in CSS does not reach the shake and the lean, so `Branch.tsx` pauses those itself.
- The pause button puts `.paused` on the root. That rule in `index.css` freezes the listed looping animations and removes every other one. Add a new loop to both of its selector lists, or it will jump to its unanimated state on pause.
- Scroll-driven animations sit inside `@supports (animation-timeline: view())`, so browsers without it show the finished state.

**Assets.** `public/maple.svg` is the favicon and the logo. The leaf pictures in `src/assets/leaves/` come from `uv run scripts/draw-leaves.py src/assets/leaves` (about 20 seconds; `--draft` for a quick look). If a leaf's `bend` changes there, its stem end moves, so update `ends` in `Branch.tsx`. The résumé is `my_picture/NguyenThanhTung_resume.pdf`, imported in `Cover.tsx`. The link preview is `public/portfolio-lines.jpg`, named by its full production URL in `index.html`. The page does not use `music/`, `portfolio-assets/`, `abdul-reference.html`, `public/portfolio-preview.jpg` or the images in `my_picture/`.
