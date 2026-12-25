"""Turns the full-size originals in art/ (kept out of the repo) into the small
files in assets/ that the game loads. Run by hand after changing the art:
    python tools/make-art.py         everything (slow)
    python tools/make-art.py new     only the lab, its pieces and its textures
Cuts sprites off their flat green or magenta background, crops, shrinks, saves as WebP.
"""
import glob, os, sys
import numpy as np
from PIL import Image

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

def gadgets():
    """Things to tap: wheel, pipe mouth, bellows, tray and its hinge. Drawn here until painted ones exist."""
    from PIL import ImageDraw, ImageFilter
    S = 4                                                     # drawn four times too big, then shrunk
    INK = (46, 22, 40, 255)
    def sheet(w, h): im = Image.new('RGBA', (w * S, h * S)); return im, ImageDraw.Draw(im)
    def box(*v): return [q * S for q in v]
    def shade(im, top=70, low=80):
        """Light from above, dark below, inside whatever is painted."""
        a = np.asarray(im).astype(np.float32); h = a.shape[0]
        k = np.linspace(1, -1, h)[:, None, None]
        a[..., :3] = np.clip(a[..., :3] + np.where(k > 0, k * top, k * low), 0, 255) * (a[..., :3].sum(-1, keepdims=True) > 150) + a[..., :3] * (a[..., :3].sum(-1, keepdims=True) <= 150)
        return Image.fromarray(a.astype(np.uint8))
    def done(im, n): save(np.asarray(im.resize((im.width // S, im.height // S), Image.LANCZOS)), n)
    import math
    # wheel
    im, d = sheet(180, 180); c = 90
    d.ellipse(box(4, 4, 176, 176), fill=INK); d.ellipse(box(12, 12, 168, 168), fill=(232, 58, 60, 255)); d.ellipse(box(22, 18, 150, 146), outline=(255, 150, 130, 255), width=5 * S)
    d.ellipse(box(40, 40, 140, 140), fill=INK)
    hole = Image.new('L', im.size, 255); hd = ImageDraw.Draw(hole); hd.ellipse(box(48, 48, 132, 132), fill=0)
    im.putalpha(Image.fromarray(np.minimum(np.asarray(hole), np.asarray(im.getchannel('A'))))); d = ImageDraw.Draw(im)
    for w, col in ((30, INK), (16, (232, 58, 60, 255))):
        for t in (0, 60, 120):
            x, y = math.cos(math.radians(t)) * 56, math.sin(math.radians(t)) * 56
            d.line(box(c - x, c - y, c + x, c + y), fill=col, width=w * S)
    d.ellipse(box(62, 62, 118, 118), fill=INK); d.ellipse(box(69, 69, 111, 111), fill=(255, 200, 66, 255)); d.ellipse(box(76, 73, 96, 91), fill=(255, 240, 176, 255))
    done(shade(im, 30, 60), 'g-wheel')
    # pipe mouth, opening down
    im, d = sheet(200, 150)
    d.rounded_rectangle(box(44, 2, 156, 112), 14 * S, fill=INK); d.rounded_rectangle(box(52, 10, 148, 108), 8 * S, fill=(214, 122, 66, 255)); d.rectangle(box(62, 10, 78, 108), fill=(255, 196, 138, 255)); d.rectangle(box(126, 10, 140, 108), fill=(150, 72, 40, 255))
    d.rounded_rectangle(box(20, 96, 180, 148), 16 * S, fill=INK); d.rounded_rectangle(box(28, 104, 172, 140), 10 * S, fill=(255, 200, 66, 255)); d.rounded_rectangle(box(40, 108, 160, 118), 5 * S, fill=(255, 240, 176, 255))
    done(im, 'g-pipe')
    # bellows, blowing right
    im, d = sheet(320, 220)
    d.polygon(box(210, 88, 312, 100, 312, 124, 210, 134), fill=INK); d.polygon(box(214, 97, 304, 107, 304, 117, 214, 125), fill=(255, 200, 66, 255))
    d.polygon(box(40, 26, 222, 84, 222, 138, 40, 194), fill=INK)
    for k in range(5):
        y = 40 + k * 30
        d.polygon(box(52, y, 214, 92 + k * 8, 214, 98 + k * 8, 52, y + 24), fill=((176, 70, 58, 255), (140, 48, 46, 255))[k % 2])
    for (x0, y0, x1, y1) in ((6, 30, 226, 96), (6, 190, 226, 126)):
        d.line(box(x0 + 12, y0, x1, y1), fill=INK, width=34 * S); d.ellipse(box(x0, y0 - 20, x0 + 40, y0 + 20), fill=INK); d.ellipse(box(x1 - 17, y1 - 17, x1 + 17, y1 + 17), fill=INK)
        d.line(box(x0 + 16, y0, x1, y1), fill=(222, 150, 78, 255), width=20 * S); d.ellipse(box(x0 + 8, y0 - 11, x0 + 30, y0 + 11), fill=(255, 200, 66, 255))
        d.line(box(x0 + 40, y0 + (6 if y0 < 100 else -14), x1 - 6, y1 - 4), fill=(255, 200, 130, 255), width=4 * S)
    d.ellipse(box(206, 88, 250, 134), fill=INK); d.ellipse(box(213, 95, 243, 127), fill=(255, 200, 66, 255)); d.ellipse(box(218, 98, 230, 108), fill=(255, 240, 176, 255))
    done(im, 'g-bellows')
    # tray and hinge
    im, d = sheet(400, 56)
    d.rounded_rectangle(box(0, 0, 400, 56), 22 * S, fill=INK); d.rounded_rectangle(box(8, 8, 392, 48), 15 * S, fill=(128, 142, 176, 255)); d.rounded_rectangle(box(16, 11, 384, 22), 6 * S, fill=(206, 218, 240, 255)); d.rounded_rectangle(box(16, 38, 384, 46), 4 * S, fill=(84, 94, 128, 255))
    for x in (34, 110, 290, 366): d.ellipse(box(x - 8, 20, x + 8, 36), fill=(255, 200, 66, 255), outline=INK, width=3 * S)
    done(im, 'g-tray')
    im, d = sheet(96, 96)
    d.ellipse(box(2, 2, 94, 94), fill=INK); d.ellipse(box(11, 11, 85, 85), fill=(255, 200, 66, 255)); d.ellipse(box(22, 16, 62, 46), fill=(255, 238, 170, 255)); d.arc(box(28, 28, 68, 68), 200, 520, fill=(150, 84, 20, 255), width=8 * S); d.polygon(box(60, 22, 80, 40, 56, 46), fill=(150, 84, 20, 255))
    done(im, 'g-hinge')

def amber():
    """The oil flask was painted purple. Oil is honey now, so its purples turn."""
    import colorsys
    p = os.path.join(OUT, 'p-oil.webp'); src = art('77b412fa'); a = cells('77b412fa', 3, 2)[1]
    s = 200 / max(a.shape[:2]); im = Image.fromarray(a).resize((round(a.shape[1] * s), round(a.shape[0] * s)), Image.LANCZOS)
    rgb = np.asarray(im).astype(np.float32); hsv = np.asarray(im.convert('RGB').convert('HSV')).astype(np.float32)
    h, sat, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    hit = (h > 165) & (h < 232) & (sat > 60)
    h2 = np.where(hit, 23 + (h - 200) * .12, h); s2 = np.where(hit, np.clip(sat * 1.18, 0, 250), sat); v2 = np.where(hit, np.clip(v * 1.06, 0, 255), v)
    out = np.asarray(Image.fromarray(np.stack([h2, s2, v2], -1).astype(np.uint8), 'HSV').convert('RGB'))
    save(np.dstack([out, rgb[..., 3].astype(np.uint8)]), 'p-oil')

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if 'gadgets' in sys.argv: gadgets(); amber(); sys.exit()
    lab()
    gadgets()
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
    amber()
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
