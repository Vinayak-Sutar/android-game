# Boom Vault

A puzzle game where every pixel is a material. Place a few pieces, light one match, and blow the vault open.

Play: https://vinayak-sutar.github.io/android-game/

- Plain JavaScript modules, drawn with WebGL 2. No build step: what is in the repo is what runs.
- Run it locally with any static server, for example `python -m http.server 8765`.
- `node tools/check-sim.mjs` tests the pixel world.
- `node tools/check-levels.mjs` plays every level: doing nothing must lose, the saved solution must win, and random setups show how forgiving a level is.
- `python tools/make-art.py` cuts the pictures in `assets/` out of the originals in `art/` (not in the repo).
- `python tools/make-extra-art.py` makes the lab backdrop and the newer pieces from the pictures already in `assets/`.
- `src/ads.js` is the only file that knows about ads. In the browser it shows a three second stand-in.
- After cloning, run `node tools/bump-build.mjs --install`. The hook raises the build number on each commit, so the game can tell a phone that a newer build is ready.
