# Boom Vault

A puzzle game where every pixel is a material. Place a few pieces, light one match, and blow the vault open. While it burns you can still drop pieces, turn taps, tip trays, pump bellows and throw sparks.

Play: https://vinayak-sutar.github.io/android-game/

- Plain JavaScript modules, drawn with WebGL 2. No build step: what is in the repo is what runs.
- Run it locally with any static server, for example `python -m http.server 8765`.
- `src/sim.js` decides everything that happens, the same way every time. `src/fluid.js` only makes smoke, gas and flames look alive. `src/fx.js` adds the painted flames, blasts and splashes on top.
- `node tools/check-sim.mjs` tests the pixel world.
- `node tools/check-levels.mjs` plays every level: doing nothing must lose, the saved solution must win, and random setups show how forgiving a level is.
- `python tools/make-art.py` cuts the pictures in `assets/` out of the originals in `art/` (not in the repo).
- `python tools/make-sfx.py` builds `assets/sfx.mp3` and `src/sfx-map.js` from CC0 recordings, listed in [SOUNDS.md](SOUNDS.md).
- `src/ads.js` is the only file that knows about ads. In the browser it shows a three second stand-in.
- After cloning, run `node tools/bump-build.mjs --install`. The hook raises the build number on each commit, so the game can tell a phone that a newer build is ready.
