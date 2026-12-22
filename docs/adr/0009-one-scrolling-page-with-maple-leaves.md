# The portfolio is one scrolling page, with maple leaves in autumn colours

This replaces ADR 0008: the black hole, the Planets, the Landings and the film grade are gone. The portfolio is a single page on off-white paper that scrolls from the Cover through Work and About to Contact. Its character comes from a maple leaf Mark, a Canopy of autumn leaves over the Cover, and small leaves that fall now and then.

It shipped in PR #14 on 17 December 2026. The PR records what changed but not why the star system was dropped, so that reason is missing here.

- **The page scrolls, and everything is on it.** ADRs 0004 and 0008 each hid the content behind something to open, first a Card and then a Planet. Now a visitor reads by scrolling, and only finer detail, such as a Project's Technical details, is folded away.
- **Old addresses still work.** Links from the day-cycle and star-system versions lead to the matching Section. Playground was retired, and its links lead to Work.
- **The Canopy is drawn in WebGL, and everything else in pictures, SVG and CSS.** Only the Canopy needs it: about 3,200 leaves each turn on their own stalk, which CSS cannot do smoothly. A version that swayed whole pictures in CSS looked false, because the Limbs moved too. A visitor without WebGL 2, or with reduced motion, sees the same Canopy as a still picture, never an error message.
- **Four Projects show the work.** Each has a Figure: a personalized sign, a question screen, a diagram and a flight replay. The question screen imitates a private product, so its company and data are invented and the page says so.
- **All motion can be stopped.** A button on the Cover pauses it, and the device's reduced-motion setting turns it off. The page has to read well as a still.
- **The look is autumn.** The page shipped in blue, with lines waving across the Cover and three leaves etched in outline. On 22 December 2026 the colours changed to those of a real maple leaf: red, orange, gold and some green. The lines gave way first to a Branch of four large leaves, and the same day to the Canopy.
- **The leaves are drawn, not photographed.** `scripts/draw-canopy.py` makes them and grows the twigs they hang from, so there is no photo licence to keep track of.
- **There is one light palette.** The site has no dark version and does not follow `prefers-color-scheme`, as in ADR 0002.
- **Type.** Body text is Georgia, headings and controls are Inter, and dates are IBM Plex Mono. Jost went with the star system.
- **Sound is still synthesized and opt-in.** A quiet pad moves slowly through four chords, as before, but the rumble, the whoosh and the clock are gone.

The star system's code was deleted on 22 December 2026, after nothing had used it since PR #14. It was last live at commit `fee99f6`, where `CLAUDE.md` also documents its engine.
