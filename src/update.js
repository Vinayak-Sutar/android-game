// Is this phone running what is on GitHub? (Same idea as Ashfall's update.js.)
//
// GitHub Pages lets browsers keep every file for ten minutes, and the game is
// a dozen separate files, so after a push a phone can show an old build, or
// half of a new one.
//   - latestBuild() asks the server for build.js, past every cache.
//   - hardRefresh() is the button: it downloads every file again, replacing
//     the browser's copies, and reloads.

import { BUILD, BUILT } from './build.js';
import { ALL } from './assets.js';

export { BUILD, BUILT };

/** The build number on the server right now, or null if it cannot be reached. */
export async function latestBuild() {
  try {
    const url = new URL('./build.js', import.meta.url);
    url.searchParams.set('t', Date.now());
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const m = /BUILD\s*=\s*(\d+)/.exec(await res.text());
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

/** Follows the imports from `entry`, downloading each file from the server. */
async function refetch(entry, onFile) {
  const seen = new Set();
  const IMPORT = /from\s*['"](\.{1,2}\/[^'"]+)['"]/g;
  let wave = [entry];
  while (wave.length) {
    const next = [];
    await Promise.all(wave.map(async (href) => {
      if (seen.has(href)) return;
      seen.add(href);
      // 'reload' goes to the server AND replaces the browser's own copy.
      const res = await fetch(href, { cache: 'reload' }).catch(() => null);
      if (!res || !res.ok) return;
      onFile(seen.size);
      for (const m of (await res.text()).matchAll(IMPORT)) next.push(new URL(m[1], href).href);
    }));
    wave = next.filter((h) => !seen.has(h));
  }
}

export async function hardRefresh(onStep = () => {}) {
  const here = new URL('../', import.meta.url);
  onStep('Downloading…');
  for (const f of ['./', './index.html']) await fetch(new URL(f, here), { cache: 'reload' }).catch(() => {});
  await refetch(new URL('./src/main.js', here).href, (n) => onStep(`Downloading… ${n}`));
  onStep('Downloading pictures…');
  await Promise.all(ALL.map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
  onStep('Restarting…');
  location.reload();
}
