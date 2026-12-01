import test from 'node:test'; import assert from 'node:assert/strict'; import { topFix } from '../public/priority.js';
const f = (structure, clarity, relevance) => Object.fromEntries(Object.entries({ structure, clarity, relevance }).map(([k, score]) => [k, { score, fix: { text: `Fix ${k}. More.` } }]));
const d = (length, pace, pauses, reason = 'About 172 words a minute.') => ({ length: { score: length, reason: '' }, pace: { score: pace, reason }, pauses: { score: pauses, reason: '' }, fillers: { score: null, reason: '' } });
test('a missed question is always the top fix', () => { assert.equal(topFix(f(1, 1, 2), d(1, 1, 1)).k, 'relevance'); assert.equal(topFix(f(1, 1, 1), null).k, 'relevance'); });
test('the fix worth most to the score wins', () => { assert.equal(topFix(f(4, 2, 4), d(5, 1, 5)).k, 'clarity'); assert.equal(topFix(f(4, 4, 4), d(5, 1, 5)).k, 'pace'); assert.equal(topFix(f(3, 3, 3), d(5, 5, 5)).k, 'relevance'); });
test('only one sentence is kept', () => assert.equal(topFix(f(5, 2, 5), null).text, 'Fix clarity.'));
test('delivery alone still gives a fix, in the right direction', () => { assert.match(topFix(null, d(5, 2, 5)).text, /^Slow/); assert.match(topFix(null, d(5, 2, 5, 'About 80 words a minute.')).text, /^Speed/); });
test('nothing to fix, or nothing scored', () => { assert.equal(topFix(f(5, 5, 5), d(5, 5, 5)), null); assert.equal(topFix(null, null), null); });
