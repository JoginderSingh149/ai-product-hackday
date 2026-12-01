// Shared by the server (which calculates saved scores) and the page (which explains them).
// The ranges are starting assumptions (PRD section 7.6), not evidence-based thresholds.
export const CONTENT = ['structure', 'clarity', 'relevance'];
export const DELIVERY = ['length', 'pace', 'pauses', 'fillers'];
export const LABEL = { structure: 'Structure', clarity: 'Clarity', relevance: 'Relevance', length: 'Answer length', pace: 'Pace', pauses: 'Long pauses', fillers: 'Filler words' };
export const RUBRIC = {
  structure: ['No clear order', 'Some order, but a key part is missing or vague', 'Clear opening, your own actions as the main part, and a conclusion with a result'],
  clarity: ['Vague or confusing', 'Understandable, but lacking specific detail', 'Specific throughout, and concise'],
  relevance: ['Does not answer the question', 'Answers it, but with thin evidence or no clear result', 'Answers it directly, showing what you did and what came of it'],
  length: ['Under 15 seconds', '30 to 44 seconds', '60 seconds or more, up to 2 minutes 15 seconds'],
  pace: ['Under 75 or over 210 words a minute', '90 to 104 or 176 to 190 words a minute', '120 to 160 words a minute'],
  pauses: ['More than 3 pauses of 2 seconds or longer, per minute', 'Up to 2 per minute', 'None'],
  fillers: ['More than 8 fillers a minute', 'Up to 5 a minute', 'Up to 1 a minute'],
};
export const OFF_TOPIC_CAP = { 1: 2, 2: 3 };
const step = (v, limits) => 5 - limits.filter(l => v > l).length;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function delivery(m, transcript) {
  const secs = m.speechSeconds, words = (transcript.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
  const perMin = n => n / (Math.max(secs, 30) / 60); // short answers are treated as 30 s so one slip is not exaggerated
  const none = reason => ({ score: null, reason });
  const out = {};
  out.length = secs > 135
    ? { score: secs <= 180 ? 4 : 3, reason: `${clock(secs)}: longer than the 2 minutes many video interviews allow.` }
    : { score: secs >= 60 ? 5 : secs >= 45 ? 4 : secs >= 30 ? 3 : secs >= 15 ? 2 : 1, reason: `You spoke for ${clock(secs)}.${secs < 60 ? ' Aim for at least 1:00.' : ''}` };
  if (words < 10 || secs < 3) out.pace = none('Not scored: too little speech to judge.');
  else {
    const wpm = Math.round(words / (secs / 60));
    const off = wpm < 120 ? 120 - wpm : wpm > 160 ? wpm - 160 : 0;
    out.pace = { score: off === 0 ? 5 : wpm < 120 ? step(off, [0, 15, 30, 45]) : step(off, [0, 15, 30, 50]), reason: `About ${wpm} words a minute.${off ? ` Aim for 120 to 160.` : ''}` };
  }
  const p = m.pauses.length, longest = Math.max(0, ...m.pauses.map(x => x.end - x.start));
  out.pauses = { score: p === 0 ? 5 : step(perMin(p), [0, 1, 2, 3]), reason: p ? `${plural(p, 'pause')} of 2 seconds or longer. Longest ${longest.toFixed(1)} seconds.` : 'No pauses of 2 seconds or longer.' };
  if (!m.fillers) out.fillers = none('Not scored: filler detection was not available.');
  else {
    const n = m.fillers.length, r = perMin(n);
    out.fillers = { score: step(r, [1, 3, 5, 8]), reason: n ? `${plural(n, 'filler')} detected, at ${m.fillers.map(f => clock(f.start)).join(', ')}. Detection can miss some or be wrong.` : 'No fillers detected. Detection can miss some.' };
  }
  return out;
}
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
export function answerScore(feedback, del, deliveryOn) {
  if (!feedback) return null;
  const content = mean(CONTENT.map(k => feedback[k].score));
  const d = deliveryOn ? DELIVERY.map(k => del[k].score).filter(s => s !== null) : [];
  const score = d.length ? content * 0.7 + mean(d) * 0.3 : content;
  return Math.min(score, OFF_TOPIC_CAP[feedback.relevance.score] ?? 5); // good delivery cannot rescue an answer that misses the question
}
export const deliveryMean = del => { const s = del ? DELIVERY.map(k => del[k].score).filter(x => x !== null) : []; return s.length ? mean(s) : null; };
// Shown, clearly labelled, only when content could not be scored.
export function runDelivery(attempts) { const s = attempts.filter(a => a.attempt === 1 && !a.disputed).map(a => deliveryMean(a.delivery)).filter(x => x !== null); return s.length ? mean(s) : null; }
// Average of first attempts only, leaving out answers flagged as badly transcribed. Null until one is scored.
export function runScore(attempts) {
  const s = attempts.filter(a => a.attempt === 1 && !a.disputed && a.score !== null).map(a => a.score);
  return s.length ? mean(s) : null;
}
