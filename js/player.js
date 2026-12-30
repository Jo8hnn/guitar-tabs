// Autoscroll and keeping the screen on.

/** Position is tracked as a decimal: browsers round scrollTop, so slow speeds would otherwise never move. */
export function createScroller(el, onState) {
  let speed = 15, running = false, raf = 0, last = 0, pos = 0, lastSet = 0, touching = false, quietUntil = 0;
  const atEnd = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(now - last, 100) / 1000;
    last = now;
    if (touching || now < quietUntil) {
      pos = lastSet = el.scrollTop; // the player is moving the page; follow along
    } else {
      if (Math.abs(el.scrollTop - lastSet) > 2) pos = el.scrollTop;
      pos += speed * dt;
      el.scrollTop = pos;
      lastSet = el.scrollTop;
      if (atEnd()) return stop();
    }
    raf = requestAnimationFrame(frame);
  }
  function start() {
    if (running) return;
    if (atEnd()) el.scrollTop = 0;
    running = true;
    pos = lastSet = el.scrollTop;
    last = performance.now();
    raf = requestAnimationFrame(frame);
    onState(true);
  }
  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    onState(false);
  }
  const hold = () => { quietUntil = performance.now() + 250; };
  const down = () => { touching = true; };
  const up = () => { touching = false; hold(); };
  // While held we never write scrollTop, so scroll events then are the finger's momentum.
  const scrolled = () => { if (performance.now() < quietUntil) hold(); };
  el.addEventListener('touchstart', down, { passive: true });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('wheel', hold, { passive: true });
  el.addEventListener('scroll', scrolled, { passive: true });
  return { start, stop, toggle: () => (running ? stop() : start()), setSpeed: (v) => { speed = v; }, get running() { return running; } };
}

let want = false, lock = null, asking = false;
export const canKeepAwake = 'wakeLock' in navigator;
async function acquire() {
  if (!want || !canKeepAwake || asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
    if (!want) lock.release();
  } catch { /* refused, e.g. low battery; tried again on the next tap */ }
  asking = false;
}
export function keepAwake(on) {
  want = on;
  if (on) acquire(); else { lock?.release().catch(() => {}); lock = null; }
}
document.addEventListener('visibilitychange', acquire);
document.addEventListener('pointerup', acquire);
