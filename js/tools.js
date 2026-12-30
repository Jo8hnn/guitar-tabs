// Metronome and tuner. Both make or read sound on the device; nothing is recorded or sent.
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older iOS */ } };

export function createMetronome(onBeat) {
  let ctx = null, timer = 0, next = 0, beat = 0, bpm = 100, per = 4;
  function tick() {
    // Schedule slightly ahead on the audio clock, so the beat stays steady when the page is busy.
    while (next < ctx.currentTime + 0.12) {
      const first = beat % per === 0, o = ctx.createOscillator(), g = ctx.createGain(), at = next;
      o.frequency.value = first ? 1500 : 1000;
      g.gain.setValueAtTime(first ? 0.5 : 0.3, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
      o.connect(g).connect(ctx.destination);
      o.start(at); o.stop(at + 0.06);
      const n = beat % per;
      setTimeout(() => { if (ctx) onBeat?.(n); }, Math.max(0, (at - ctx.currentTime) * 1000));
      beat++;
      next += 60 / bpm;
    }
  }
  return {
    get running() { return !!ctx; },
    get bpm() { return bpm; },
    set(b, p) { bpm = Math.min(240, Math.max(30, Math.round(b))); if (p) per = p; },
    start() {
      if (ctx) return;
      session('playback');
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      beat = 0; next = ctx.currentTime + 0.08;
      timer = setInterval(tick, 25);
      tick();
    },
    stop() { if (!ctx) return; clearInterval(timer); ctx.close(); ctx = null; session('auto'); }
  };
}

/** Average of the last few taps; a pause of 2 seconds starts again. */
export function tapTempo() {
  let taps = [];
  return (now) => {
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps = [...taps, now].slice(-6);
    return taps.length < 2 ? null : Math.round(60000 * (taps.length - 1) / (taps[taps.length - 1] - taps[0]));
  };
}

/** Pitch in Hz, or 0 when there is no clear note. Normalised autocorrelation (McLeod). */
export function detectPitch(buf, rate) {
  let energy = 0;
  for (const x of buf) energy += x * x;
  if (Math.sqrt(energy / buf.length) < 0.004) return 0;
  const max = Math.min(Math.floor(rate / 65), buf.length >> 1), min = Math.floor(rate / 500), n = new Float32Array(max + 1);
  const at = (lag) => {
    let r = 0, m = 0;
    for (let i = 0, end = buf.length - lag; i < end; i++) { const a = buf[i], b = buf[i + lag]; r += a * b; m += a * a + b * b; }
    return m ? (2 * r) / m : 0;
  };
  for (let lag = 0; lag <= max; lag++) n[lag] = at(lag);
  const peaks = [];
  let lag = 1;
  while (lag < max && n[lag] > 0) lag++;
  while (lag < max) {
    while (lag < max && n[lag] <= 0) lag++;
    let best = lag;
    while (lag < max && n[lag] > 0) { if (n[lag] > n[best]) best = lag; lag++; }
    if (best >= min && best < max && n[best] >= n[best - 1] && n[best] >= n[best + 1]) peaks.push(best);
  }
  if (!peaks.length) return 0;
  const top = Math.max(...peaks.map((p) => n[p]));
  if (top < 0.85) return 0;
  const p = peaks.find((x) => n[x] >= top * 0.93);
  const top3 = (x, l, m, r) => { const d = l - 2 * m + r; return x + (d ? (l - r) / (2 * d) : 0); };
  let period = top3(p, n[p - 1], n[p], n[p + 1]);
  // Measure across several cycles: background sound shifts the peak by the same amount, so dividing shrinks the error.
  for (const k of [2, 4]) {
    const mid = Math.round(period * k), reach = Math.max(2, Math.round(period * 0.03));
    if (mid + reach + 1 > buf.length >> 1) break;
    const v = [];
    for (let l = mid - reach - 1; l <= mid + reach + 1; l++) v.push(at(l));
    let best = 1;
    for (let i = 2; i < v.length - 1; i++) if (v[i] > v[best]) best = i;
    if (v[best] < 0.8) break;
    period = top3(mid - reach - 1 + best, v[best - 1], v[best], v[best + 1]) / k;
  }
  return rate / period;
}

export const STRINGS = [['E', 82.407], ['A', 110], ['D', 146.832], ['G', 195.998], ['B', 246.942], ['E', 329.628]];
export function nearestString(hz) {
  let best = null;
  STRINGS.forEach(([note, f], i) => {
    const cents = 1200 * Math.log2(hz / f);
    if (!best || Math.abs(cents) < Math.abs(best.cents)) best = { index: i, note, cents };
  });
  return best;
}

/** Calls onPitch(hz or 0) about 12 times a second. Resolves to a stop function. */
export async function startTuner(onPitch) {
  session('play-and-record');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) { session('auto'); throw e; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
  const an = ctx.createAnalyser();
  an.fftSize = 8192;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  const t = setInterval(() => { an.getFloatTimeDomainData(buf); onPitch(detectPitch(buf, ctx.sampleRate)); }, 80);
  return () => { clearInterval(t); stream.getTracks().forEach((x) => x.stop()); ctx.close(); session('auto'); };
}
