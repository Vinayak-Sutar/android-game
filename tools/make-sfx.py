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
AIR = 1.55           # the one knob for all of it: higher is brighter, lower is softer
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

def warm(x, top):
    """The house tone. Ears tire of 2 to 5 kHz first, so there is a dip there, and little above top."""
    n = len(x) + 4096
    X = np.fft.rfft(x, n); f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    X *= 1 - (1 - db(-3.5)) * np.exp(-(np.log2(f / 3000) / 0.75) ** 2)
    X *= 1 / np.sqrt(1 + (95 / f) ** 4) / np.sqrt(1 + (f / (top * AIR)) ** 4)
    return np.fft.irfft(X, n)[:len(x)]

halls = {}
def room(x, wet, length):
    """A little of the vault around it: a dark, short echo that rounds off the edges."""
    if length not in halls:
        n = int(length * SR); r = np.random.default_rng(7).standard_normal(n) * np.exp(-np.arange(n) / SR / (length / 5))
        r = tone(r, hp=220, lp=1900); r[:int(0.006 * SR)] = 0; halls[length] = r / np.sqrt((r * r).sum())
    r = halls[length]; n = len(x) + len(r); N = 1 << int(np.ceil(np.log2(n)))
    y = np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(r, N), N)[:n]
    y[:len(x)] = y[:len(x)] * db(wet) + x; y[len(x):] *= db(wet)
    return y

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
    """How loud it seems on a phone: the loudest 60 ms above the bass, and treble counts for more."""
    y = tone(np.pad(x, 400), hp=300, shelf=(1800, 5)); n = int(0.06 * SR)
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

def mix(level, *layers, press=0, end=None, fo=0.05, top=3600, soft=0.003, echo=-15, hall=0.35, crest=13):
    """top: where the treble ends. soft: seconds the start takes. crest: how far, in decibels, a peak may stick out."""
    n = max(int(t * SR) + len(x) for t, x in layers); y = np.zeros(n)
    for t, x in layers: y[int(t * SR):int(t * SR) + len(x)] += x
    if end: y = y[:int(end * SR)]
    if press: y = squeeze(y, press)
    y = fade(warm(y, top), soft, min(fo, len(y) / SR / 2))
    if echo: y = room(y, echo, hall)
    y = y[:len(y) - int(np.argmax(np.abs(y[::-1]) > np.abs(y).max() * 0.006))]     # nothing after it is over
    y = fade(y, 0.0005, min(0.04, len(y) / SR / 3))
    return ceiling(y * db(level) / loud(y), min(0.8, db(level + crest)))

def snaps(name, n, d=0.09):
    """The n clearest pops in a recording of a fire."""
    x = tone(load(name)[:SR * 20], hp=350); e = np.abs(tone(x, hp=900)); out = []
    while len(out) < n:
        i = int(e.argmax()); e[max(0, i - SR // 5):i + SR // 5] = 0
        y = x[max(0, i - 120):i + int(d * SR)]; out.append((0, fade(y, 0.002, d * 0.7) / np.abs(y).max()))
    return out

def ring(name, a, length, over=0.6, **eq):
    """A stretch that runs into its own beginning without a seam."""
    n, k = int(length * SR), int(over * SR); x = tone(load(name)[int(a * SR):][:n + k], **eq)
    w = np.linspace(0, np.pi / 2, k); y = x[:n].copy(); y[:k] = x[:k] * np.sin(w) + x[n:n + k] * np.cos(w)
    return y

W, S1, S2, BANG, WET, FALL, RPG = 'metal-wood', 'sfx1', 'sfx2', 'bang', 'water', 'falling', 'rpg'

def kit():
    k = {}
    # --- fingers on the screen: small, round, wooden
    k['tap'] = [mix(-29, cut(f'{S1}/plop_01', rate=0.95), top=2600)]
    k['pick'] = [mix(-27, cut(f'{S1}/plop_02', a=0.02, rate=r), top=2600) for r in (1.0, 1.1)]
    k['place'] = [mix(-23, cut(f'{W}/wood_hammer_01', rate=r), cut(f'{S1}/plop_01', g=-5, rate=0.7), top=2800) for r in (0.85, 0.95)]
    k['no'] = [mix(-26, cut(f'{W}/wood_hit_07', rate=0.72), cut(f'{W}/wood_hit_07', t=0.11, rate=0.62, g=-2), top=2600)]
    # --- what is let go
    k['powder'] = [mix(-27, cut(f'{RPG}/stones_03', a=a, d=0.36, fi=0.03, fo=0.2, rate=0.62), cut(f'{S1}/paper_02', a=0.1, d=0.4, fi=0.08, fo=0.22, g=-5, rate=0.75), top=2300, soft=0.02) for a in (0, 0.12)]
    k['oil'] = [mix(-24, cut(f'{WET}/bubble_02', rate=r), cut(f'{WET}/slime_16', t=0.03, g=-6), cut(f'{WET}/bubble_02', t=0.17, rate=r * 1.25, g=-5), top=2600) for r in (0.85, 0.95)]
    k['water'] = [mix(-25, cut(f'{WET}/bubble_02', rate=r * 1.3), cut(f'{WET}/splash_14', t=0.02, g=-4, rate=0.62, fi=0.01, fo=0.2, lp=3800), cut(f'{WET}/slime_16', t=0.12, g=-6, rate=r), top=4200, soft=0.006) for r in (1.0, 1.15)]
    k['gas'] = [mix(-27, cut(f'{RPG}/spell_fire_07', rate=0.75, fi=0.1, fo=0.3, hp=200), cut(f'{S2}/sfx100v2_air_02', d=0.6, fi=0.1, fo=0.4, rate=0.6, g=-10, lp=1800, die=0.3), top=2000, soft=0.03)]
    k['stone'] = [mix(-23, cut(f'{FALL}/bfh1_hit_06', rate=0.95), cut(f'{FALL}/bfh1_wood_hit_03', g=-3), top=2600)]
    k['metal'] = [mix(-25, cut(f'{S1}/metal_04', d=0.4, fo=0.2, rate=0.9), cut(f'{W}/metal_sheet_05', g=-9, rate=0.75), top=2800)]
    k['ice'] = [mix(-26, cut(f'{S1}/glass_01', rate=0.5, fo=0.2), cut(f'{S1}/plop_02', g=-1, rate=1.2), top=3600, soft=0.005)]
    # --- fire: air and wood, no spit
    k['match'] = [mix(-22, cut(f'{RPG}/spell_fire_07', fo=0.25, hp=120), cut(f'{RPG}/spell_fire_06', g=-9, d=0.6, fi=0.03, fo=0.35, die=0.25, rate=0.7, lp=2200), top=2600, soft=0.012)]
    k['catch'] = [mix(-30, cut(f'{RPG}/spell_fire_07', a=0.04, d=0.3, fi=0.04, fo=0.18, rate=r, hp=200), top=2000, soft=0.02) for r in (1.15, 1.3, 1.0)]
    k['crack'] = [mix(-31, s, top=3200, soft=0.002, crest=11) for s in snaps('fire-1/fire-1', 4) + snaps('fireplace/fire', 3)]
    k['fling'] = [mix(-21, cut('flame/flame_0', rate=1.5, fi=0.03, fo=0.15), cut(f'{RPG}/{f}', d=0.55, fi=0.08, fo=0.34, rate=0.8, a=0.05, g=-3, lp=2000), top=2400, soft=0.02) for f in ('spell_fire_02', 'spell_fire_01')]
    k['land'] = [mix(-24, cut(f'{RPG}/spell_fire_07', a=0.05, d=0.3, fi=0.01, fo=0.18), cut(f'{W}/wood_hit_07', g=-5, rate=0.8), top=2400)]
    k['bounce'] = [mix(-26, cut(f'{W}/wood_hit_07', rate=r), cut(f'{S1}/plop_02', g=-6, rate=0.9), top=2600) for r in (1.0, 1.15)]
    # --- water on fire, salt in water, ice going
    k['hiss'] = [mix(-32, cut(f'steam/steam hisses - Marker #{n}', d=0.3, fi=0.03, fo=0.2, rate=0.5, lp=1700, die=0.25), top=2000, soft=0.03) for n in (1, 2, 3)]
    k['fizz'] = [mix(-30, cut(f'{S1}/plop_02', rate=1.3), cut(f'steam/steam hisses - Marker #{n}', d=0.12, fi=0.01, fo=0.08, g=-6, rate=0.5, lp=2000), top=2300, soft=0.004) for n in (4, 2)]
    k['drip'] = [mix(-31, cut(f'bubbles/bubbles-single1', rate=r), top=2600) for r in (1.1, 1.3)]
    # --- things that break, fall and move
    k['smash'] = [mix(-21, cut('glass/glass_breaking', d=0.8, fo=0.35, rate=r), cut(f'{FALL}/bfh1_hit_08', g=-4, rate=0.8), top=4600, soft=0.005) for r in (0.76, 0.84)]
    k['thud'] = [mix(-19, cut(f'{S1}/slam_02'), cut(f'{FALL}/bfh1_hit_06', g=-3, rate=0.8), cut(f'{FALL}/bfh1_wood_hit_03', g=-4), top=2400, hall=0.6)]
    k['chip'] = [mix(-28, cut(f'{FALL}/{n}', d=0.3, fo=0.15, rate=0.7), top=2300) for n in ('bfh1_rock_falling_02', 'bfh1_rock_breaking_01')]
    k['press'] = [mix(-23, cut('metal-do/metal_button_press2', rate=0.75), cut(f'{W}/metal_slam_01', g=-4), top=2600)]
    k['valve'] = [mix(-25, cut('metal-do/metal_button_press2', rate=0.85), cut(f'{S1}/metal_04', t=0.06, g=-8, rate=0.8, d=0.3, fo=0.2), top=2500), mix(-25, cut('metal-do/metal_button_press2', rate=0.7), top=2300)]
    k['dry'] = [mix(-27, cut('bubbles/bubbles-single3', rate=0.9), top=2600)]
    k['puff'] = [mix(-21, cut('flame/flame_0', d=0.42, fi=0.02, fo=0.2), cut(f'{RPG}/spell_fire_07', t=0.02, g=-4, rate=0.85, fi=0.03, fo=0.2), top=2000, soft=0.015)]
    k['clack'] = [mix(-22, cut(f'{W}/wood_slam_02', rate=0.75), cut(f'{W}/wood_hammer_01', g=-3, rate=0.8), top=2500)]
    # --- bangs: round and deep, felt more than they sting
    k['boom1'] = [mix(-22, cut(f'{BANG}/{b}', d=0.5, fo=0.25, die=0.2), cut(f'{S1}/{h}', g=-5, rate=0.85), end=0.5, fo=0.2, top=2600, soft=0.003, crest=11) for b, h in (('bang_08', 'explosion'), ('bang_10', 'hit_04'), ('bang_07', 'explosion'))]
    k['boom2'] = [mix(-19.5, cut(f'{BANG}/{a}', rate=0.92), cut(f'{BANG}/{b}', g=-3, rate=0.8), cut(f'{S1}/explosion', g=-7, rate=0.7), end=0.9, fo=0.4, top=2600, soft=0.003, hall=0.6, crest=11) for a, b in (('bang_07', 'bang_03'), ('fw_06', 'bang_10'), ('cannon_02', 'bang_08'))]
    k['boom3'] = [mix(-17.5, cut('chunky/Chunky_Explosion', d=1.7, fo=1.0, die=0.5, rate=1.1), cut(f'{BANG}/{a}', g=-2, rate=0.75), cut(f'{BANG}/bang_03', g=-3, rate=0.85), end=1.5, fo=0.8, top=2600, soft=0.004, hall=0.9, crest=11) for a in ('cannon_02', 'bang_07')]
    # --- the vault
    k['hold'] = [mix(-30, cut(f'{BANG}/cannon_02', d=0.8, rate=0.8, rev=True, fi=0.4, fo=0.06, hp=90), top=1200, soft=0.1)]
    k['clank'] = [mix(-21, cut(f'{S1}/gong_01', rate=0.62, d=1.0, fo=0.6), cut(f'{W}/metal_slam_01', g=-1), top=2200, soft=0.005, hall=0.6)]
    k['open'] = [mix(-16, cut('chunky/Chunky_Explosion', d=1.8, fo=1.0, die=0.55), cut(f'{BANG}/cannon_02', g=-1, rate=0.7), cut(f'{W}/metal_slam_01', g=-3, rate=0.8), cut(f'{S1}/gong_01', t=0.03, g=-11, rate=0.7, fo=0.6), end=1.8, fo=0.8, top=2200, soft=0.006, hall=0.9, crest=11)]
    k['coins'] = [mix(-25, cut(f'{RPG}/item_coins_02', rate=0.8), cut(f'{RPG}/item_coins_04', t=0.12, d=1.2, fo=0.5, g=-5, rate=0.7), cut(f'{RPG}/item_coins_02', t=0.45, g=-4, rate=0.9), cut(f'{RPG}/item_coins_02', t=0.8, g=-8, rate=0.75), top=4800, soft=0.006, hall=0.6, crest=12)]
    # --- how it went. The same tune on two instruments, and three bells: Sa, Ga and Pa of the music.
    J = 'jingles/jingles_'
    k['won'] = [mix(-21, cut(J + 'STEEL10', fo=0.2), cut(J + 'PIZZA10', g=-3, fo=0.1), hall=0.9)]
    k['lost'] = [mix(-24, cut(J + 'PIZZA11', fo=0.1), cut(J + 'STEEL11', g=-8, fo=0.2), hall=0.6)]
    k['star'] = [mix(-25, cut('bells/bell_ding1', rate=r, d=1.2, fo=0.6), top=5000, soft=0.005, hall=0.9, echo=-12, crest=11) for r in (0.8237, 1.0296, 1.2355)]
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
    L = 5.5; f = ring('fireplace/fire', 2.0, L, hp=330, lp=1500 * AIR); f = f * db(-25) / np.sqrt((tone(f, hp=300) ** 2).mean()); f = ceiling(f, 0.35)
    loop = f'[{at() + 0.2:.4f}, {L}]'; y += [np.r_[f, f[:int(0.5 * SR)]], np.zeros(int(0.1 * SR))]
    y = np.concatenate(y)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', '-map_metadata', '-1', os.path.join(ROOT, 'assets', 'sfx.mp3')], input=y.astype(np.float32).tobytes(), check=True)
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
