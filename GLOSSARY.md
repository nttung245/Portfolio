# A Star System

Tung Nguyen's portfolio as a star system around a black hole, laid out like the openrouter.ai homepage and shot like Interstellar: seven Planets on tilted orbits, the skills drifting around them, and a camera that flies down to whichever Planet the visitor picks (ADR 0008).

## Language

**Galaxy**:
The whole view: the black hole and its Disk at the centre, the Orbits, the Planets and the skill Sprays.
_Avoid_: universe, scene, background

**Black hole**:
The centre of the Galaxy, ray-traced so light bends round it. It is also the only sun: every Planet is lit from it.
_Avoid_: logo, Gargantua

**Disk**:
The accretion disk around the Black hole: hot white at the inner edge and rust at the outer, flowing faster near the middle.
_Avoid_: ring, halo

**Chapter**:
One part of the portfolio, holding one Topic and numbered in Roman numerals (I to VII). It reads on the left of the shot once its Planet is reached.
_Avoid_: section, page, Poster

**Topic**:
The resume-style name of a Chapter: Profile, Objective, Experience, Playground, Skills, Education, Contact. It is the only name a Chapter or Planet ever shows, and its id is the address (`#experience`).
_Avoid_: section name, title

**Planet**:
A Chapter's world on its Orbit, each with its own surface: a dusty blue home world for Profile, an amber giant, a water world, a rust world, an ice world, a violet giant, and a desert world for Contact.
_Avoid_: node, sphere, card

**Orbit**:
A Planet's tilted ellipse around the Black hole. Its radius, in Schwarzschild radii, sets the clock rate the HUD shows on landing.
_Avoid_: ring, track

**Spray**:
A skill drawn as in OpenRouter: a small dark disc with its monogram and a burst of dots, drifting on the outer Orbits.
_Avoid_: node, star, bubble

**Orbit view**:
The default view: the Galaxy from afar, with the name and three numbers on the left, labels beside the Planets and the Chapter bar at the bottom.
_Avoid_: home, overview, Switcher

**Landing**:
The camera's flight from wherever it is to just above a Planet's surface, with the Black hole rising over the horizon. Letterbox bars close during it, and the Title card plays near its end.
_Avoid_: zoom, transition, open

**Title card**:
The Chapter's number and Topic, set large in the lower third as the Landing ends, as a film names a place.
_Avoid_: heading, banner

**Letterbox**:
The black bars that close to 2.39:1 while the camera travels and stay, a little wider open, while a Chapter reads. They carry the HUD.
_Avoid_: bars, frame

**HUD**:
The mono read-outs: mission time, the observer's distance and clock rate in the Orbit view, and a Chapter's Orbit and time dilation in the Letterbox.
_Avoid_: status bar, debug

**Intro**:
The homepage opens close to the Disk. “Begin the mission” pulls back to Orbit view. The stellar-collapse Intro can also be played at `/?intro`.
_Avoid_: splash, loader

**Ink**:
The text colour: warm white.
_Avoid_: foreground

**Accent**:
The single highlight colour: amber, the colour of the Disk.
_Avoid_: brand colour, primary

**Governor**:
The part of the engine that holds the frame time by changing the render resolution as the GPU load changes.
_Avoid_: auto-quality, throttle
