# Cuts, layers and levels the game's sounds, and packs them into one file.
#   python tools/make-sfx.py            writes assets/sfx.mp3 and src/sfx-map.js
#   python tools/make-sfx.py sheet F    also draws every sound to the picture F
#
# The recordings are CC0 (see SOUNDS.md) and live in art/sfx/<pack>/, which is
# not in the repo. Needs numpy and ffmpeg.
import hashlib, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art', 'sfx')
SR = 44100
MARK = 0.05          # a tick here tells the game how far the decoder shifted everything
db = lambda x: 10 ** (x / 20)

cache = {}
def load(name):
    if name not in cache:
        d, f = name.split('/')
        path = next(os.path.join(SRC, d, n) for n in os.listdir(os.path.join(SRC, d)) if n.rsplit('.', 1)[0] == f)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
        x = np.frombuffer(r.stdout, np.float32).astype(np.float64)
        x = x / np.abs(x).max()
        cache[name] = x[max(0, int(np.argmax(np.abs(x) > 0.03)) - 60):]      # starts when the sound does
    return cache[name]

def tone(x, hp=0, lp=0, shelf=None):
    """Gentle filters. shelf=(hz, db) lifts everything above hz."""
    n = len(x) + 4096
    X = np.fft.rfft(x, n); f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    if hp: X *= 1 / np.sqrt(1 + (hp / f) ** 4)
    if lp: X *= 1 / np.sqrt(1 + (f / lp) ** 4)
    if shelf: X *= 1 + (db(shelf[1]) - 1) / (1 + (shelf[0] / f) ** 2)
    return np.fft.irfft(X, n)[:len(x)]

def fade(x, fi=0.001, fo=0.03):
    x = x.copy(); a = min(len(x), int(fi * SR)); b = min(len(x), int(fo * SR))
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b) ** 2
    return x

def cut(name, t=0.0, g=0.0, rate=1.0, a=0.0, d=None, fi=0.001, fo=0.03, rev=False, die=0, **eq):
    """One layer: at time t, g decibels, played at rate, d seconds from a. die: seconds to fall to a third."""
    x = load(name)[int(a * SR):]
    if d: x = x[:int(d * SR)]
    if rate != 1:
        if rate > 1: x = tone(x, lp=19000 / rate)
        x = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)
    if eq: x = tone(x, **eq)
    if rev: x = x[::-1]
    if die: x = x * np.exp(-np.maximum(0, np.arange(len(x)) / SR - 0.04) / die)
    return t, fade(x, fi, fo) / np.abs(x).max() * db(g)

def loud(x):
    """What a phone speaker makes of it: the loudest 60 ms above the bass."""
    y = tone(np.pad(x, 400), hp=380); n = int(0.06 * SR)
    c = np.cumsum(np.r_[0, y * y])
    return np.sqrt((c[n:] - c[:-n]).max() / n) if len(c) > n + 1 else np.sqrt((y * y).sum() / n)

def squeeze(x, ratio=2.5, under=-22, block=64):
    """Evens out loud and soft, so a bang still has a body on a small speaker."""
    n = -(-len(x) // block); e = np.sqrt((np.pad(x, (0, n * block - len(x))).reshape(n, block) ** 2).mean(1)); e /= e.max() + 1e-9
    s = 0.0; out = np.empty(n)
    for i, v in enumerate(e):
        s = s + (v - s) * 0.12 if v > s else s * 0.985 + v * 0.015      # slow to react: the first punch gets through
        out[i] = min(1.0, (s / db(under)) ** (1 / ratio - 1)) if s > 0 else 1.0
    return x * np.interp(np.arange(len(x)), np.arange(n) * block, out)

def ceiling(x, top=0.93):
    n = int(0.003 * SR); a = np.pad(np.abs(x), n)
    if a.max() <= top: return x
    m = np.lib.stride_tricks.sliding_window_view(a, 2 * n + 1).max(1)
    g = np.minimum(1, top / np.maximum(m, 1e-9))
    return x * np.minimum(np.convolve(np.pad(g, n // 2, 'edge'), np.ones(n) / n, 'same')[n // 2:n // 2 + len(x)], 1).clip(0, top / np.maximum(np.abs(x), 1e-9))

def mix(level, *layers, press=0, end=None, fo=0.05):
    n = max(int(t * SR) + len(x) for t, x in layers); y = np.zeros(n)
    for t, x in layers: y[int(t * SR):int(t * SR) + len(x)] += x
    if end: y = y[:int(end * SR)]
    y = tone(y, hp=45)
    if press: y = squeeze(y, press)
    y = y[:len(y) - int(np.argmax(np.abs(y[::-1]) > np.abs(y).max() * 0.004))]     # nothing after it is over
    y = fade(y, 0.0005, min(fo, len(y) / SR / 2))
    return ceiling(y * db(level) / loud(y))

def snaps(name, n, d=0.09):
    """The n sharpest cracks in a recording of a fire."""
    x = tone(load(name)[:SR * 20], hp=900); e = np.abs(x); out = []
    while len(out) < n:
        i = int(e.argmax()); e[max(0, i - SR // 5):i + SR // 5] = 0
        y = x[max(0, i - 90):i + int(d * SR)]; out.append((0, fade(y, 0.001, d * 0.7) / np.abs(y).max()))
    return out

def ring(name, a, length, over=0.6, **eq):
    """A stretch that runs into its own beginning without a seam."""
    n, k = int(length * SR), int(over * SR); x = tone(load(name)[int(a * SR):][:n + k], **eq)
    w = np.linspace(0, np.pi / 2, k); y = x[:n].copy(); y[:k] = x[:k] * np.sin(w) + x[n:n + k] * np.cos(w)
    return y

W, S1, S2, BANG, WET, FALL, RPG = 'metal-wood', 'sfx1', 'sfx2', 'bang', 'water', 'falling', 'rpg'

def kit():
    k = {}
    # --- fingers on the screen: short, soft, wooden
    k['tap'] = [mix(-27, cut(f'{S1}/plop_01', rate=1.1), cut(f'{S1}/switch_02', g=-9))]
    k['pick'] = [mix(-25, cut(f'{S1}/plop_02', a=0.02, rate=r), cut(f'{W}/wood_hit_07', g=-14, rate=1.5)) for r in (1.15, 1.25)]
    k['place'] = [mix(-20, cut(f'{W}/wood_hammer_01', rate=r), cut(f'{S1}/plop_01', g=-6, rate=0.8)) for r in (1.0, 1.1)]
    k['no'] = [mix(-25, cut(f'{W}/wood_hit_07', rate=0.72), cut(f'{W}/wood_hit_07', t=0.11, rate=0.62, g=-2))]
    # --- what is let go
    k['powder'] = [mix(-23, cut(f'{RPG}/stones_03', a=a, d=0.42, fo=0.2, lp=7500), cut(f'{S1}/paper_02', a=0.1, d=0.4, fi=0.08, fo=0.22, g=-7, hp=500), press=2) for a in (0, 0.12)]
    k['oil'] = [mix(-21, cut(f'{WET}/bubble_02', rate=r), cut(f'{WET}/slime_16', t=0.03, g=-5), cut(f'{WET}/bubble_02', t=0.17, rate=r * 1.25, g=-5)) for r in (0.85, 0.95)]
    k['water'] = [mix(-21, cut(f'{WET}/splash_14', fo=0.12), cut(f'{WET}/{b}', t=0.05, g=-7), press=2) for b in ('splash_12', 'splash_15')]
    k['gas'] = [mix(-25, cut(f'{S2}/sfx100v2_air_02', d=0.6, fi=0.08, fo=0.4, lp=4500, die=0.3))]
    k['stone'] = [mix(-20, cut(f'{FALL}/bfh1_hit_01', d=0.28, fo=0.15), cut(f'{RPG}/item_stone_02', t=0.01, g=-7, rate=0.8))]
    k['metal'] = [mix(-21, cut(f'{W}/metal_sheet_05'), cut(f'{S1}/metal_04', g=-6, d=0.3, fo=0.15))]
    k['ice'] = [mix(-22, cut(f'{S1}/glass_01', rate=0.85), cut(f'{RPG}/item_stone_04', g=-6))]
    # --- fire
    k['match'] = [mix(-18, cut(f'{RPG}/spell_fire_06', d=0.7, fo=0.35, die=0.28, lp=9000), cut(f'{W}/wood_cracking_02', g=-6))]
    k['catch'] = [mix(-27, cut(f'{RPG}/spell_fire_07', a=0.06, d=0.24, fi=0.02, fo=0.14, rate=r, hp=300), cut(f'{W}/{c}', t=0.03, g=-8)) for r, c in ((1.2, 'wood_cracking_01'), (1.4, 'wood_cracking_02'), (1.05, 'wood_cracking_04'))]
    k['crack'] = [mix(-23, s) for s in snaps('fire-1/fire-1', 4) + snaps('fireplace/fire', 3)]
    k['fling'] = [mix(-18, cut(f'{RPG}/{f}', d=0.55, fi=0.07, fo=0.34, rate=1.15, a=0.05, lp=8000), cut(f'{S2}/sfx100v2_air_03', g=-7, fi=0.04, fo=0.1, lp=7000)) for f in ('spell_fire_02', 'spell_fire_01')]
    k['land'] = [mix(-22, cut(f'{RPG}/spell_fire_07', a=0.05, d=0.3, fi=0.01, fo=0.18, rate=1.1), cut(f'{RPG}/item_stone_04', g=-9))]
    k['bounce'] = [mix(-24, cut(f'{RPG}/item_stone_02', rate=r), cut(f'{W}/wood_hit_07', g=-8, rate=1.4)) for r in (0.9, 1.05)]
    # --- water on fire, salt in water, ice going
    k['hiss'] = [mix(-27, cut(f'steam/steam hisses - Marker #{n}', d=0.55, fi=0.02, fo=0.35, lp=5000, die=0.25)) for n in (1, 2, 3)]
    k['fizz'] = [mix(-27, cut(f'steam/steam hisses - Marker #{n}', d=0.16, fo=0.1, lp=6500), cut(f'{W}/{c}', g=-3, rate=1.3)) for n, c in ((4, 'wood_cracking_01'), (2, 'wood_cracking_04'))]
    k['drip'] = [mix(-28, cut(f'bubbles/bubbles-single1', rate=r)) for r in (1.2, 1.45)]
    # --- things that break, fall and move
    k['smash'] = [mix(-15, cut('glass/glass_breaking', d=0.75, fo=0.3), cut(f'{FALL}/bfh1_glass_breaking_05', g=-3), press=2),
                  mix(-15, cut(f'{FALL}/bfh1_glass_breaking_01'), cut(f'{FALL}/bfh1_glass_breaking_04', t=0.02, g=-4), cut(f'{FALL}/bfh1_glass_falling_02', t=0.1, g=-8, d=0.5, fo=0.25), press=2)]
    k['thud'] = [mix(-15, cut(f'{S1}/slam_05'), cut(f'{FALL}/bfh1_hit_06', g=-1, rate=0.85), cut(f'{RPG}/stones_04', t=0.06, g=-9), press=2)]
    k['chip'] = [mix(-23, cut(f'{FALL}/{n}', d=0.3, fo=0.15), press=2) for n in ('bfh1_rock_breaking_03', 'bfh1_rock_falling_08')]
    k['press'] = [mix(-18, cut('metal-do/metal_button_press1'), cut(f'{W}/lock_open_01', t=0.1, g=-6, a=0.3), press=2)]
    k['valve'] = [mix(-20, cut('mechanical/squeakyclick2', a=0.05), cut(f'{S2}/sfx100v2_air_02', t=0.22, g=-7, d=0.7, fi=0.08, fo=0.4, lp=6500)), mix(-21, cut('mechanical/squeakyclick2', a=0.05, rate=0.9, d=0.3), cut('metal-do/metal_button_press2', t=0.2, g=-3))]
    k['dry'] = [mix(-24, cut('bubbles/bubbles-single3', rate=0.9))]
    k['puff'] = [mix(-18, cut('flame/flame_0', d=0.42, fi=0.02, fo=0.2), cut(f'{S2}/sfx100v2_air_03', t=0.03, rate=0.7, g=-2), cut(f'{W}/wood_squeak_01', g=-14))]
    k['clack'] = [mix(-18, cut(f'{W}/wood_slam_02'), cut(f'{W}/metal_hit_03', t=0.05, g=-9), press=2)]
    # --- bangs: a crack to hear, a body to feel, and bits coming down
    k['boom1'] = [mix(-16.5, cut(f'{BANG}/{b}', d=0.5, fo=0.25, die=0.16), cut(f'{S1}/hit_04', g=-6, rate=0.9), press=1.4, end=0.5, fo=0.2) for b in ('cannon_05', 'cannon_03', 'bang_05')]
    k['boom2'] = [mix(-14.5, cut(f'{BANG}/{a}', die=0.25), cut(f'{BANG}/{b}', g=-2, rate=0.8, die=0.25), cut(f'{FALL}/{c}', t=0.16, g=-15, d=0.6, fo=0.3), press=1.5, end=0.95, fo=0.4)
                  for a, b, c in (('cannon_04', 'cannon_05', 'bfh1_rock_falling_01'), ('bang_01', 'cannon_03', 'bfh1_rock_falling_09'), ('bang_07', 'cannon_04', 'bfh1_falling_05'))]
    k['boom3'] = [mix(-13, cut(f'{BANG}/cannon_02', rate=0.8), cut(f'{BANG}/cannon_04', g=-1, die=0.3), cut('explosions/explosion1_0', g=-7, d=1.7, fo=0.9, die=0.38, lp=6000), cut(f'{FALL}/bfh1_falling_04', t=0.28, g=-17), press=1.5, end=1.6, fo=0.7),
                  mix(-13, cut(f'{BANG}/cannon_01', rate=0.85), cut(f'{BANG}/bang_09', g=-1, rate=0.8), cut('chunky/Chunky_Explosion', g=-8, d=1.8, fo=1.0, die=0.4), cut(f'{FALL}/bfh1_falling_05', t=0.3, g=-16), press=1.5, end=1.6, fo=0.8)]
    # --- the vault
    k['hold'] = [mix(-23, cut(f'{BANG}/cannon_02', d=0.8, rate=0.9, rev=True, fi=0.3, fo=0.02, hp=90), press=2)]
    k['clank'] = [mix(-15, cut(f'{W}/metal_hit_03', rate=0.8), cut(f'{S1}/gong_01', g=-5, rate=0.8, d=0.9, fo=0.5), cut(f'{W}/metal_slam_01', g=-2))]
    k['open'] = [mix(-12, cut(f'{BANG}/cannon_02', rate=0.7), cut(f'{BANG}/cannon_04', die=0.3), cut('explosions/explosion1_0', g=-6, d=1.6, fo=0.9, die=0.45, lp=7000), cut(f'{W}/metal_hit_03', t=0.0, g=-5, rate=0.7), cut(f'{W}/metal_falling_01', t=0.18, g=-9), cut(f'{FALL}/bfh1_metal_falling_01', t=0.55, g=-11, rate=0.9), press=1.5, end=1.8, fo=0.7)]
    k['coins'] = [mix(-19, cut(f'{RPG}/item_coins_04', d=1.4, fo=0.4), cut(f'{RPG}/item_coins_02', t=0.12, g=-3), cut(f'{RPG}/item_coins_03', t=0.38, g=-4), cut(f'{RPG}/item_coins_01', t=0.7, g=-5), cut('goldsack/gold_sack', t=0.15, a=0.85, g=-8, lp=9000), press=2.5)]
    # --- how it went. The same tune on two instruments, and three bells in its key.
    J = 'jingles/jingles_'
    k['won'] = [mix(-16, cut(J + 'STEEL10', fo=0.2), cut(J + 'PIZZA10', g=-3, fo=0.1))]
    k['lost'] = [mix(-20, cut(J + 'PIZZA11', fo=0.1), cut(J + 'STEEL11', g=-8, fo=0.2))]
    k['star'] = [mix(-19, cut('bells/bell_ding1', rate=r, d=1.2, fo=0.6)) for r in (1.0, 1.26, 1.498)]
    return k

def main():
    k = kit(); y = [np.zeros(int(MARK * SR)), np.sin(np.arange(180) / SR * 2 * np.pi * 1500 + 1.2) * 0.8, np.zeros(int(0.15 * SR))]
    at = lambda: sum(map(len, y)) / SR
    out = []
    for name, takes in k.items():
        row = []
        for x in takes:
            row.append(f'[{at():.4f}, {len(x) / SR:.3f}]'); y += [x, np.zeros(int(0.05 * SR))]
        out.append(f"  {name}: [{', '.join(row)}],")
    # The fire never stops: played round and round from inside its own copy.
    L = 5.5; f = ring('fireplace/fire', 2.0, L, hp=260, shelf=(1500, 9)); f = f * db(-25) / np.sqrt((tone(f, hp=380) ** 2).mean()); f = ceiling(f, 0.6)
    loop = f'[{at() + 0.2:.4f}, {L}]'; y += [np.r_[f, f[:int(0.5 * SR)]], np.zeros(int(0.1 * SR))]
    y = np.concatenate(y)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', '-map_metadata', '-1', os.path.join(ROOT, 'assets', 'sfx.mp3')], input=y.astype(np.float32).tobytes(), check=True)
    stamp = hashlib.md5(open(os.path.join(ROOT, 'assets', 'sfx.mp3'), 'rb').read()).hexdigest()[:8]     # so an old copy never meets a new map
    with open(os.path.join(ROOT, 'src', 'sfx-map.js'), 'w', encoding='utf-8', newline='\n') as h:
        h.write('// Where each sound is on assets/sfx.mp3: [second it starts, how long]. Several\n// takes of the same sound follow each other. Written by tools/make-sfx.py.\n'
                f"export const STAMP = '{stamp}';\n" f'export const MARK = {MARK};\nexport const FIRE = {loop};\nexport const TAKES = {{\n' + '\n'.join(out) + '\n};\n')
    print(f'{len(y) / SR:.1f}s, {sum(map(len, k.values()))} sounds, {os.path.getsize(os.path.join(ROOT, "assets", "sfx.mp3")) // 1024} KB')
    for n, t in k.items(): print(n, ' '.join(f'{len(x) / SR:.2f}s/{20 * np.log10(loud(x)):.0f}/{20 * np.log10(np.abs(x).max()):.0f}' for x in t), end=' | ')
    if len(sys.argv) > 2: draw([(f'{n} {i + 1}', x) for n, t in k.items() for i, x in enumerate(t)] + [('fire loop', f)], sys.argv[2])

def draw(items, path, W=150, H=90, cols=9):
    from PIL import Image, ImageDraw
    im = Image.new('RGB', (cols * (W + 4), -(-len(items) // cols) * (H + 34))); fr = np.geomspace(60, 16000, H); N = 2048; hop = int(1.8 * SR / W); f = np.fft.rfftfreq(N, 1 / SR)
    for q, (n, x) in enumerate(items):
        t = np.zeros((H + 30, W, 3), np.uint8) + 20; y = np.pad(x, (N // 2, N))
        for c in range(min(W, len(x) // hop + 1)):
            v = np.interp(fr, f, np.abs(np.fft.rfft(y[c * hop:][:N] * np.hanning(N)))); v = ((20 * np.log10(v + 1e-6) + 35) / 80).clip(0, 1)[::-1]
            t[:H, c, 0] = 255 * (v * 1.6).clip(0, 1); t[:H, c, 1] = 255 * (v * 1.5 - 0.4).clip(0, 1); t[:H, c, 2] = 120 * v
            h = int(np.abs(x[c * hop:(c + 1) * hop]).max(initial=0) * 9); t[H + 9 - h:H + 10 + h, c] = (120, 200, 255)
        o = Image.fromarray(t); ImageDraw.Draw(o).text((3, H + 19), n, fill=(255, 255, 255)); im.paste(o, ((q % cols) * (W + 4), (q // cols) * (H + 34)))
    im.save(path)

if __name__ == '__main__': main()
