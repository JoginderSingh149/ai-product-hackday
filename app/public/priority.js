import { CONTENT, DELIVERY, OFF_TOPIC_CAP } from './scoring.js';
const first = t => t.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
const TIP = {
  length: r => /longer than/.test(r) ? 'Cut it to under 2 minutes.' : 'Speak for at least 1 minute.',
  pace: r => +/(\d+) words/.exec(r)?.[1] > 160 ? 'Slow down to 120 to 160 words a minute.' : 'Speed up to 120 to 160 words a minute.',
  pauses: () => 'Shorten your long pauses.',
  fillers: () => 'Pause silently instead of using filler words.',
};
// The one fix that would raise this answer's score most: content is 70% and delivery 30%, as in answerScore.
// A missed question comes first because it limits the whole answer. Returns null when nothing scored below 5.
export function topFix(feedback, delivery) {
  const scored = delivery ? DELIVERY.filter(k => delivery[k].score !== null) : [], all = [];
  if (feedback) for (const k of ['relevance', ...CONTENT.filter(k => k !== 'relevance')]) all.push({ k, score: feedback[k].score, text: first(feedback[k].fix.text), gain: (5 - feedback[k].score) * (scored.length ? 0.7 : 1) / CONTENT.length });
  for (const k of scored) all.push({ k, score: delivery[k].score, text: TIP[k](delivery[k].reason), gain: (5 - delivery[k].score) * (feedback ? 0.3 : 1) / scored.length });
  if (feedback && OFF_TOPIC_CAP[feedback.relevance.score]) return all[0];
  const best = all.reduce((a, b) => !a || b.gain > a.gain + 1e-9 ? b : a, null); // ties keep the earlier one
  return best?.gain > 0 ? best : null;
}
