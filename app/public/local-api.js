// Browser-only stand-in for the server, used by the GitHub Pages demo. Saves in this browser; sends nothing anywhere.
import { questions } from './questions.js';
import { delivery, runScore, runDelivery } from './scoring.js';
const KEY = 'interviewmirror_demo';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? { next: 1, runs: [] }; } catch { return { next: 1, runs: [] }; } };
const save = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { throw new Error('This browser could not save your interview. Its storage may be full or turned off.'); } };
const view = r => { const attempts = [...r.attempts].sort((a, b) => a.q - b.q || a.attempt - b.attempt).map(a => ({ id: a.id, q: a.q, question: questions[a.q], attempt: a.attempt, created: a.created, transcript: a.transcript, status: 'unavailable', disputed: !!a.disputed, feedback: null, delivery: r.delivery ? delivery(a.measures, a.transcript) : null, score: null })); return { id: r.id, created: r.created, planned: r.planned, delivery: r.delivery, attempts, score: runScore(attempts), deliveryScore: runDelivery(attempts) }; };
export async function localApi(method, path, body = {}) {
  const d = load(), run = id => { const r = d.runs.find(r => r.id === +id); if (!r) throw new Error('Not found'); return r; }, now = new Date().toISOString(); let m;
  if (path === '/me') return { user: 'demo', demo: true, ai: false, fillers: false };
  if (path === '/runs' && method === 'GET') return { runs: d.runs.filter(r => r.attempts.length).map(r => { const v = view(r); return { id: v.id, created: v.created, planned: v.planned, answered: v.attempts.filter(a => a.attempt === 1).length, score: v.score, deliveryScore: v.deliveryScore }; }).reverse() };
  if (path === '/runs') { const r = { id: d.next++, created: now, planned: body.planned, delivery: body.delivery !== false, attempts: [] }; d.runs.push(r); save(d); return { id: r.id }; }
  if (path === '/all' && method === 'DELETE') { localStorage.removeItem(KEY); localStorage.removeItem('im_options'); return {}; }
  if ((m = /^\/runs\/(\d+)$/.exec(path))) { const r = run(m[1]); if (method === 'DELETE') { d.runs = d.runs.filter(x => x !== r); save(d); return {}; } return view(r); }
  if ((m = /^\/runs\/(\d+)\/attempts$/.exec(path))) { const r = run(m[1]), attempt = r.attempts.filter(a => a.q === body.q).length + 1; if (attempt > 10) throw new Error('You have reached the limit of 10 attempts for this question.'); const a = { id: d.next++, q: body.q, attempt, created: now, transcript: body.transcript, measures: body.measures }; r.attempts.push(a); save(d); return { id: a.id, attempt }; }
  if ((m = /^\/attempts\/(\d+)\/disputed$/.exec(path))) { for (const r of d.runs) for (const a of r.attempts) if (a.id === +m[1]) { a.disputed = !!body.disputed; save(d); return {}; } }
  throw new Error('Not available in this demo.');
}
