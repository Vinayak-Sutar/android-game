// Raises the build number when a commit touches the game, and refuses the
// commit if a level no longer holds. Run by the git pre-commit hook:
//   node tools/bump-build.mjs --install

import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });

if (process.argv.includes('--install')) {
  const hook = `${root}.git/hooks/pre-commit`;
  writeFileSync(hook, '#!/bin/sh\nexec node tools/bump-build.mjs\n');
  try { chmodSync(hook, 0o755); } catch { /* Windows */ }
  console.log('pre-commit hook installed');
} else {
  const file = 'src/build.js';
  const staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
  if (staged.some((f) => (f.startsWith('src/') && f !== file) || f.startsWith('assets/') || f === 'index.html')) {
    for (const check of [['tools/check-sim.mjs'], ['tools/check-levels.mjs', '0']]) {
      const r = spawnSync(process.execPath, check, { cwd: root, encoding: 'utf8' });
      if (r.status !== 0) {
        console.log(`${r.stdout}${r.stderr}\n${check[0]} failed. Fix it, or commit with --no-verify.`);
        process.exit(1);
      }
    }
    const src = readFileSync(root + file, 'utf8');
    const n = Number(/BUILD\s*=\s*(\d+)/.exec(src)[1]) + 1;
    const d = new Date();
    const two = (v) => String(v).padStart(2, '0');
    const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
    writeFileSync(root + file, src.replace(/BUILD\s*=\s*\d+/, `BUILD = ${n}`).replace(/BUILT\s*=\s*'[^']*'/, `BUILT = '${when}'`));
    git('add', file);
    console.log(`build ${n}`);
  }
}
