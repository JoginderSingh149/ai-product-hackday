import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import { createApp } from '../server.mjs'; import { makeFeedback } from '../feedback.mjs';
// Each test gets its own server; allowed hosts must be known before it listens.
let port = 18770;
async function site(o = {}) {
  const host = `127.0.0.1:${++port}`, app = createApp({ dbPath: ':memory:', vendorDir: '/nonexistent', hosts: [host], ...o });
  await new Promise((r, n) => app.on('error', n).listen(port, '127.0.0.1', r));
  const client = () => { let ck = ''; return async (method, p, body, h = {}) => { const r = await fetch(`http://${host}${p}`, { method, headers: { origin: `http://${host}`, 'content-type': 'application/json', cookie: ck, ...h }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; const t = await r.text(); return { status: r.status, sc, headers: r.headers, body: t.startsWith('{') ? JSON.parse(t) : t }; }; };
  return { host, client, close: () => new Promise(r => { app.closeAllConnections(); app.close(r); }) };
}
const pw = 'correct horse 1', measures = { speechSeconds: 60, pauses: [], fillers: [] };
const answer = { q: 0, transcript: 'I set up a daily check-in and we finished early', measures };
const point = quote => ({ text: 't', quote });
const good = { on_topic: 'yes', evidence: { action: 'I set up', result: 'finished early', detail: 'daily check-in', learning: '' }, structure: { score: 4, reason: 'r', strength: point('daily check-in'), fix: point('invented words') }, clarity: { score: 3, reason: 'r', strength: point('finished early'), fix: point('we') }, relevance: { score: 5, reason: 'r', strength: point('I'), fix: point('') } };
const settle = async (c, id) => { for (let i = 0; i < 50; i++) { const r = await c('GET', `/api/runs/${id}`); if (r.body.attempts.every(a => a.status !== 'pending')) return r.body; await new Promise(r => setTimeout(r, 20)); } throw new Error('still pending'); };

test('accounts: sign up, cookie flags, sign out, wrong password, rate limit', async () => {
  const s = await site(), c = s.client();
  assert.equal((await c('POST', '/api/signup', { name: 'sam', password: 'short' })).status, 400);
  const up = await c('POST', '/api/signup', { name: 'sam', password: pw }); assert.equal(up.status, 200); assert.match(up.sc, /HttpOnly; SameSite=Strict/);
  assert.equal((await s.client()('POST', '/api/signup', { name: 'SAM', password: pw })).status, 409);
  assert.equal((await c('GET', '/api/me')).body.user, 'sam'); await c('POST', '/api/logout'); assert.equal((await c('GET', '/api/runs')).status, 401);
  const x = s.client(); for (let i = 0; i < 10; i++) assert.equal((await x('POST', '/api/login', { name: 'sam', password: 'wrong' })).status, 401);
  assert.equal((await x('POST', '/api/login', { name: 'sam', password: pw })).status, 429); await s.close();
});
test('one user cannot read, change or delete another user\'s data', async () => {
  const s = await site(), a = s.client(), b = s.client(); await a('POST', '/api/signup', { name: 'ann', password: pw }); await b('POST', '/api/signup', { name: 'bob', password: pw });
  const { id } = (await a('POST', '/api/runs', { planned: 2 })).body; const at = (await a('POST', `/api/runs/${id}/attempts`, answer)).body.id;
  for (const [m, p, d] of [['GET', `/api/runs/${id}`], ['DELETE', `/api/runs/${id}`], ['POST', `/api/runs/${id}/attempts`, answer], ['POST', `/api/attempts/${at}/disputed`, { disputed: true }], ['POST', `/api/attempts/${at}/feedback`]]) assert.equal((await b(m, p, d)).status, 404, `${m} ${p}`);
  assert.deepEqual((await b('GET', '/api/runs')).body.runs, []); assert.equal((await a('GET', `/api/runs/${id}`)).status, 200); await s.close();
});
test('requests from other sites and hosts, and path escapes, are refused', async () => {
  const s = await site(), c = s.client();
  assert.equal((await c('POST', '/api/signup', { name: 'eve', password: pw }, { origin: 'http://evil.example' })).status, 403);
  assert.equal((await c('POST', '/api/signup', { name: 'eve', password: pw }, { 'content-type': 'text/plain' })).status, 415);
  const raw = (p, host = s.host) => new Promise(r => http.get({ host: '127.0.0.1', port: s.host.split(':')[1], path: p, headers: { host } }, x => { x.resume(); r(x.statusCode); }));
  assert.equal(await raw('/', 'evil.example'), 403);
  for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/..%2f..%2f.env', '/vendor/../../.env', '/vendor/@desert-ant-labs/uhm/..%2f..%2f..%2fpackage.json', '/data/interviewmirror.db']) assert.equal(await raw(p), 404, p);
  assert.match((await c('GET', '/')).headers.get('content-security-policy'), /frame-ancestors 'none'/); await s.close();
});
test('bad measurements and oversized input are rejected', async () => {
  const s = await site(), c = s.client(); await c('POST', '/api/signup', { name: 'kim', password: pw }); const { id } = (await c('POST', '/api/runs', { planned: 1 })).body;
  for (const b of [{ ...answer, q: 1 }, { ...answer, q: -1 }, { ...answer, transcript: ' ' }, { ...answer, measures: { ...measures, speechSeconds: -1 } }, { ...answer, measures: { ...measures, fillers: 'x' } }, { ...answer, transcript: 'x'.repeat(9000) }]) assert.equal((await c('POST', `/api/runs/${id}/attempts`, b)).status, 400);
  assert.equal((await c('POST', `/api/runs/${id}/attempts`, { ...answer, transcript: 'x'.repeat(70000) })).status, 413);
  for (const planned of [0, 11, 1.5, '3']) assert.equal((await c('POST', '/api/runs', { planned })).status, 400); await s.close();
});
test('without an AI key, answers are saved but never given a made-up score', async () => {
  const s = await site(), c = s.client(); await c('POST', '/api/signup', { name: 'lee', password: pw }); const { id } = (await c('POST', '/api/runs', { planned: 1 })).body; await c('POST', `/api/runs/${id}/attempts`, answer);
  const r = (await c('GET', `/api/runs/${id}`)).body; assert.equal(r.attempts[0].status, 'unavailable'); assert.equal(r.attempts[0].score, null); assert.equal(r.score, null); await s.close();
});
test('feedback: only question and transcript sent, invented quotes removed, 429 retried, scores saved, retry kept separate', async () => {
  const seen = []; let n = 0;
  const ai = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { if (n++ < 2) { r.writeHead(n === 1 ? 429 : 400, { 'retry-after': '0.01' }); return r.end('{}'); } seen.push(JSON.parse(b)); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(good) } }] })); }); }); await new Promise(r => ai.listen(0, '127.0.0.1', r));
  const s = await site({ feedback: makeFeedback({ key: 'k', url: `http://127.0.0.1:${ai.address().port}` }) }), c = s.client(); await c('POST', '/api/signup', { name: 'mia', password: pw });
  const { id } = (await c('POST', '/api/runs', { planned: 1 })).body; await c('POST', `/api/runs/${id}/attempts`, answer); let r = await settle(c, id); const a = r.attempts[0];
  assert.deepEqual(Object.keys(JSON.parse(seen[0].messages[1].content)), ['question', 'answer']); assert.ok(!JSON.stringify(seen[0]).includes('mia'));
  assert.equal(a.feedback.structure.strength.quote, 'daily check-in'); assert.equal(a.feedback.structure.fix.quote, null); assert.ok(a.score > 1); const first = r.score;
  await c('POST', `/api/runs/${id}/attempts`, answer); r = await settle(c, id); assert.equal(r.attempts[1].attempt, 2); assert.equal(r.score, first);
  await c('POST', `/api/attempts/${a.id}/disputed`, { disputed: true }); assert.equal((await c('GET', `/api/runs/${id}`)).body.score, null);
  await s.close(); ai.close();
});
test('a malformed AI reply becomes "failed", not a score, and daily use is capped', async () => {
  const s = await site({ feedback: async () => { throw new Error('unexpected reply shape'); }, dailyLimit: 1 }), c = s.client(); await c('POST', '/api/signup', { name: 'noa', password: pw }); const { id } = (await c('POST', '/api/runs', { planned: 2 })).body;
  await c('POST', `/api/runs/${id}/attempts`, answer); await c('POST', `/api/runs/${id}/attempts`, { ...answer, q: 1 }); const r = await settle(c, id); assert.deepEqual(r.attempts.map(a => a.status), ['failed', 'limit']); assert.equal(r.score, null); await s.close();
});
test('users can delete a run, and an account with everything in it', async () => {
  const s = await site(), c = s.client(); await c('POST', '/api/signup', { name: 'oli', password: pw }); const { id } = (await c('POST', '/api/runs', { planned: 1 })).body; await c('POST', `/api/runs/${id}/attempts`, answer);
  assert.equal((await c('GET', '/api/runs')).body.runs.length, 1); await c('DELETE', `/api/runs/${id}`); assert.equal((await c('GET', `/api/runs/${id}`)).status, 404);
  assert.equal((await c('DELETE', '/api/account', { password: 'nope' })).status, 403); assert.equal((await c('DELETE', '/api/account', { password: pw })).status, 200); assert.equal((await c('POST', '/api/login', { name: 'oli', password: pw })).status, 401); await s.close();
});
