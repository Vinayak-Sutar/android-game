// The one place that knows about ads. In the browser there are none, so a
// stand-in plays for three seconds. The Android app swaps this file for AdMob.

const $ = (id) => document.getElementById(id);
const SECONDS = 3;

/** Plays a reward video. True if it was watched to the end. */
export function rewarded() {
  return new Promise((done) => {
    const box = $('ad');
    let left = SECONDS;
    const end = (ok) => { clearInterval(clock); box.classList.remove('on'); $('adclose').onclick = null; done(ok); };
    const say = () => { $('adleft').textContent = left ? String(left) : '✓'; };
    const clock = setInterval(() => { left--; say(); if (left <= 0) { clearInterval(clock); setTimeout(() => end(true), 350); } }, 1000);
    $('adclose').onclick = () => end(false);
    say();
    box.classList.add('on');
  });
}
