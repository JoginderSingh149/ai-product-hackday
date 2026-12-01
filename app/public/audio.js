// Pure audio measurement: no transcript, no judgement of voice, tone or volume. Level is only used to tell speech from silence.
export const RATE = 16000;
export const peak = a => { let m = 0; for (const v of a) { const x = Math.abs(v); if (x > m) m = x; } return m; };
export const isSilent = a => peak(a) < 0.02;
export function speech(a, minPause = 2) {
  const n = Math.floor(RATE / 50), rms = [];
  for (let i = 0; i + n <= a.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += a[j] * a[j]; rms.push(Math.sqrt(s / n)); }
  if (!rms.length) return { speechSeconds: 0, pauses: [] };
  const sorted = [...rms].sort((x, y) => x - y), at = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const limit = Math.max(0.004, Math.min(at(0.95) * 0.15, Math.max(at(0.1) * 2.5, at(0.95) * 0.05)));
  // a burst shorter than 60 ms is treated as a click, not speech
  const loud = rms.map(v => v > limit), on = loud.map((v, i) => v && ((loud[i - 1] && loud[i - 2]) || (loud[i - 1] && loud[i + 1]) || (loud[i + 1] && loud[i + 2])));
  const first = on.indexOf(true), last = on.lastIndexOf(true);
  if (first < 0) return { speechSeconds: 0, pauses: [] };
  const pauses = []; let gap = -1;
  for (let i = first; i <= last; i++) { if (!on[i]) { if (gap < 0) gap = i; } else if (gap >= 0) { if ((i - gap) / 50 >= minPause) pauses.push({ start: gap / 50, end: i / 50 }); gap = -1; } }
  return { speechSeconds: (last - first + 1) / 50, pauses };
}
// Cut long audio at the quietest moment between 20 and 28 s, so no piece overlaps and no word is heard twice.
export function pieces(a) {
  const out = [], win = RATE / 5; let from = 0;
  while (a.length - from > 28 * RATE) {
    let best = Infinity, cut = from + 24 * RATE;
    for (let i = from + 20 * RATE; i + win <= from + 28 * RATE; i += win / 4) { let s = 0; for (let j = i; j < i + win; j++) s += a[j] * a[j]; if (s < best) { best = s; cut = i + win / 2; } }
    out.push(a.subarray(from, cut)); from = cut;
  }
  out.push(a.subarray(from)); return out;
}
