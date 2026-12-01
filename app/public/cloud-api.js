// The GitHub Pages build's backend: Supabase accounts and database, plus the feedback function.
import { CLOUD } from './cloud-config.js';
import { questions } from './questions.js';
import { delivery, answerScore, runScore, runDelivery } from './scoring.js';
const KEY = 'interviewmirror_session'; // sessionStorage: signed out when the tab closes
let s = null; try { s = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* signed out */ }
const keep = v => { s = v; v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); };
const sending = new Set(), broken = new Set();
async function call(path, { method = 'GET', data, token, prefer } = {}) {
  let r; try { r = await fetch(CLOUD.url + path, { method, headers: { apikey: CLOUD.key, ...(token && { authorization: `Bearer ${token}` }), ...(data && { 'content-type': 'application/json' }), ...(prefer && { prefer }) }, body: data && JSON.stringify(data) }); } catch { throw new Error('Cannot reach the InterviewMirror service. Check your connection and try again.'); }
  const b = await r.json().catch(() => null); if (r.ok) return b;
  const code = b?.error_code ?? b?.code, e = new Error({ invalid_credentials: 'Email or password is not right.', user_already_exists: 'That email already has an account. Sign in instead.', email_address_invalid: 'That email address was not accepted.', over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.', weak_password: 'Please choose a stronger password.' }[code] ?? (code === 'P0001' ? b.message : r.status === 404 && path.startsWith('/rest') ? 'The InterviewMirror database is not set up yet.' : b?.msg ?? b?.error ?? 'Something went wrong. Please try again.')); e.status = r.status; throw e;
}
const session = b => ({ access: b.access_token, refresh: b.refresh_token, until: Date.now() + (b.expires_in - 60) * 1000, email: b.user.email });
let renewing;
async function token() {
  if (!s) throw new Error('Please sign in.');
  if (Date.now() > s.until) renewing ??= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', data: { refresh_token: s.refresh } }).then(b => keep(session(b)), e => { if (e.status === 400 || e.status === 401) { keep(null); throw new Error('You have been signed out. Please sign in again.'); } throw e; }).finally(() => { renewing = null; });
  if (renewing) await renewing; return s.access;
}
const rest = async (path, o = {}) => call('/rest/v1/' + path, { ...o, token: await token() });
function view(r) {
  const attempts = [...r.attempts].sort((a, b) => a.q - b.q || a.attempt - b.attempt).map(a => {
    const d = delivery(a.measures, a.transcript), waiting = a.status === 'pending' || a.status === 'working', age = Date.now() - Date.parse(a.claimed_at ?? a.created);
    const status = !waiting ? a.status : broken.has(a.id) || (!sending.has(a.id) && age > 180000) ? 'failed' : 'pending';
    return { id: a.id, q: a.q, question: questions[a.q], attempt: a.attempt, created: a.created, transcript: a.transcript, status, disputed: a.disputed, feedback: a.feedback, delivery: r.delivery ? d : null, score: answerScore(a.feedback, d, r.delivery) };
  });
  return { id: r.id, created: r.created, planned: r.planned, delivery: r.delivery, attempts, score: runScore(attempts), deliveryScore: runDelivery(attempts) };
}
function judge(id) { broken.delete(id); sending.add(id); token().then(t => call('/functions/v1/feedback', { method: 'POST', data: { attempt: id }, token: t })).catch(() => broken.add(id)).finally(() => sending.delete(id)); }
const ALL = 'id,created,planned,delivery,attempts(id,q,attempt,created,transcript,measures,feedback,status,claimed_at,disputed)';
export async function cloudApi(method, path, body = {}) {
  let m; const email = String(body.name ?? '').trim();
  if (path === '/me') { if (s) try { await token(); } catch (e) { if (s) throw e; } return { user: s?.email ?? null, ai: true, fillers: false }; }
  if (path === '/signup') { if (String(body.password).length < 10) throw new Error('Password must be at least 10 characters.'); const b = await call('/auth/v1/signup', { method: 'POST', data: { email, password: body.password } }); if (!b.access_token) throw new Error('Account created, but email confirmation is on, so you cannot sign in yet.'); keep(session(b)); return {}; }
  if (path === '/login') { keep(session(await call('/auth/v1/token?grant_type=password', { method: 'POST', data: { email, password: body.password } }))); return {}; }
  if (path === '/logout') { try { await call('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }); } catch { /* sign out here regardless */ } keep(null); return {}; }
  if (path === '/account') { await call('/auth/v1/token?grant_type=password', { method: 'POST', data: { email: s.email, password: body.password } }).catch(e => { throw new Error(e.status === 400 ? 'Password is not right. Nothing was deleted.' : e.message); }); await rest('rpc/delete_me', { method: 'POST', data: {} }); keep(null); return {}; }
  if (path === '/runs' && method === 'GET') return { runs: (await rest(`runs?select=${ALL}&order=id.desc&limit=200`)).filter(r => r.attempts.length).map(r => { const v = view(r); return { id: v.id, created: v.created, planned: v.planned, answered: v.attempts.filter(a => a.attempt === 1).length, score: v.score, deliveryScore: v.deliveryScore }; }) };
  if (path === '/runs') return (await rest('runs?select=id', { method: 'POST', data: { planned: body.planned, delivery: body.delivery !== false }, prefer: 'return=representation' }))[0];
  if ((m = /^\/runs\/(\d+)$/.exec(path))) { if (method === 'DELETE') { await rest(`runs?id=eq.${m[1]}`, { method: 'DELETE' }); return {}; } const [r] = await rest(`runs?select=${ALL}&id=eq.${m[1]}`); if (!r) throw new Error('Not found'); return view(r); }
  if ((m = /^\/runs\/(\d+)\/attempts$/.exec(path))) { const [a] = await rest('attempts?select=id,attempt', { method: 'POST', data: { run_id: +m[1], q: body.q, transcript: body.transcript, measures: body.measures }, prefer: 'return=representation' }); judge(a.id); return a; }
  if ((m = /^\/attempts\/(\d+)\/feedback$/.exec(path))) { judge(+m[1]); return {}; }
  if ((m = /^\/attempts\/(\d+)\/disputed$/.exec(path))) { await rest(`attempts?id=eq.${m[1]}`, { method: 'PATCH', data: { disputed: !!body.disputed } }); return {}; }
  throw new Error('Not available.');
}
