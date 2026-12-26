# Tunes, warms and packs the instruments of the music into one file.
#   python tools/make-music.py          writes assets/music.mp3 and src/music-map.js
#
# The recordings are CC0 (see SOUNDS.md) and live in art/music/<instrument>/,
# which is not in the repo. What they play is in src/music.js.
import hashlib, importlib.util, os, re, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
_s = importlib.util.spec_from_file_location('sfx', os.path.join(ROOT, 'tools', 'make-sfx.py')); sfx = importlib.util.module_from_spec(_s); _s.loader.exec_module(sfx)
SR, db, fade, tone, warm, room, loud, ceiling = sfx.SR, sfx.db, sfx.fade, sfx.tone, sfx.warm, sfx.room, sfx.loud, sfx.ceiling
SRC = os.path.join(ROOT, 'art', 'music')
MARK = 0.05

# Raga Bhupali in the pure tuning a tanpura asks for. A comma is the octave below, a quote the one above.
SA = 293.66
RATIO = {'S': 1, 'R': 9 / 8, 'G': 5 / 4, 'P': 3 / 2, 'D': 5 / 3}
def hz(n): return SA * RATIO[n[0]] * 2.0 ** (n.count("'") - n.count(','))
STEP = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}

def read(d, f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SRC, d, f), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    x = np.frombuffer(r.stdout, np.float32).astype(np.float64); x = x / np.abs(x).max()
    return x[max(0, int(np.argmax(np.abs(x) > 0.04)) - 90):]

def shelf_of(d, skip=()):
    """Every recording of an instrument with its true pitch. The library writes notes an octave low."""
    out = []
    for f in sorted(os.listdir(os.path.join(SRC, d))):
        m = re.search(r'_([A-G]#?)(\d)_', f)
        if not m or f in skip: continue
        say = 440 * 2 ** ((STEP[m[1]] - 9) / 12 + int(m[2]) + 1 - 4); x = read(d, f)
        s = x[int(.12 * SR):int(.9 * SR)]; n = 1 << 18; P = np.abs(np.fft.rfft(s * np.hanning(len(s)), n)); F = np.fft.rfftfreq(n, 1 / SR)
        near = (F > say * 0.965) & (F < say * 1.035); out.append((F[near][P[near].argmax()], x))
    return out

def pitched(shelf, name, bend=0.0):
    """The recording nearest to a note, brought to its exact pitch."""
    f, x = min(shelf, key=lambda q: abs(np.log2(q[0] / hz(name)))); r = hz(name) / f
    assert abs(np.log2(r)) < 0.21, (name, f)
    if r > 1: x = tone(x, lp=19000 / r)
    return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)

def finish(x, level, length, top, start=0.004, end=0.6, wet=-13, hall=1.5, cap=12):
    x = fade(x[:int(length * SR)], start, min(end, length * 0.8))
    x = room(warm(x, top), wet, hall)
    x = x[:len(x) - int(np.argmax(np.abs(x[::-1]) > np.abs(x).max() * 0.008))]; x = fade(x, 0.0005, min(0.3, len(x) / SR / 3))
    return ceiling(x * db(level) / loud(x), min(0.8, db(level + cap)))

def band():
    k = {}
    harp, flute, low, chime, lute = (shelf_of(d) for d in ('harp', 'flute', 'lowflute', 'chime', 'drone'))
    for n in ("P,", "D,", "S", "R", "G", "P", "D", "S'", "R'", "G'"):
        k['harp ' + n] = finish(pitched(harp, n), -20, 2.4, 5200, end=1.1)
    for n in ("P,", "D,", "S", "R", "G", "P", "D", "S'"):
        k['flute ' + n] = finish(tone(pitched(low, n), hp=hz(n) * 0.7), -22, 3.3, 3600, start=0.06, end=0.5, wet=-11, cap=9)
    for n in ("S", "G", "P", "S'"): k['chime ' + n] = finish(pitched(chime, n), -22, 3.4, 3200, start=0.02, end=2.0, wet=-11)
    for n in ("S,", "P,", "S"): k['lute ' + n] = finish(pitched(lute, n), -22, 3.4, 3400, start=0.006, end=1.8, wet=-12)
    for n, f, top in (('dha', 'HDrumL_Hit_v3_rr2_Sum', 1100), ('dhin', 'HDrumL_Hit_v3_rr1_Sum', 1300), ('na', 'HDrumS_Hit_v3_rr1_Sum', 1900), ('ti', 'HDrumS_HitMuted_v3_rr1_Sum', 2000), ('ke', 'HDrumL_HitMuted_v3_rr2_Sum', 1500)):
        k[n] = finish(read('drum', f + '.wav'), -22, 0.7, top, start=0.003, end=0.4, wet=-14, hall=0.8)
    k['manjira'] = finish(tone(read('manjira', 'Fing_Cymb.wav'), hp=500), -26, 1.8, 3600, start=0.006, end=1.4, wet=-10)
    return k

def main():
    k = band(); y = [np.zeros(int(MARK * SR)), np.sin(np.arange(180) / SR * 2 * np.pi * 1500 + 1.2) * 0.8, np.zeros(int(0.15 * SR))]; at = sum(map(len, y)); rows = []
    for n, x in k.items():
        rows.append(f'  "{n}": [{at / SR:.4f}, {len(x) / SR:.3f}],'); y += [x, np.zeros(int(0.05 * SR))]; at += len(x) + int(0.05 * SR)
    out = os.path.join(ROOT, 'assets', 'music.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', '-map_metadata', '-1', out], input=np.concatenate(y).astype(np.float32).tobytes(), check=True)
    stamp = hashlib.md5(open(out, 'rb').read()).hexdigest()[:8]
    with open(os.path.join(ROOT, 'src', 'music-map.js'), 'w', encoding='utf-8', newline='\n') as h:
        h.write('// Where each note is on assets/music.mp3: [second it starts, how long].\n// Written by tools/make-music.py.\n' f"export const STAMP = '{stamp}';\nexport const MARK = {MARK};\nexport const NOTES = {{\n" + '\n'.join(rows) + '\n};\n')
    print(f'{at / SR:.0f}s, {len(k)} notes, {os.path.getsize(out) // 1024} KB')

if __name__ == '__main__': main()
