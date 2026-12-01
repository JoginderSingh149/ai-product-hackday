import test from 'node:test'; import assert from 'node:assert/strict';
import { speech, isSilent, pieces, RATE } from '../public/audio.js';
import { delivery, answerScore, runScore } from '../public/scoring.js';
import { quoteIsReal, check } from '../feedback.mjs';
import { kindOf, questions } from '../public/questions.js';
const noise = (s, amp) => Float32Array.from({ length: s * RATE }, (_, i) => amp * Math.sin(i * 0.11) * Math.sin(i * 0.0031 + 1));
const join = (...l) => Float32Array.from(l.flatMap(x => [...x]));
const m = (o = {}) => ({ speechSeconds: 90, pauses: [], fillers: [], ...o });
const words = n => Array(n).fill('word').join(' ');
const raw = (ev, on_topic = 'yes', score = 5) => ({ on_topic, evidence: { action: '', result: '', detail: '', learning: '', ...ev }, ...Object.fromEntries(['structure', 'clarity', 'relevance'].map(k => [k, { score, reason: 'r', strength: { text: 't', quote: '' }, fix: { text: 't', quote: '' } }])) });
const scores = (ev, q, a, on) => { const f = check(raw(ev, on), q, a); return [f.structure.score, f.clarity.score, f.relevance.score]; };
const TEAM = questions[4], WHY = questions[1], STRENGTH = questions[2], MISTAKE = questions[6], A = 'I ran the rota and we finished early and I learned to plan ahead';
const fb = n => Object.fromEntries(['structure', 'clarity', 'relevance'].map(k => [k, { score: n }]));

test('silence has no speech and is flagged', () => { const a = new Float32Array(RATE * 3); assert.equal(isSilent(a), true); assert.equal(speech(a).speechSeconds, 0); });
test('a 3 second gap is a pause; 1 second is not; edges are ignored', () => {
  const r = speech(join(noise(3, .001), noise(4, .3), noise(3, .001), noise(4, .3), noise(1, .001), noise(2, .3), noise(4, .001)));
  assert.equal(r.pauses.length, 1); assert.ok(Math.abs(r.pauses[0].end - r.pauses[0].start - 3) < .3); assert.ok(Math.abs(r.speechSeconds - 14) < .5);
});
test('quiet and loud speakers measure the same', () => { const mk = g => speech(join(noise(4, .3 * g), noise(3, .001 * g), noise(4, .3 * g))); assert.equal(mk(1).pauses.length, 1); assert.equal(mk(.3).pauses.length, 1); });
test('long audio is cut at quiet moments, with nothing lost or repeated', () => {
  const a = join(noise(24, .3), noise(1, .001), noise(40, .3)), p = pieces(a); assert.equal(p.reduce((n, x) => n + x.length, 0), a.length); assert.ok(p.every(x => x.length <= 28 * RATE)); assert.ok(Math.abs(p[0].length / RATE - 24.5) < .5);
  assert.equal(pieces(noise(10, .3)).length, 1);
});
test('pace score falls on both sides of the range', () => { const at = wpm => delivery(m({ speechSeconds: 60 }), words(wpm)).pace.score; assert.deepEqual([60, 80, 95, 110, 140, 170, 185, 200, 220].map(at), [1, 2, 3, 4, 5, 4, 3, 2, 1]); });
test('length bands match the rubric', () => assert.deepEqual([10, 20, 35, 50, 60, 120, 150, 200].map(s => delivery(m({ speechSeconds: s }), words(50)).length.score), [1, 2, 3, 4, 5, 5, 4, 3]));
test('more fillers never score higher', () => { let last = 6; for (let n = 0; n < 20; n++) { const s = delivery(m({ speechSeconds: 60, fillers: Array(n).fill({ start: 1, end: 2 }) }), words(140)).fillers.score; assert.ok(s <= last); last = s; } assert.equal(last, 1); });
test('missing filler detection gives no score, not a perfect one', () => assert.equal(delivery(m({ fillers: null }), words(200)).fillers.score, null));
test('content is 70%, delivery 30%, and delivery can be off', () => {
  const d = delivery(m({ speechSeconds: 10 }), words(5)), avg = [d.length, d.pauses, d.fillers].map(x => x.score).reduce((a, b) => a + b) / 3;
  assert.ok(Math.abs(answerScore(fb(4), d, true) - (4 * .7 + avg * .3)) < 1e-9); assert.equal(answerScore(fb(4), d, false), 4); assert.equal(answerScore(null, d, true), null);
});
test('run score uses first attempts and skips flagged or unscored answers', () => {
  const a = (score, attempt = 1, disputed = false) => ({ score, attempt, disputed });
  assert.equal(runScore([a(2), a(5, 2), a(4), a(1, 1, true), a(null)]), 3); assert.equal(runScore([a(null)]), null);
});
test('quotes must really appear', () => { assert.ok(quoteIsReal('Set up a check-in!', 'So I set up a checkin daily')); assert.ok(!quoteIsReal('saved millions', 'I set up a check-in')); assert.ok(!quoteIsReal('', 'x')); });
test('every question has a kind', () => assert.deepEqual(questions.map(kindOf), ['motivation', 'motivation', 'example', 'example', 'behavioural', 'behavioural', 'behavioural', 'example', 'behavioural', 'motivation']));
test('missing evidence limits scores, full evidence does not', () => {
  const full = { action: 'I ran the rota', result: 'finished early', detail: 'the rota', learning: 'plan ahead' };
  assert.deepEqual(scores(full, TEAM, A), [5, 5, 5]); assert.deepEqual(scores({ ...full, result: '', learning: '' }, TEAM, A), [3, 4, 3]); assert.deepEqual(scores({ ...full, action: '' }, TEAM, A), [2, 5, 2]);
  assert.deepEqual(scores({}, TEAM, A), [2, 2, 2]); assert.deepEqual(scores(full, TEAM, A, 'no'), [1, 1, 1]); assert.deepEqual(scores({ ...full, action: '' }, STRENGTH, A), [3, 3, 3]);
  assert.deepEqual(scores({}, WHY, A), [2, 2, 2]); assert.deepEqual(scores({ detail: 'the rota' }, WHY, A), [5, 5, 5]); assert.equal(scores({ ...full, learning: '' }, MISTAKE, A)[2], 3);
});
test('invented evidence counts as none, and limits are explained', () => { assert.deepEqual(scores({ action: 'I saved millions', result: 'won an award', detail: 'ISO 9001' }, TEAM, A), [2, 2, 2]); assert.match(check(raw({}), TEAM, A).structure.reason, /Limited to 2 because/); });
test('limits never raise a score', () => { const f = check(raw({}, 'yes', 1), TEAM, A); assert.equal(f.structure.score, 1); assert.ok(!/Limited/.test(f.structure.reason)); });
test('good delivery cannot rescue an off-topic answer', () => { const d = delivery(m(), words(200)); const f = fb(2); f.relevance.score = 1; assert.equal(answerScore(f, d, true), 2); f.relevance.score = 2; assert.ok(answerScore(f, d, true) <= 3); });
