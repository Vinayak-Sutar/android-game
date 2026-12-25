"""Turns the full-size originals in art/ (kept out of the repo) into the small
files in assets/ that the game loads. Run by hand after changing the art:
    python tools/make-art.py         everything (slow)
    python tools/make-art.py new     only the lab, its pieces and its textures
    python tools/make-art.py three   only the third batch, or a part of it: things, walls, effects
Cuts sprites off their flat green or magenta background, crops, shrinks, saves as WebP.
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ART, OUT = os.path.join(ROOT, 'art'), os.path.join(ROOT, 'assets')

def seamless(img):
    """A tile that repeats without a visible join: the far edge is laid over the
    near one, and cut along the path where the two differ least (the mortar).
    Tries many widths and keeps the one with the cleanest cut."""
    def paths(a, n, lap):
        near, far = a[:, :lap], a[:, n:n + lap]
        cost = ((near - far) ** 2).sum(2) + 14 * (near.sum(2) + far.sum(2))
        cost[:, :8] = cost[:, -8:] = 1e6                  # stay off the ends
        best = cost.copy()
        for y in range(1, best.shape[0]):
            up = best[y - 1]
            best[y] += np.minimum(up, np.minimum(np.r_[np.inf, up[:-1]], np.r_[up[1:], np.inf]))
        return best

    a = np.asarray(img.convert('RGB')).astype(np.float32)
    small = np.asarray(img.convert('RGB').resize((img.width // 4, img.height // 4), Image.LANCZOS)).astype(np.float32)
    for _ in range(2):
        tries = [(paths(small, n, lap)[-1].min(), n, lap) for lap in (40, 60, 80) for n in range(150, small.shape[1] - lap, 3)]
        _, n, lap = min(tries)
        full = paths(a, n * 4, lap * 4)
        n, lap = n * 4, lap * 4
        near, far = a[:, :lap], a[:, n:n + lap]
        x = int(full[-1].argmin())
        mask = np.zeros((a.shape[0], lap, 1), np.float32)
        for y in range(a.shape[0] - 1, -1, -1):
            mask[y, :, 0] = np.clip((np.arange(lap) - x) / 5 + 0.5, 0, 1)
            if y:
                lo = max(0, x - 1)
                x = lo + int(full[y - 1, lo:x + 2].argmin())
        out = a[:, :n].copy()
        out[:, :lap] = far * (1 - mask) + near * mask
        a = out.transpose(1, 0, 2)          # and once more for top and bottom
        small = small[:, :n // 4].transpose(1, 0, 2)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def art(part):
    return Image.open(glob.glob(os.path.join(ART, f'*{part}*'))[0]).convert('RGB')

def key(img):
    """Green screen to alpha, with the green spill taken out of soft edges."""
    a = np.asarray(img).astype(np.float32)
    bg = np.median(a[:40, :40].reshape(-1, 3), axis=0)
    k = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    full = bg[1] - max(bg[0], bg[2])
    alpha = np.clip(1.06 - k / full * 1.16, 0, 1)
    safe = np.maximum(alpha, 0.05)[..., None]
    c = (a - (1 - alpha[..., None]) * bg) / safe
    c[..., 1] = np.minimum(c[..., 1], np.maximum(c[..., 0], c[..., 2]))
    return np.dstack([np.clip(c, 0, 255), alpha * 255]).astype(np.uint8)

def unpink(img):
    """The same for a magenta screen, used where the object itself is green."""
    a = np.asarray(img).astype(np.float32)
    bg = np.median(a[:40, :40].reshape(-1, 3), axis=0)
    k = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    alpha = np.clip(1.06 - k / (min(bg[0], bg[2]) - bg[1]) * 1.16, 0, 1)
    c = (a - (1 - alpha[..., None]) * bg) / np.maximum(alpha, 0.05)[..., None]
    spill = np.maximum(0, np.minimum(c[..., 0], c[..., 2]) - np.maximum(c[..., 1], 0))
    spill[alpha > 0.98] *= 0.5                               # leave cool greys their colour
    c[..., 0] -= spill; c[..., 2] -= spill
    return np.dstack([np.clip(c, 0, 255), alpha * 255]).astype(np.uint8)

def biggest(rgba):
    """Only the main object: drops anything small and separate in the corners."""
    n = 8
    h, w = rgba.shape[0] // n, rgba.shape[1] // n
    m = rgba[:h * n, :w * n, 3].reshape(h, n, w, n).max(axis=(1, 3)) > 60
    seen, best = np.zeros_like(m), []
    for y in range(h):
        for x in range(w):
            if not m[y, x] or seen[y, x]: continue
            stack, part = [(y, x)], []
            seen[y, x] = True
            while stack:
                cy, cx = stack.pop(); part.append((cy, cx))
                for ny, nx in ((cy+1,cx),(cy-1,cx),(cy,cx+1),(cy,cx-1)):
                    if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True; stack.append((ny, nx))
            if len(part) > len(best): best = part
    keep = np.zeros_like(m)
    for y, x in best: keep[max(0, y-1):y+2, max(0, x-1):x+2] = True
    out = rgba.copy()
    big = np.kron(keep, np.ones((n, n), bool))
    full = np.zeros(rgba.shape[:2], bool); full[:h*n, :w*n] = big
    out[~full] = 0
    ys, xs = np.nonzero(out[..., 3] > 8)
    return out[ys.min():ys.max()+1, xs.min():xs.max()+1]

def cells(part, cols, rows, cut=key):
    a = cut(art(part)); h, w = a.shape[:2]
    return [biggest(a[r*h//rows:(r+1)*h//rows, c*w//cols:(c+1)*w//cols]) for r in range(rows) for c in range(cols)]

def save(a, name, size=None, height=None, q=88):
    img = Image.fromarray(a) if isinstance(a, np.ndarray) else a
    if size: img = img.resize(size, Image.LANCZOS)
    elif height: img = img.resize((round(img.width * height / img.height), height), Image.LANCZOS)
    img.save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
    print(f'{name:14} {img.size[0]}x{img.size[1]}  {os.path.getsize(os.path.join(OUT, name + ".webp")) // 1024} KB')

def lab():
    """The Alchemist's Lab: its room, four pieces and four textures."""
    for a, n in zip(cells('cb1fb6eb', 2, 2, unpink), ['p-gas', 'p-salt', 'p-copper', 'p-weight']):
        s = 200 / max(a.shape[:2]); save(a, n, size=(round(a.shape[1]*s), round(a.shape[0]*s)))
    save(art('6531c8af'), 'bg-lab', size=(810, 1440), q=80)
    # Copper, iron and glass are mirrored to repeat, so any clean square does.
    # The stripes repeat as they are: two whole stripes, plus the shader's margin.
    m = art('7af41e04'); half = m.width // 2
    sheet = Image.new('RGB', (1024, 1024))
    for k, (x, y) in enumerate(((0, 0), (half, 0), (0, half))):
        sheet.paste(m.crop((x + 40, y + 40, x + half - 40, y + half - 40)).resize((512, 512), Image.LANCZOS), ((k % 2) * 512, (k // 2) * 512))
    g = np.asarray(m.convert('L')).astype(np.float32)
    row = g[half + 90:half + 130, half + 60:2 * half - 60]
    row = np.stack([np.roll(r, i) for i, r in enumerate(row)]).mean(0)      # stripes lean 45 degrees
    row -= row.mean()
    fit = [(row[:-n] * row[n:]).mean() for n in range(240, 480)]
    side = 2 * (240 + int(np.argmax(fit)))
    pad = side * 5.12 / 501.76
    x = y = half + 60
    sheet.paste(m.resize((512, 512), Image.LANCZOS, (x - pad, y - pad, x + side + pad, y + side + pad)), (512, 512))
    print('stripe pair', side)
    save(sheet, 'mats2', q=84)

# --- the third batch: gadgets, poses, effects, walls, edges, rooms, props, interface ---

MARK = 176                                          # Gemini signs the last this many pixels of the corner
def unsigned(img):
    """Blacks out the signed corner of a sheet on black."""
    a = np.asarray(img).copy(); a[-MARK:, -MARK:] = 0
    return a

def glow(a, solid=1.0):
    """Light painted on black, as colour and alpha. solid above 1 hides more of what is behind."""
    a = np.clip(a.astype(np.float32) - 5, 0, 250) * 1.02
    alpha = np.clip(a.max(-1) / 255 * solid, 0, 1)
    return np.dstack([np.clip(a / np.maximum(alpha, .004)[..., None], 0, 255), alpha * 255]).astype(np.uint8)

def body(a, lo=16, hi=70):
    """A pale thing painted on black: kept as it is, only the black goes."""
    f = a.astype(np.float32); lum = f.max(-1); alpha = np.clip((lum - lo) / (hi - lo), 0, 1)
    return np.dstack([np.clip(f / np.maximum(alpha, .15)[..., None], 0, 255), alpha * 255]).astype(np.uint8)

def tight(rgba, pad=4, floor=10):
    ys, xs = np.nonzero(rgba[..., 3] > floor)
    return rgba[max(0, ys.min() - pad):ys.max() + pad + 1, max(0, xs.min() - pad):xs.max() + pad + 1]

def shrink(a, w=None, h=None):
    img = Image.fromarray(a)
    f = (w / img.width) if w else (h / img.height)
    return img.resize((max(1, round(img.width * f)), max(1, round(img.height * f))), Image.LANCZOS)

def split(a, cols, rows):
    h, w = a.shape[:2]
    return [a[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols] for r in range(rows) for c in range(cols)]

def repeat(tile, size, m=4, soft=90):
    """The tiles nearly meet already: the last step of tone is spread out over the edge."""
    a = np.asarray(tile).astype(np.float32)[m:-m, m:-m]
    for _ in range(2):
        d = a[:, -1] - a[:, 0]
        k = np.ones(25) / 25
        d = np.stack([np.convolve(np.r_[d[-12:, c], d[:, c], d[:12, c]], k, 'valid') for c in range(3)], -1)
        ramp = np.zeros(a.shape[1]); ramp[:soft] = np.linspace(.5, 0, soft); ramp[-soft:] = -np.linspace(0, .5, soft)
        a = (a + d[:, None] * ramp[None, :, None]).transpose(1, 0, 2)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)

def loop(strip):
    """Finds how long an edge strip must be to follow on from itself, and joins it there."""
    a = strip.astype(np.float32); lap = 60; best = None
    for n in range(1100, a.shape[1] - lap, 2):
        c = np.abs(a[:, :lap] - a[:, n:n + lap]).mean()
        if best is None or c < best[0]: best = (c, n)
    c, n = best
    out = a[:, :n].copy(); k = np.linspace(0, 1, lap)[None, :, None]
    out[:, :lap] = a[:, n:n + lap] * (1 - k) + a[:, :lap] * k
    print('   strip repeats after', n, 'difference', round(float(c), 1))
    return out.astype(np.uint8)

def solid(img):
    """For purple things on the magenta screen, which the key would eat: everything
    between the first and the last pixel of a row that is not screen."""
    a = np.asarray(img).copy(); f = a.astype(int)
    m = ~((f[..., 0] > 165) & (f[..., 2] > 165) & (f[..., 1] < 105))
    k = np.zeros(m.shape, bool)
    for y in np.nonzero(m.sum(1) > 12)[0]:
        x = np.nonzero(m[y])[0]; k[y, x[0] + 3:x[-1] - 2] = True
    e = k.copy()
    for d in (1, 2, 3): e[d:] &= k[:-d]; e[:-d] &= k[d:]
    a[~e] = 0
    return tight(np.dstack([a, e * np.uint8(255)]), 0)

def patch(img, box, dx, dy):
    """Covers a spot with stone from close by, soft at the edges."""
    a = np.asarray(img).astype(np.float32).copy(); x0, y0, x1, y1 = box
    yy, xx = np.mgrid[0:y1 - y0, 0:x1 - x0]
    r = np.hypot((xx - (x1 - x0) / 2) / ((x1 - x0) / 2), (yy - (y1 - y0) / 2) / ((y1 - y0) / 2))
    k = np.clip((1 - r) * 4, 0, 1)[..., None]
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - k) + a[y0 + dy:y1 + dy, x0 + dx:x1 + dx] * k
    return Image.fromarray(a.astype(np.uint8))

def quarters(part):
    m = art(part); h = m.width // 2
    return [m.crop((x * h, y * h, x * h + h, y * h + h)) for y in range(2) for x in range(2)]

def batch3(only=()):
    for n, f in (('things', things), ('walls', walls), ('effects', effects)):
        if not only or n in only: f()

def things():
    # Things to tap. The tray is the painted half plank and its mirror image, with the hinge in the middle.
    g = cells('2211a62e', 4, 2, unpink)
    save(shrink(g[0], w=190), 'g-wheel'); save(shrink(g[1], w=210), 'g-pipe')
    f = 330 / g[2].shape[1]
    save(shrink(g[2], w=330), 'g-bellows'); save(shrink(g[3], w=round(g[3].shape[1] * f)), 'g-bellows2')
    p = g[4]; hub = p.shape[0]; bar = p[:, round(hub * 1.06):]
    rows = np.nonzero(bar[:, bar.shape[1] // 2, 3] > 128)[0]; bar = bar[rows.min():rows.max() + 1]
    save(shrink(np.concatenate([bar[:, ::-1], bar], 1), w=460), 'g-tray')
    p = p[:, :hub].copy(); yy, xx = np.mgrid[0:hub, 0:hub]
    p[np.hypot(xx - hub / 2 + .5, yy - hub / 2 + .5) > hub / 2 - 1] = 0
    save(shrink(p, w=96), 'g-hinge')
    # Flick in action, at the size he already has.
    for a, n in zip(split(unpink(art('74ae76bd')), 3, 2), ['flick-aim', 'flick-throw', 'flick-blow', 'flick-point', 'flick-worry', 'flick-idea']):
        a = a.copy()
        if n == 'flick-idea': a[-MARK:, -MARK:] = 0
        a = tight(a, 2, 24); save(shrink(a, h=round(a.shape[0] * FLICK)), n)
    # New pieces, and the oil flask as it was meant to look.
    a = cells('6447857b', 3, 2, unpink)[0]; save(shrink(a, h=200), 'p-oil')
    # Rooms, without the strip of floor at the very bottom.
    for part, n in (('bb9c6c52', 'bg-boiler'), ('62afcac8', 'bg-clock')):
        a = np.asarray(art(part).crop((0, 0, 1512, 2520))).astype(np.float32)
        if n == 'bg-clock': a *= 1 - .62 * (a.mean(-1, keepdims=True) / 255) ** .8      # a bright dial would hide the sparks
        save(a.astype(np.uint8), n, size=(810, 1350), q=80)
    # Interface.
    for a, n, w in zip(cells('3a0534d6', 4, 2, unpink), ['ribbon', 'red', None, None, 'glove', 'glass', 'lock'], [520, 220, 0, 0, 150, 120, 110]):
        if n: save(shrink(a, w=w), 'ui-' + n)
    for k, n in ((2, 'round'), (3, 'square')): 
        a = solid(art('3a0534d6').crop((k * 624, 100, k * 624 + 624, 780))); f = a[..., :3].astype(np.float32); g = f.mean(-1, keepdims=True)
        gold = np.clip((f[..., :1] - f[..., 2:]) / 60, 0, 1)                    # the rim stays as it is, the purple calms down
        a[..., :3] = (f * gold + (g + (f - g) * .74) * [.80, .92, .90] * (1 - gold)).clip(0, 255); save(shrink(a, w=220), 'ui-' + n)

def walls():
    a, b = quarters('e52b89d0'), quarters('914a35b5')
    for img, n in zip(a[:3] + b[:3], ['bank', 'ice', 'lab', 'boiler', 'clock', 'scorch']): save(repeat(img, 640), 'wall-' + n, q=84)
    save(repeat(patch(a[3], (850, 850, 998, 998), -150, 0), 640), 'wall-gold', q=84)
    # Three patterns that only ever serve as light and dark, one to a channel: water light, oil folds, fog.
    f = quarters('4f16cb6d')
    save(Image.merge('RGB', [repeat(q, 512).convert('L') for q in f[:3]]), 'flow', q=90)
    e = np.asarray(art('fbc0e74f')); cut = 2688 - 200
    for n, y0, y1 in (('bank', 134, 294), ('ice', 394, 616), ('lab', 666, 910), ('gold', 958, 1128), ('boiler', 1228, 1425)):
        strip = unpink(np.concatenate([np.full((44, cut, 3), e[20, 20], np.uint8), e[y0:y1, :cut]]))[44:]
        save(shrink(loop(strip), h=round((y1 - y0) / 2)), 'edge-' + n, q=86)

def effects():
    # Everything that flashes, drifts, splashes or hangs, packed on one sheet.
    fx = {}
    for k, a in enumerate(split(unsigned(art('2e34a101')), 3, 3)): fx[f'boom{k}'] = shrink(glow(a, 1.0 if k < 1 else 2.0), w=230)
    for k, a in enumerate(split(unsigned(art('9ff9b78f')), 4, 4)[:15]):
        mid = 512 // 2; fx[f'flame{k}'] = shrink(glow(a[512 - 65 - 410:512 - 50, mid - 135:mid + 135], 1.5), h=150)
    for k, a in enumerate(split(unsigned(art('74a0f027')), 3, 3)): fx[f'puff{k}'] = shrink(tight(body(a)), w=170)
    a = unsigned(art('1b1b3a6b'))
    for n, x0, x1, y0, y1, w in (('crown', 80, 655, 180, 720, 200), ('dash', 720, 1300, 180, 720, 200), ('drops', 1930, 2390, 200, 730, 170),
                                 ('ripple', 40, 705, 1080, 1420, 200), ('splat', 740, 1250, 960, 1520, 200)):
        fx[n] = shrink(tight(body(a[y0:y1, x0:x1])), w=w)
    for a, n, w in zip(split(unsigned(art('94dbca27')), 3, 3), ['halo', 'star4', 'ring', 'firering', 'comet', 'sparks', 'bolt', 'rays', 'speck'], [200, 240, 230, 230, 230, 230, 220, 300, 70]):
        q = glow(a); fx[n] = shrink(q if n in ('halo', 'rays', 'ring', 'firering', 'sparks') else tight(q, 4, 14), w=w)
    for a, n, w in zip(cells('f25fb412', 4, 3, unpink), ['chain', 'lantern', 'gauge', 'crates', 'keg', 'banner', 'gear', 'cog', 'web', 'shelf'], [46, 0, 0, 0, 0, 120, 200, 130, 150, 190]):
        if w: fx['d-' + n] = shrink(a, w=w)
    pack(fx)

def pack(fx):
    """Rows on a 2048 sheet, tallest first, and a little module that says where everything is."""
    W = 2048; x = y = 6; row = 0; sheet = Image.new('RGBA', (W, W)); where = {}
    for n, im in sorted(fx.items(), key=lambda q: -q[1].height):
        if x + im.width + 6 > W: x = 6; y += row + 10; row = 0
        sheet.paste(im, (x, y)); where[n] = [x, y, im.width, im.height]; x += im.width + 10; row = max(row, im.height)
    assert y + row < W, 'the effects do not fit'
    print('effects sheet filled to', y + row)
    save(sheet.crop((0, 0, W, y + row + 8)), 'fx', q=88)
    with open(os.path.join(ROOT, 'src', 'fx-map.js'), 'w', newline='\n') as f:
        f.write('// Where each effect is on assets/fx.webp: x, y, width, height.\n// Written by tools/make-art.py. Do not edit by hand.\nexport const FX = {\n')
        for n, v in sorted(where.items()): f.write(f"  '{n}': {v},\n")
        f.write('};\n')

FLICK = 169 / 311                 # his head is this much smaller in the game than on the sheet

# --- the wardrobe: five sheets of parts, four across and two down, on magenta ---

PARTS = [
    ('142bb3df', ['tophat', 'crown', 'wizard', 'pirate', 'cowboy', 'chef', 'viking', 'firehat']),
    ('a03d8eb6', ['miner', 'propeller', 'beanie', 'party', 'blond', 'mohawk', 'cone', 'bomb']),
    # The seventh face looked too much like a film character's mask, so it stays out.
    ('554aef2b', ['shades', 'glasses', 'heromask', 'goggles', 'eyepatch', 'moustache', None, 'starglasses']),
    ('b2663d8d', ['scarf', 'bowtie', 'medal', 'bandana', 'cape', 'jetpack', 'wings', 'dragonwings']),
    ('c98b8421', ['tuxedo', 'supersuit', 'piratevest', 'firejacket', 'spacesuit', 'armour', 'ninja', 'overalls']),
]
# These hats were painted showing their inside. His head goes there, so what is
# under the front edge is cut away. Points along that edge, on a sheet 1500 wide.
OPEN = {
    'crown': [(440, 361), (460, 364), (478, 357), (520, 352), (570, 350), (622, 352), (660, 358), (678, 364), (696, 361)],
    'wizard': [(752, 368), (765, 370), (780, 362), (820, 356), (860, 349), (880, 348), (920, 351), (960, 361), (1000, 370), (1030, 372), (1060, 370), (1085, 367), (1108, 372)],
    'pirate': [(1200, 363), (1215, 354), (1240, 346), (1270, 341), (1295, 340), (1325, 341), (1355, 347), (1380, 356), (1391, 364)],
    'chef': [(458, 825), (476, 821), (492, 812), (515, 806), (560, 803), (605, 804), (640, 811), (659, 820), (676, 825)],
    'viking': [(808, 817), (829, 815), (845, 808), (870, 802), (905, 799), (940, 799), (980, 802), (1015, 808), (1034, 816), (1056, 817)],
    'firehat': [(1130, 789), (1143, 787), (1150, 783), (1165, 782), (1185, 786), (1210, 793), (1240, 798), (1290, 801), (1340, 798), (1370, 793), (1400, 786), (1420, 782), (1435, 783), (1443, 787), (1458, 789)],
}

def between(alpha, at, reach):
    """The middle of the empty gap nearest to a grid line, as some parts reach over it."""
    full = (alpha[:, at - reach:at + reach] > 24).sum(0)
    free = np.nonzero(full == full.min())[0]
    run = min(np.split(free, np.nonzero(np.diff(free) > 1)[0] + 1), key=lambda r: abs(r.mean() - reach))
    return at - reach + int(run.mean())

def partsheet(job):
    part, names = job
    img = art(part); k = img.width / 1500
    d = ImageDraw.Draw(img)
    if 'spacesuit' in names:                        # a plain dial where a space agency's badge was painted
        for r, c in ((22, (150, 104, 30)), (19, (28, 84, 170)), (15, (52, 128, 222)), (6, (150, 205, 255))):
            x, y = 219 - (r == 6) * 5, 700 - (r == 6) * 5
            d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=c)
    a = np.asarray(img).copy()
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]] / k
    pale = a[..., 1].astype(int) > 60
    near = np.abs(xx - 1432.5) ** .8 + np.abs(yy - 933) ** .8 < 36 ** .8             # Gemini's mark, pale pink
    a[near & pale & (a[..., 0] > 200) & (a[..., 2] > 200)] = (255, 0, 255)
    soft = (np.abs(xx - 1432.5) < 34) & (np.abs(yy - 933) < 34) & (a[..., 0] > 200) & (a[..., 2] > 200)
    a[soft] = (255, 0, 255)
    rgba = unpink(Image.fromarray(a))
    for name in names:
        if name in OPEN:
            xs, ys = zip(*OPEN[name])
            edge = np.interp(xx[0], xs, ys)
            inside = (xx > xs[0]) & (xx < xs[-1]) & (yy < ys[0] + 60)
            keep = np.clip((edge[None, :] - yy) * k / 2 + .5, 0, 1)
            rgba[..., 3] = np.where(inside & (yy > min(ys) - 5), rgba[..., 3] * keep, rgba[..., 3]).astype(np.uint8)
    h, w = rgba.shape[:2]
    for n, name in enumerate(names):
        if not name: continue
        row = rgba[n // 4 * h // 2:(n // 4 + 1) * h // 2]
        cuts = [0] + [between(row[..., 3], c * w // 4, round(28 * k)) for c in (1, 2, 3)] + [w]
        t = tight(row[:, cuts[n % 4]:cuts[n % 4 + 1]], 2, 24)
        big = 380 if 'wings' in name else 270
        save(shrink(t, w=big) if t.shape[1] > t.shape[0] else shrink(t, h=big), 'w-' + name, q=86)

def wardrobe():
    from multiprocessing import Pool
    with Pool(len(PARTS)) as p: p.map(partsheet, PARTS)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if 'wardrobe' in sys.argv: wardrobe(); sys.exit()
    if 'three' in sys.argv: batch3(sys.argv[2:]); sys.exit()
    lab()
    if 'new' in sys.argv: sys.exit()
    # Flick: one scale for all four, so he does not change size between moods.
    flick = cells('567e9389', 2, 2)
    scale = 400 / flick[1].shape[0]
    for a, n in zip(flick, ['flick-idle', 'flick-lit', 'flick-win', 'flick-lost']):
        save(a, n, size=(round(a.shape[1] * scale), round(a.shape[0] * scale)))
    for a, n in zip(cells('24fe3aa0', 2, 2), ['vault', 'vault-hurt', 'vault-open', 'vault-door']):
        save(a, n, size=(420, 420) if n != 'vault-door' else (320, 320))
    save(biggest(key(art('5232d515'))), 'logo', height=560)
    for a, n in zip(cells('77b412fa', 3, 2), ['p-powder', 'p-oil', 'p-water', 'p-ice', 'p-wood', 'p-stone']):
        s = 200 / max(a.shape[:2]); save(a, n, size=(round(a.shape[1]*s), round(a.shape[0]*s)))
    for a, n in zip(cells('fafda63e', 3, 2), ['star', 'bar', 'gem', 'coin1', 'coin2', 'coin3']):
        save(a, n, height=160 if n == 'star' else 96)
    for part, n in (('a9684b13', 'bg-bank'), ('f7af8bb3', 'bg-ice'), ('ee6f3299', 'bg-gold')):
        save(art(part), n, size=(810, 1440), q=80)
    # Textures. Away from the corner, where the maker's mark sits.
    rock = art('9b885ee6').crop((0, 0, 1840, 1840)).resize((1304, 1304), Image.LANCZOS)
    save(seamless(rock), 'rock', q=84)
    mats = art('3ba226d9'); half = mats.width // 2; pad = 6
    sheet = Image.new('RGB', (1024, 1024))
    for k, (x, y) in enumerate(((0, 0), (half, 0), (0, half), (half, half))):
        cut = half - 2 * pad if k < 3 else half - 260
        sheet.paste(mats.crop((x + pad, y + pad, x + pad + cut, y + pad + cut)).resize((512, 512), Image.LANCZOS), ((k % 2) * 512, (k // 2) * 512))
    save(sheet, 'mats', q=82)
    batch3()
