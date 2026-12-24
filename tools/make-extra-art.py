"""Pictures made from the ones in assets/, so the new pieces and the lab match
the rest without painting anything new.   python tools/make-extra-art.py"""
import os, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

A = os.path.join(os.path.dirname(__file__), '..', 'assets')
load = lambda n: Image.open(os.path.join(A, n + '.webp'))
def save(img, n, q=88):
    p = os.path.join(A, n + '.webp'); img.save(p, quality=q, method=6); print(n, img.size, os.path.getsize(p) // 1024, 'KB')

def hsv(img):
    a = np.asarray(img.convert('RGBA')).astype(np.float32) / 255
    h = np.asarray(img.convert('RGB').convert('HSV')).astype(np.float32) / 255
    return a[..., 3], h[..., 0], h[..., 1], h[..., 2]
def back(alpha, h, s, v):
    rgb = Image.fromarray((np.stack([h % 1, s.clip(0, 1), v.clip(0, 1)], -1) * 255).astype(np.uint8), 'HSV').convert('RGB')
    rgb.putalpha(Image.fromarray((alpha * 255).astype(np.uint8))); return rgb

# Gas: the oil flask, its purple turned into a light green haze.
a, h, s, v = hsv(load('p-oil'))
m = ((h > .68) & (h < .88) & (s > .25)).astype(np.float32)
m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255
g = back(a, np.where(m > .3, .36, h), s * (1 - m) + m * (.30 + .35 * s), v * (1 - m) + m * (.62 + .42 * v))
save(g, 'p-gas')

# Firesalt: the powder bag in pale ice blue, rope left alone.
a, h, s, v = hsv(load('p-powder'))
red = (((h < .045) | (h > .93)) & (s > .35)).astype(np.float32)
red = np.asarray(Image.fromarray((red * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255
save(back(a, np.where(red > .4, .52, h), s * (1 - red) + red * .38 * s, v * (1 - red) + red * np.minimum(1, v * 1.12 + .10)), 'p-salt')

# Copper bar and weight, drawn large and shrunk.
def bevel(w, h, r, top, low, edge, k=4):
    img = Image.new('RGBA', (w * k, h * k)); d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, w * k - 1, h * k - 1), r * k, fill=edge)
    grad = np.linspace(0, 1, h * k)[:, None, None]
    body = (np.array(top)[None, None] * (1 - grad) + np.array(low)[None, None] * grad).repeat(w * k, 1)
    body = Image.fromarray(body.astype(np.uint8)); mask = Image.new('L', img.size)
    ImageDraw.Draw(mask).rounded_rectangle((3 * k, 3 * k, (w - 3) * k - 1, (h - 3) * k - 1), max(1, r - 2) * k, fill=255)
    img.paste(body, (0, 0), mask); return img, ImageDraw.Draw(img)
k = 4
img, d = bevel(200, 34, 8, (255, 178, 118), (190, 92, 48), (92, 38, 24))
d.rounded_rectangle((10 * k, 6 * k, 190 * k, 11 * k), 3 * k, fill=(255, 224, 190, 255))
for x in (16, 176): d.rectangle((x * k, 3 * k, (x + 7) * k, 31 * k), fill=(150, 68, 36, 255)); d.rectangle((x * k, 3 * k, (x + 7) * k, 9 * k), fill=(226, 146, 96, 255))
save(img.resize((200, 34), Image.LANCZOS), 'p-copper')

img, d = bevel(208, 160, 22, (104, 114, 150), (52, 57, 86), (24, 24, 44))
d.rounded_rectangle((16 * k, 10 * k, 192 * k, 20 * k), 5 * k, fill=(158, 170, 206, 255))
for cx, cy in ((26, 34), (182, 34), (26, 134), (182, 134)):
    d.ellipse(((cx - 8) * k, (cy - 8) * k, (cx + 8) * k, (cy + 8) * k), fill=(30, 32, 54, 255)); d.ellipse(((cx - 6) * k, (cy - 7) * k, (cx + 6) * k, (cy + 5) * k), fill=(140, 150, 186, 255))
d.ellipse((60 * k, 38 * k, 148 * k, 126 * k), fill=(24, 24, 44, 255)); d.ellipse((64 * k, 41 * k, 144 * k, 121 * k), fill=(246, 184, 48, 255)); d.ellipse((76 * k, 53 * k, 132 * k, 109 * k), fill=(24, 24, 44, 255))
weight = img.resize((208, 160), Image.LANCZOS)
star = load('star').convert('RGBA').resize((52, 51), Image.LANCZOS); weight.alpha_composite(star, (78, 55))
save(weight, 'p-weight')

# The lab: the bank after the alchemist moved in.
a, h, s, v = hsv(load('bg-bank'))
lamp = ((h > .03) & (h < .14) & (v > .45)).astype(np.float32)
lamp = np.asarray(Image.fromarray((lamp * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32) / 255
lab = back(np.ones_like(a), np.where(h > .4, .40 + (h - .68) * .5, h * .4 + .26), s * .95 + .06, v * 1.12 + lamp * .10).convert('RGB')
save(lab, 'bg-lab', 80)
