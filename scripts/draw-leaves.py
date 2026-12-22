# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "scipy", "pillow"]
# ///
"""Draw the maple leaves used on the page.

    uv run scripts/draw-leaves.py src/assets/leaves
    uv run scripts/draw-leaves.py /tmp/leaves --draft    (half the detail, much faster)

Each leaf hangs from its stem, with the middle lobe pointing down. The outline is a
chain of sharp teeth joined by inward curves, the veins run to those teeth, and the
colour spreads from the veins to the tips.
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

SIZE = 1000          # width and height of a finished leaf, in pixels
SCALE = 1 if "--draft" in sys.argv else 2   # drawn larger, then reduced
N = SIZE * SCALE
UNIT = N * .60       # length of the middle lobe
JOINT = np.array([N * .5, N * .315])   # where the stem meets the blade

# Per leaf: colours from the joint outwards, the share of green, and small differences in shape.
LEAVES = {
    "red": dict(seed=11, core="#e8a84a", middle="#ee7f38", tip="#dc3f35", patch="#a9a548", green=.34, vein="#d2434a", bend=.05),
    "gold": dict(seed=23, core="#f6cf78", middle="#f5b04a", tip="#ee8a38", patch="#d9b64e", green=.26, vein="#dc6a48", bend=-.07),
    "green": dict(seed=37, core="#c3c566", middle="#93b04c", tip="#e7b04c", patch="#7da544", green=.42, vein="#cf6a50", bend=.08),
}

# Lobes: angle from the middle, length, and width of the teeth. The outer pair is small.
LOBES = [(-96, .64, .92), (-47, .90, 1.0), (0, 1.0, 1.0), (47, .90, 1.0), (96, .64, .92)]
# Teeth of one lobe, from its left shoulder over the tip to its right shoulder: (along, across).
TEETH = [(.665, -.262), (.80, -.125), (1.0, 0), (.80, .125), (.665, .262)]
WAIST = (.50, .105)   # each lobe narrows here, before the pocket to its neighbour


def rgb(value):
    return np.array([int(value[i:i + 2], 16) for i in (1, 3, 5)], float) / 255


def smooth_noise(random, cells, detail=4):
    """Cloudy noise from 0 to 1."""
    total = np.zeros((N, N))
    for octave in range(detail):
        count = cells * 2 ** octave
        grid = random.random((count + 3, count + 3))
        total += nd.zoom(grid, N / count, order=3)[:N, :N] * .5 ** octave
    low, high = np.percentile(total, [1, 99])
    return np.clip((total - low) / (high - low), 0, 1)


def bezier(points, steps=40):
    t = np.linspace(0, 1, steps)[:, None]
    points = [np.asarray(p, float) for p in points]
    while len(points) > 1:
        points = [a * (1 - t) + b * t for a, b in zip(points, points[1:])]
    return points[0]


def direction(angle, bend=0.0):
    a = np.radians(angle)
    return np.array([np.sin(a) + bend, np.cos(a)])


def shape(random, bend):
    """Return the outline and the veins, both in units of the middle lobe."""
    chains, waists, veins = [], [], []
    for angle, length, spread in LOBES:
        angle += random.uniform(-3.5, 3.5)
        length *= random.uniform(.96, 1.04)
        along = direction(angle, bend * length)
        across = np.array([along[1], -along[0]])
        chain = []
        for u, v in TEETH:
            u += random.uniform(-.022, .022) if v else 0
            v *= random.uniform(.9, 1.12) * spread
            chain.append(along * u * length + across * v * length)
        chains.append(chain)
        waists.append([along * WAIST[0] * length + across * side * WAIST[1] * spread for side in (-1, 1)])
        curve = across * random.uniform(-.035, .035)
        main = bezier([(0, 0), along * length * .5 + curve, chain[2] * .985])
        veins.append((main, .0125 * length + .002, .0022))
        # Side veins leave in pairs, bend towards the tip and end at a tooth or near the edge.
        for start, tooth, reach in ((.40, 0, .93), (.62, 1, .95), (.44, 4, .93), (.65, 3, .95)):
            root = main[int(start * 39)]
            goal = root + (chain[tooth] - root) * reach
            middle = (root + goal) / 2 + along * -.018 * length
            veins.append((bezier([root, middle, goal]), .0052, .0014))
        for start, side, reach in ((.22, -1, .17), (.27, 1, .17), (.77, -1, .075), (.79, 1, .075), (.53, -1, .13), (.55, 1, .13)):
            root = main[int(start * 39)]
            goal = root + along * reach * .85 * length + across * side * reach * spread * length
            veins.append((bezier([root, (root + goal) / 2 + across * side * .012, goal]), .0034, .001))

    outline = []
    for index, chain in enumerate(chains):
        for a, b in zip(chain, chain[1:]):
            # The edge sags inwards between two teeth.
            inward = -(a + b) / 2
            inward /= np.linalg.norm(inward) + 1e-9
            sag = np.linalg.norm(b - a) * .46
            outline.append(bezier([a, (a + b) / 2 + inward * sag, b]))
        if index + 1 < len(chains):
            a, b = chain[-1], chains[index + 1][0]
            pocket = (a + b) / 2
            pocket = pocket / np.linalg.norm(pocket) * .43 * random.uniform(.94, 1.06)
            left, right = waists[index][1], waists[index + 1][0]
            lower = pocket * .92
            outline.append(bezier([a, (a + left) / 2 - a * .06, left, (left + lower) / 2, lower], 50))
            outline.append(bezier([lower, (right + lower) / 2, right, (b + right) / 2 - b * .06, b], 50))
    # Close the blade around the joint, like two shoulders.
    first, last = chains[0][0], chains[-1][-1]
    outline.append(bezier([last, last * .55 + np.array([.05, -.02]), np.array([.13, -.115]), np.array([.03, -.06]), (0, .0)], 60))
    outline.append(bezier([(0, .0), np.array([-.03, -.06]), np.array([-.13, -.115]), first * .55 + np.array([-.05, -.02]), first], 60))
    return np.concatenate(outline), veins


def to_pixels(points):
    return JOINT + np.asarray(points) * UNIT


def stroke(draw, points, start, end):
    """A line that narrows from start to end."""
    points = to_pixels(points)
    for i, (a, b) in enumerate(zip(points, points[1:])):
        width = (start + (end - start) * i / len(points)) * UNIT
        draw.line([tuple(a), tuple(b)], fill=255, width=max(1, round(width)))
        r = width / 2
        draw.ellipse([b[0] - r, b[1] - r, b[0] + r, b[1] + r], fill=255)


def mask(paint):
    image = Image.new("L", (N, N), 0)
    paint(ImageDraw.Draw(image))
    return np.asarray(image, float) / 255


def mix(a, b, amount):
    return a + (b - a) * amount[..., None]


def draw_leaf(seed, core, middle, tip, patch, green, vein, bend):
    random = np.random.default_rng(seed)
    outline, veins = shape(random, bend)
    blade = mask(lambda d: d.polygon([tuple(p) for p in to_pixels(outline)], fill=255))
    main = mask(lambda d: [stroke(d, *v) for v in veins if v[1] > .008])
    side = mask(lambda d: [stroke(d, *v) for v in veins if v[1] <= .008])
    stem = bezier([(0, .012), (.012, -.14), (.05 + bend, -.30), (.07 + bend * 2, -.51)])
    stalk = mask(lambda d: stroke(d, stem, .0125, .0175))

    y, x = np.mgrid[0:N, 0:N]
    reach = np.hypot(x - JOINT[0], y - JOINT[1]) / UNIT
    inside = nd.distance_transform_edt(blade > .5) / UNIT
    from_vein = nd.distance_transform_edt((main + side) < .5) / UNIT
    clouds, blots, grain = smooth_noise(random, 5), smooth_noise(random, 9), smooth_noise(random, 90, 2)

    # Colour: warm at the joint, strongest at the tips, broken up by clouds.
    out = np.clip(reach * 1.12 - inside * 1.5 + (clouds - .5) * .85, 0, 1)
    colour = mix(np.broadcast_to(rgb(core), (N, N, 3)), rgb(middle), np.clip(out / .42, 0, 1) ** 1.1)
    colour = mix(colour, rgb(tip), np.clip((out - .36) / .5, 0, 1) ** 1.15)
    # Some green stays where the leaf turned last: near the veins and the joint.
    left = np.clip((blots - (1 - green)) / .55, 0, 1) * np.clip(1.15 - reach, 0, 1)
    colour = mix(colour, rgb(patch), left * .8)
    colour = mix(colour, rgb(core) * 1.03, np.exp(-from_vein / .012) * .28)

    # Form: the blade swells between the veins, and light comes from the upper left.
    swell = .05 * (1 - np.exp(-from_vein / .035))
    height = nd.gaussian_filter(swell, UNIT * .013) + nd.gaussian_filter(clouds, UNIT * .04) * .03
    slope_y, slope_x = np.gradient(height * UNIT)
    light = 1 - np.tanh(slope_x * .55 + slope_y * .8) * .13 + (grain - .5) * .05
    colour = colour * light[..., None]

    # Veins, with a soft shadow on their lower side.
    shadow = nd.shift(nd.gaussian_filter(main + side * .7, UNIT * .003), (UNIT * .004, UNIT * .003), order=1)
    colour = colour * (1 - np.clip(shadow, 0, 1) * .13)[..., None]
    colour = mix(colour, rgb(vein), np.clip(nd.gaussian_filter(side, 1.2), 0, 1) * .62)
    colour = mix(colour, rgb(vein) * 1.05, np.clip(nd.gaussian_filter(main, 1.2), 0, 1) * .88)
    # A thin, slightly dry rim.
    colour = colour * (1 - np.exp(-inside / .004) * .16)[..., None]

    side_light = nd.gaussian_filter(stalk, UNIT * .004)
    stalk_colour = rgb(vein)[None, None] * (.62 + .42 * np.clip(side_light, 0, 1))[..., None]
    alpha = np.maximum(blade, stalk)
    colour = np.where(((stalk > 0) & (blade < .5))[..., None], stalk_colour, colour)

    # Bleed the colour outwards, so the reduced edge does not turn dark.
    nearest = nd.distance_transform_edt(alpha < .5, return_distances=False, return_indices=True)
    colour = colour[tuple(nearest)]
    pixels = np.dstack([np.clip(colour, 0, 1), alpha])
    return Image.fromarray((pixels * 255).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)


def save(name, folder):
    leaf = draw_leaf(**LEAVES[name])
    leaf.save(folder / f"{name}.webp", quality=84, method=6)
    leaf.resize((160, 160), Image.LANCZOS).save(folder / f"{name}-small.webp", quality=84, method=6)
    return f"{name}: {(folder / f'{name}.webp').stat().st_size // 1024} kB"


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        for line in pool.map(save, LEAVES, [folder] * len(LEAVES)):
            print(line)
