# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "scipy", "pillow>=11.3"]
# ///
"""Draw the maple canopy over the Cover, and the loose leaves that fall from it.

    uv run scripts/draw-canopy.py src/assets/canopy
    uv run scripts/draw-canopy.py /tmp/canopy --draft    (half the detail, faster)

A leaf hangs from its stem, with the middle lobe pointing down. The outline is a
chain of sharp teeth joined by inward curves, the veins run to those teeth, and the
colour spreads from the veins to the tips.

The canopy reaches in from the right as half a vault, seen from below against the light.
Its limbs are given; twigs grow from them towards random points in that shape, and
leaves hang from the twigs. Sun shines through near the middle.

The page moves each leaf by itself (src/app/components/rustle.ts), so most files are parts:
    limbs.avif, twigs.webp    the wood; twigs holds two masks and a highlight, not colours
    views.avif                each kind of leaf seen from several sides, stalk at the top
    leaves.bin                where every leaf hangs, and how far each part can bend
    far.avif, near.avif       out of focus, behind and in front
    still.avif                limbs, twigs and leaves in one picture, for devices that cannot move them
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

N = 640              # a leaf is drawn at this width and height, then reduced
UNIT = N * .60       # length of the middle lobe
JOINT = np.array([N * .5, N * .315])   # where the stem meets the blade

# Per leaf: colours from the joint outwards, the share of green, and small differences in shape.
LEAVES = {
    "red": dict(seed=11, core="#e8a84a", middle="#ee7f38", tip="#dc3f35", patch="#a9a548", green=.34, vein="#d2434a", bend=.05),
    "gold": dict(seed=23, core="#f6cf78", middle="#f5b04a", tip="#ee8a38", patch="#d9b64e", green=.26, vein="#dc6a48", bend=-.07),
    "green": dict(seed=37, core="#c3c566", middle="#93b04c", tip="#e7b04c", patch="#7da544", green=.42, vein="#cf6a50", bend=.08),
    "coral": dict(seed=41, core="#f0a052", middle="#ea6440", tip="#d63a36", patch="#ee8a3c", green=.2, vein="#c23c3e", bend=-.04),
    "orange": dict(seed=53, core="#f8c368", middle="#f39a3e", tip="#ea6a34", patch="#f0b04a", green=.24, vein="#d4553e", bend=.03),
    "amber": dict(seed=67, core="#fadb8a", middle="#f7bf55", tip="#f29b3c", patch="#e4c45a", green=.3, vein="#e08048", bend=-.02),
}
LOOSE = ["red", "gold", "green", "orange"]   # also saved by themselves, to fall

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
    return Image.fromarray((pixels * 255).round().astype("uint8"), "RGBA")


def leaf_picture(name):
    return name, draw_leaf(**LEAVES[name])


# The canopy. Every position and size below is a share of the picture's width.
WIDTH, HEIGHT = 1500, 1410
DETAIL = 1 if "--draft" in sys.argv else 2
W, H = WIDTH * DETAIL, HEIGHT * DETAIL
# Upper and lower edge of the leaves, from the tip at the left to the right side of the page.
# The lower edge stays high as far as .55, because the Cover's text lies under it.
TOP = [(0, .285), (.05, .225), (.12, .17), (.25, .10), (.45, .04), (.70, .005), (1.1, 0)]
UNDER = [(0, .30), (.05, .32), (.20, .335), (.40, .33), (.55, .35), (.62, .40), (.72, .50), (.82, .60), (.92, .67), (1.1, .74)]
SUN = np.array([.47, .20])
# Limbs come from a trunk beyond the right side: points, then width at both ends.
LIMBS = [
    ([(1.10, .70), (.98, .60), (.86, .50), (.70, .30), (.50, .215), (.30, .235), (.12, .27)], .062, .006),
    ([(.93, .565), (.84, .47), (.80, .30), (.66, .12), (.58, .06)], .036, .006),
    ([(1.10, .52), (1.00, .40), (.94, .24), (.86, .06)], .038, .008),
    ([(.90, .54), (.83, .54), (.76, .60), (.72, .60)], .020, .004),
    ([(1.10, .80), (1.00, .74), (.93, .76), (.86, .80)], .022, .004),
    ([(.62, .245), (.54, .29), (.44, .30), (.34, .325)], .013, .003),
    ([(.44, .222), (.36, .18), (.28, .15), (.20, .165)], .012, .003),
]
# Thin sprays that hang below the rest, heavy with leaves.
SPRAYS = [
    [(.655, .285), (.61, .33), (.595, .40), (.580, .475)],
    [(.755, .40), (.70, .46), (.675, .54), (.655, .640)],
    [(.835, .52), (.80, .60), (.775, .68), (.765, .770)],
    [(.930, .575), (.90, .68), (.875, .78), (.850, .895)],
    [(.985, .610), (.98, .70), (.955, .77), (.945, .850)],
    [(.225, .243), (.18, .255), (.150, .28), (.130, .318)],
    [(.420, .222), (.37, .26), (.340, .285), (.315, .324)],
]
STEP, REACH, KILL = .0085, .085, .017


def edge(line, x):
    return np.interp(x, *zip(*line))


def clouds(random, cells):
    """A smooth field over the picture: clouds(...)(x, y) is around 0, mostly within -1 to 1."""
    grid = nd.gaussian_filter(random.normal(0, 1, (cells + 6, cells + 6)), .6)
    grid /= grid.std()
    return lambda x, y: nd.map_coordinates(grid, [np.asarray(y) * cells + 2, np.asarray(x) * cells + 2], order=3, mode="nearest") * .6


def inside(random, count, cells, gaps):
    """Random points within the canopy, with gaps for the light."""
    x, y = random.uniform(.02, 1.08, count), random.uniform(0, .95, count)
    field = clouds(random, cells)(x, y)
    low = edge(UNDER, x) + np.where(x > .6, .05, 0) * clouds(random, 14)(x, x * 0 + .5)
    keep = (y > edge(TOP, x) + .012) & (y < low - .022) & (field > gaps)
    return np.stack([x[keep], y[keep]], 1)


def grow(random):
    """Twigs grow step by step from the limbs towards the nearest free points (space colonisation)."""
    nodes, parent, given = [], [], []

    def follow(points, wave):
        # A limb that starts on the page starts on an earlier one.
        first = -1
        if points[0][0] < 1.05:
            first = int(np.argmin(np.linalg.norm(np.array(nodes) - points[0], axis=1)))
            points = [nodes[first], *points[1:]]
        line = bezier(points, 400)
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        line = np.stack([np.interp(np.arange(0, length[-1], STEP), length, line[:, k]) for k in (0, 1)], 1)
        t = np.linspace(0, 1, len(line))
        bent = np.sin(t * random.uniform(9, 13) + random.uniform(0, 6)) * .010 + np.sin(t * random.uniform(24, 32)) * .003
        line[:, 1] += bent * wave * np.sin(t * np.pi) ** .5
        parent.extend([first, *range(len(nodes), len(nodes) + len(line) - 1)])
        nodes.extend(line)
        return t

    for points, start, end in LIMBS:
        given.extend((start + (end - start) * follow(points, min(1, start / .02)) ** .8) / 2)
    limbs = len(nodes)
    free = [inside(random, 5200, 11, -.24)]
    for points in SPRAYS:
        follow(points, .4)
        along = random.uniform(.15, 1, 60)
        free.append(bezier(points, 100)[(along * 99).astype(int)] + random.normal(0, 1, (60, 2)) * (.050 - .036 * along)[:, None])
    sprays = len(nodes)
    nodes, free = np.array(nodes), np.concatenate(free)
    for _ in range(90):
        far, near = cKDTree(nodes).query(free)
        free, near, far = free[far > KILL], near[far > KILL], far[far > KILL]
        drawn = far < REACH
        if not drawn.any():
            break
        pull = np.zeros_like(nodes)
        np.add.at(pull, near[drawn], (free[drawn] - nodes[near[drawn]]) / far[drawn, None])
        active = np.unique(near[drawn])
        way = pull[active] / (np.linalg.norm(pull[active], axis=1, keepdims=True) + 1e-9)
        way = way + random.normal(0, .28, way.shape) + (0, .10)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        parent.extend(active.tolist())
        nodes = np.concatenate([nodes, nodes[active] + way * STEP])
    parent = np.array(parent)
    # A branch is as thick as all it carries.
    load = np.zeros(len(nodes))
    children = [[] for _ in nodes]
    for k in range(len(nodes) - 1, -1, -1):
        load[k] = max(load[k], .00085 ** 2.3)
        if parent[k] >= 0:
            children[parent[k]].append(k)
            load[parent[k]] += load[k]
    half = load ** (1 / 2.3)
    half[:limbs] = given
    # Each twig that leaves a limb is behind the limbs (0) or in front (1), with all it carries.
    side = np.full(len(nodes), -1)
    for k in range(limbs, len(nodes)):
        side[k] = side[parent[k]] if parent[k] >= limbs else 1 if k < sprays else random.integers(0, 2)
    return nodes, parent, children, half, side, limbs


class Layer:
    def __init__(self):
        self.colour = np.zeros((H, W, 3), np.float32)
        self.alpha = np.zeros((H, W), np.float32)

    def put(self, colour, cover, left, top, soft=None):
        """Lay a colour over the picture. A soft shadow darkens the leaves under it, not the paper."""
        h, w = cover.shape
        x0, y0, x1, y1 = max(left, 0), max(top, 0), min(left + w, W), min(top + h, H)
        if x1 <= x0 or y1 <= y0:
            return
        cut = np.s_[y0 - top:y1 - top, x0 - left:x1 - left]
        here = np.s_[y0:y1, x0:x1]
        under = self.colour[here]
        if soft is not None:
            under *= 1 - soft[cut][..., None] * np.array([.16, .27, .30], np.float32)
        a, below = cover[cut][..., None], self.alpha[here][..., None]
        total = a + below * (1 - a)
        under[:] = ((colour if colour.ndim == 1 else colour[cut]) * a + under * below * (1 - a)) / np.maximum(total, 1e-4)
        self.alpha[here] = total[..., 0]

    def picture(self, blur=0.0, pale=0.0, strength=1.0):
        colour, alpha = self.colour, self.alpha
        if blur:
            alpha = nd.gaussian_filter(self.alpha, blur * W)
            colour = np.stack([nd.gaussian_filter(self.colour[..., k] * self.alpha, blur * W) for k in range(3)], 2)
            colour /= np.maximum(alpha, 1e-3)[..., None]
        bare = alpha < (.02 if blur else .4)
        # Bleed the colour outwards, so the reduced edge does not turn dark.
        nearest = nd.distance_transform_edt(bare, return_distances=False, return_indices=True)
        colour = np.where(bare[..., None], colour[tuple(nearest)], colour)
        # Sunlight floods the leaves around the sun.
        y, x = np.mgrid[0:H, 0:W].astype(np.float32) / W
        flood = np.exp(-(((x - SUN[0]) / .30) ** 2 + ((y - SUN[1]) / .22) ** 2))[..., None]
        colour = colour + (np.array([1.0, .93, .70]) - colour) * flood * .42
        colour = colour + (np.array([1.0, .95, .84]) - colour) * pale
        pixels = (np.clip(np.dstack([colour, alpha * strength]), 0, 1) * 255).round().astype("uint8")
        return np.asarray(Image.fromarray(pixels, "RGBA").resize((WIDTH, HEIGHT), Image.LANCZOS))


def draw_twigs(tree, side):
    """The twigs of one side as two masks: the wood, and its lit upper edge."""
    nodes, parent, children, half, sides, limbs = tree
    dark, light = Image.new("L", (W, H), 0), Image.new("L", (W, H), 0)
    dark_pen, light_pen = ImageDraw.Draw(dark), ImageDraw.Draw(light)
    starts = [k for k in range(limbs, len(nodes)) if sides[k] == side and parent[k] < limbs]
    while starts:
        k = starts.pop()
        chain = [parent[k], k]
        while children[k]:
            order = sorted(children[k], key=lambda c: -half[c])
            starts.extend(order[1:])
            k = order[0]
            chain.append(k)
        path = nodes[chain] * W
        if len(path) > 3:
            path = np.concatenate([path[:1], nd.gaussian_filter1d(path, 1.3, axis=0, mode="nearest")[1:-1], path[-1:]])
        along = np.gradient(path, axis=0)
        across = np.stack([along[:, 1], -along[:, 0]], 1)
        across /= np.linalg.norm(across, axis=1, keepdims=True) + 1e-9
        wide = half[chain] * W
        wide[0] = wide[1]
        wide = np.maximum(nd.gaussian_filter1d(wide, 1.5, mode="nearest"), .55 * DETAIL)[:, None]
        for pen, size, move in ((dark_pen, 1, 0), (light_pen, .42, .34)):
            middle = path + np.array([-.3, -.95]) * wide * move
            pen.polygon([tuple(p) for p in np.concatenate([middle + across * wide * size, (middle - across * wide * size)[::-1]])], fill=255)
    return [np.asarray(mask, np.float32) / 255 for mask in (dark, light)]


def draw_limb(layer, random, path, half):
    """A round limb against the light: dark, with a bright upper edge and lines of bark."""
    path = nd.gaussian_filter1d(path, 1.2, axis=0, mode="nearest") * W
    t = np.linspace(0, 1, len(path))
    fine = np.linspace(0, 1, len(path) * 4)
    path = np.stack([np.interp(fine, t, path[:, k]) for k in (0, 1)], 1)
    path = nd.gaussian_filter1d(path, 4, axis=0, mode="nearest")
    lumps = nd.gaussian_filter1d(random.normal(0, 1, len(fine)), 11) * .7
    wide = np.interp(fine, t, half) * W * (1 + lumps)
    along = np.gradient(path, axis=0)
    across = np.stack([along[:, 1], -along[:, 0]], 1)
    across /= np.linalg.norm(across, axis=1, keepdims=True) + 1e-9
    across *= -np.sign(across[:, 1:].mean())      # points up
    across_all = across

    def band(middle, size, colour, strength):
        some = np.flatnonzero(size > 0)
        if len(some) < 2:
            return
        some = slice(some[0], some[-1] + 1)
        middle, size, across = middle[some], size[some, None], across_all[some]
        x0, y0 = np.maximum(np.floor((middle - size).min(0)).astype(int) - 4, 0)
        x1, y1 = np.minimum(np.ceil((middle + size).max(0)).astype(int) + 4, (W, H))
        if x1 <= x0 or y1 <= y0:
            return
        image = Image.new("L", (x1 - x0, y1 - y0), 0)
        middle = middle - (x0, y0)
        ImageDraw.Draw(image).polygon([tuple(p) for p in np.concatenate([middle + across * size, (middle - across * size)[::-1]])], fill=255)
        cover = nd.gaussian_filter(np.asarray(image, np.float32) / 255, .5 * DETAIL) * strength
        layer.put(np.asarray(colour, np.float32), cover, x0, y0)

    dark, mid, pale = rgb("#54362b"), rgb("#8c614b"), rgb("#e3b185")
    for step in np.linspace(0, 1, 9):
        band(path + across * (wide * .42 * step)[:, None], wide * (1 - .62 * step), dark + (mid - dark) * step, .4 if step else 1)
    for _ in range(round(half[0] * 2200)):
        lane = np.clip(random.uniform(-.9, .9) + np.cumsum(random.normal(0, .022, len(fine))), -.92, .92)
        middle, length = random.uniform(0, 1), random.uniform(.02, .10)
        fade = np.clip(1 - ((fine - middle) / length) ** 2, 0, 1)
        shade = dark * .8 if random.random() < .6 else mid * 1.1
        band(path + across * (wide * lane)[:, None], wide * random.uniform(.03, .09) * fade, shade, random.uniform(.2, .45))
    band(path + across * (wide * .86)[:, None], wide * .10, pale, .55)


# Each kind of leaf is seen from this many sides. In its cell the stalk ends at the same point, so a leaf can turn there.
SIDES = 14
CELL, STALK = 1.24, (.5, .04)      # the cell's width, in leaf pictures, and the stalk's end within it
KINDS = list(LEAVES)
LARGE, SMALL = 240, 96             # pixels per cell: for the pictures made here, and for the page


def leaf_views(leaves):
    """All views, kind by kind, as (picture, how much it faces the viewer)."""
    random, views = np.random.default_rng(31), []
    side = LARGE / CELL
    for name in KINDS:
        end = np.array([.5 + (.07 + LEAVES[name]["bend"] * 2) * .6, .009]) * N
        for k in range(SIDES):
            x = np.radians((k / (SIDES - 1) * 2 - 1) * 50 + random.normal(0, 6))
            y = np.radians(random.uniform(-58, 58))
            tilt = np.array([[np.cos(y), 0], [np.sin(x) * np.sin(y) * .6, np.cos(x)]]) * side / N
            back = np.linalg.inv(tilt)
            shift = end - back @ (np.array(STALK) * LARGE)
            # Reduce in two steps, or the veins would break up.
            large = leaves[name].transform((LARGE * 2, LARGE * 2), Image.AFFINE, (back[0, 0] / 2, back[0, 1] / 2, shift[0], back[1, 0] / 2, back[1, 1] / 2, shift[1]), Image.BICUBIC)
            views.append((large.resize((LARGE, LARGE), Image.LANCZOS), np.cos(x) * np.cos(y)))
    return views


LEAF = np.dtype([("x", "f4"), ("y", "f4"), ("angle", "f4"), ("size", "f4"), ("view", "i4"), ("glow", "f4")])


def hang(random, places, views, low, high, shade=0.0):
    """Hang one leaf at each place. Leaves glow where the sun shines through them."""
    tone, dim = clouds(random, 7)(*places.T), clouds(random, 16)(*places.T)
    found = []
    for (x, y), warm, dull in zip(places, tone, dim):
        warm = .36 + .30 * (x - .55) + .22 * (y - .35) + warm * .20 + random.normal(0, .13)
        name = next((n for limit, n in ((.12, "amber"), (.32, "gold"), (.54, "orange"), (.70, "red")) if warm < limit), "coral")
        if random.random() < .07:
            name = "green"
        view = KINDS.index(name) * SIDES + random.integers(SIDES)
        sun = np.exp(-(((x - SUN[0]) / .34) ** 2 + ((y - SUN[1]) / .26) ** 2))
        glow = np.clip(.50 + .34 * sun - .22 * dull + random.normal(0, .17) + (views[view][1] - .6) * .25 - shade, 0, 1)
        found.append((x, y, random.normal(0, .72), random.uniform(low, high), view, glow))
    return np.array(found, LEAF)


def paint(layer, found, views):
    for x, y, angle, size, view, glow in found.tolist():
        side = max(8, round(size * CELL * W))
        cell = views[view][0].resize((side, side), Image.LANCZOS)
        # Turn around the stalk's end, which lands in the middle of a box twice as wide.
        c, s = np.cos(angle), np.sin(angle)
        px, py = STALK[0] * side, STALK[1] * side
        turned = cell.transform((side * 2, side * 2), Image.AFFINE, (c, s, px - (c + s) * side, -s, c, py - (c - s) * side), Image.BICUBIC)
        room = round(.012 * W)
        x0, y0, x1, y1 = turned.getbbox()
        x0, y0 = x0 - room, y0 - room
        pixels = np.asarray(turned.crop((x0, y0, x1 + room, y1 + room)), np.float32) / 255
        soft = nd.shift(nd.gaussian_filter(pixels[..., 3], .0022 * W), (.0032 * W, .001 * W), order=1)
        tint = np.float32([.77, .56, .47]) + np.float32([.40, .58, .54]) * np.float32(glow)
        layer.put(np.clip(pixels[..., :3] * tint + np.float32(.07 * glow), 0, 1), pixels[..., 3], round(x * W) - side + x0, round(y * W) - side + y0, soft)


def twig_leaves(tree, views):
    """The leaves on the twigs behind the limbs, then those in front."""
    nodes, _, _, half, side, limbs = tree
    both = []
    for mine in (0, 1):
        random = np.random.default_rng(91 + mine)
        thin = nodes[limbs:][(side[limbs:] == mine) & (half[limbs:] < .0026)]
        places = np.concatenate([thin[random.random(len(thin)) < share] for share in (.94, .66, .32)])
        # Upper leaves first, so that lower ones hang in front of them.
        places = places[np.argsort(places[:, 1] + random.normal(0, .05, len(places)))]
        both.append(hang(random, places, views, .034, .053, 0 if mine else .06))
    return both


def bend(tree, columns, rows):
    """How far each part can bend, from 0 on a limb to 1 at the end of a long twig."""
    nodes, parent, _, _, _, limbs = tree
    length = np.zeros(len(nodes))
    for k in range(limbs, len(nodes)):
        length[k] = length[parent[k]] + STEP
    x, y = np.meshgrid(np.linspace(0, 1, columns), np.linspace(0, HEIGHT / WIDTH, rows))
    distance, near = cKDTree(nodes).query(np.stack([x.ravel(), y.ravel()], 1), k=6)
    weight = 1 / (distance + .004)
    grid = (length[near] * weight).sum(1) / weight.sum(1)
    return np.clip(nd.gaussian_filter(grid.reshape(rows, columns), .6) / .16, 0, 1)


def draw_part(job):
    """Draw one of the files. Every job grows the same tree, so the parts fit together."""
    name, leaves, folder = job
    random, layer = np.random.default_rng(97), Layer()
    views = leaf_views(leaves)
    if name == "far":
        paint(layer, hang(random, inside(random, 2600, 9, -.10) - (0, .015), views, .050, .072), views)
        return save(folder / "far.avif", layer.picture(blur=.0052, pale=.34, strength=.86))
    if name == "near":
        spots = np.array([(.86, .19), (.91, .22), (.95, .18), (.98, .24), (1.0, .30), (.90, .15), (1.0, .60), (.98, .65)])
        paint(layer, hang(random, spots + random.normal(0, .012, spots.shape), views, .10, .15, .22), views)
        return save(folder / "near.avif", layer.picture(blur=.0062, strength=.92))
    if name == "views":
        sheet = Image.new("RGBA", (SIDES * SMALL, len(KINDS) * SMALL))
        for k, (view, _) in enumerate(views):
            sheet.paste(view.resize((SMALL, SMALL), Image.LANCZOS), (k % SIDES * SMALL, k // SIDES * SMALL))
        return save(folder / "views.avif", np.asarray(sheet), 66)

    tree = nodes, parent, _, half, _, limbs = grow(np.random.default_rng(12))
    if name == "limbs" or name == "still":
        ends = [0] + [k for k in range(1, limbs) if parent[k] != k - 1] + [limbs]
        wood = np.random.default_rng(92)
        lines = [(nodes[a:b], half[a:b]) for a, b in reversed(list(zip(ends, ends[1:])))]
    if name == "limbs":
        for line in lines:
            draw_limb(layer, wood, *line)
        return save(folder / "limbs.avif", layer.picture())
    masks = [draw_twigs(tree, side) for side in (0, 1)]
    if name == "twigs":
        # Red: twigs behind the limbs. Green: twigs in front. Blue: their lit edges.
        sheet = np.dstack([masks[0][0], masks[1][0], np.maximum(masks[0][1], masks[1][1])])
        path = folder / "twigs.webp"
        Image.fromarray((sheet * 255).astype("uint8")).resize((WIDTH, HEIGHT), Image.LANCZOS).save(path, quality=30, method=6)
        return f"{path.name}: {path.stat().st_size // 1024} kB"
    both = twig_leaves(tree, views)
    if name == "leaves":
        return save_leaves(folder / "leaves.bin", both, bend(tree, COLUMNS, ROWS))
    for side in (0, 1):
        layer.put(np.float32(rgb("#6b4536")), masks[side][0], 0, 0)
        layer.put(np.float32(rgb("#b98562")), masks[side][1] * .7, 0, 0)
        paint(layer, both[side], views)
        for line in lines if side == 0 else ():
            draw_limb(layer, wood, *line)
    return save(folder / "still.avif", layer.picture())


COLUMNS, ROWS = 48, 45


def save_leaves(path, both, grid):
    """Two counts, the bend grid, then 12 bytes per leaf: x, y, angle, size, view, glow, bend."""
    found = np.concatenate(both)
    packed = np.zeros(len(found), [("x", "<u2"), ("y", "<u2"), ("angle", "<i2"), ("size", "<u2"), ("view", "u1"), ("glow", "u1"), ("bend", "<u2")])
    # x and y reach a little past the picture: 0 to 65535 stands for -0.1 to 1.2.
    packed["x"], packed["y"] = [((found[axis] + .1) / 1.3 * 65535).round() for axis in "xy"]
    packed["angle"] = ((found["angle"] + np.pi) % (2 * np.pi) - np.pi) / np.pi * 32767
    packed["size"], packed["view"], packed["glow"] = found["size"] * 65535, found["view"], found["glow"] * 255
    packed["bend"] = nd.map_coordinates(grid, [found["y"] * WIDTH / HEIGHT * (ROWS - 1), found["x"] * (COLUMNS - 1)], order=1, mode="nearest") * 65535
    path.write_bytes(np.uint16([len(both[0]), len(both[1])]).tobytes() + (grid * 255).astype("u1").tobytes() + packed.tobytes())
    return f"{path.name}: {path.stat().st_size // 1024} kB, {len(both[0])} + {len(both[1])} leaves"


def save(path, picture, quality=48):
    Image.fromarray(picture, "RGBA").save(path, quality=quality, speed=6)
    return f"{path.name}: {path.stat().st_size // 1024} kB"


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(7) as pool:
        leaves = dict(pool.map(leaf_picture, LEAVES))
        for name in LOOSE:
            leaves[name].resize((160, 160), Image.LANCZOS).save(folder / f"leaf-{name}.webp", quality=84, method=6)
        for line in pool.map(draw_part, [(name, leaves, folder) for name in ("still", "limbs", "far", "twigs", "leaves", "views", "near")]):
            print(line)
