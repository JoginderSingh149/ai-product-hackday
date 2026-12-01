// The feedback function's request handling. build-function.mjs joins it to the scoring rules the local app uses.
const ORIGINS = ['https://jogindersingh149.github.io', 'http://localhost:8792'], USER_LIMIT = 20, ALL_LIMIT = 100;
const env = k => Deno.env.get(k);
const secret = () => { try { const k = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}'); if (k.default) return k.default; } catch { /* older projects */ } return env('SUPABASE_SERVICE_ROLE_KEY'); };
const db = (path, method, data) => { const k = secret(); return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { method, headers: { apikey: k, ...(k.startsWith('eyJ') && { authorization: `Bearer ${k}` }), 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify(data) }); };
const pause = ms => new Promise(r => setTimeout(r, ms));
async function askGroq(question, answer) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(env('GROQ_URL') ?? 'https://api.groq.com/openai/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(40000), headers: { authorization: `Bearer ${env('GROQ_API_KEY')}`, 'content-type': 'application/json' }, body: JSON.stringify(body(question, answer)) });
    if (r.status === 429) { await pause(Math.min(20, +r.headers.get('retry-after') || 10) * 1000); continue; }
    if (r.status === 400 && i < 2) { await pause(500); continue; }
    if (!r.ok) throw new Error(`Groq ${r.status}`);
    return check(JSON.parse((await r.json()).choices[0].message.content), question, answer);
  }
  throw new Error('Groq busy');
}
Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? '', cors = { 'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0], 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'Origin' };
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'content-type': 'application/json' } });
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return reply(405, { error: 'POST only' });
    const auth = req.headers.get('authorization') ?? '';
    const who = /^Bearer eyJ/.test(auth) ? await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { authorization: auth, apikey: secret() } }) : null;
    if (!who?.ok) return reply(401, { error: 'Please sign in.' });
    const user = await who.json(), input = await req.json().catch(() => ({}));
    if (!Number.isSafeInteger(input.attempt)) return reply(400, { error: 'Bad request' });
    if (!env('GROQ_API_KEY')) return reply(503, { error: 'AI feedback is not set up.' });
    const c = await db('rpc/claim_feedback', 'POST', { p_attempt: input.attempt, p_user: user.id, p_user_limit: USER_LIMIT, p_all_limit: ALL_LIMIT });
    if (!c.ok) throw new Error(`claim ${c.status}`);
    const claim = await c.json();
    if (claim.verdict === 'missing') return reply(404, { error: 'Not found' });
    if (claim.verdict !== 'go') return reply(200, { status: claim.verdict });
    let done; try { done = { status: 'done', feedback: await askGroq(questions[claim.q], claim.transcript) }; } catch (e) { console.error('feedback failed:', e.message); done = { status: 'failed' }; }
    const s = await db(`attempts?id=eq.${input.attempt}`, 'PATCH', done); if (!s.ok) throw new Error(`save ${s.status}`);
    return reply(200, { status: done.status });
  } catch (e) { console.error(e.message); return reply(500, { error: 'Something went wrong.' }); }
});
