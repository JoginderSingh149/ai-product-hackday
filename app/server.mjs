import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util'; import { fileURLToPath } from 'node:url';
import { questions } from './public/questions.js';
import { delivery, answerScore, runScore, runDelivery } from './public/scoring.js';

const scrypt = promisify(scryptCb), here = path.dirname(fileURLToPath(import.meta.url)), PUBLIC = path.join(here, 'public');
const sha = s => createHash('sha256').update(s).digest('hex');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const CDN = 'https://cdn.jsdelivr.net';
const CSP = ["default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${CDN}`, "worker-src 'self'", `connect-src 'self' ${CDN} https://huggingface.co https://*.huggingface.co https://*.hf.co https://events.desertant.com`, "media-src 'self' blob:", "img-src 'self' data:", "style-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
// Browsers cannot resolve bare package names inside a worker, so resolve them here, as a bundler would. Uhm itself is unchanged.
const BARE = { '@desert-ant-labs/core': '/vendor/@desert-ant-labs/core/index.js', '@bjorn3/browser_wasi_shim': '/vendor/@bjorn3/browser_wasi_shim/dist/index.js', '#platform': '/vendor/@desert-ant-labs/uhm/platform-browser.js', '@litertjs/core': `${CDN}/npm/@litertjs/core@2.6.0/+esm` };
const rewrite = s => s.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\2/g, (m, a, q, x) => BARE[x] ? a + q + BARE[x] + q : m);
class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Fail(status, message); };

export function createApp({ dbPath, feedback = null, vendorDir = path.join(here, '..', 'node_modules'), hosts = ['localhost:8770', '127.0.0.1:8770'], dailyLimit = 60 }) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') fs.chmodSync(dbPath, 0o600);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, created TEXT NOT NULL, planned INTEGER NOT NULL, delivery INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES runs ON DELETE CASCADE, q INTEGER NOT NULL, attempt INTEGER NOT NULL, created TEXT NOT NULL, transcript TEXT NOT NULL, measures TEXT NOT NULL, feedback TEXT, status TEXT NOT NULL, disputed INTEGER NOT NULL DEFAULT 0, UNIQUE(run_id,q,attempt));
    CREATE TABLE IF NOT EXISTS ai_calls(user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, at INTEGER NOT NULL);`);
  db.prepare("UPDATE attempts SET status='failed' WHERE status='pending'").run(); // interrupted by a restart
  const one = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const uhmReady = fs.existsSync(path.join(vendorDir, '@desert-ant-labs/uhm/browser.js'));
  const fails = new Map();
  const now = () => new Date().toISOString();

  const hash = async (pw, salt) => (await scrypt(pw, salt, 64)).toString('hex');
  function newSession(userId) { const t = randomBytes(32).toString('base64url'); run('DELETE FROM sessions WHERE expires<?', Date.now()); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), userId, Date.now() + 7 * 864e5); return t; }
  const cookie = (t, age) => `im_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`;
  const tokenOf = q => /(?:^|;\s*)im_session=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1];
  const userOf = q => { const t = tokenOf(q); return t ? one('SELECT u.id,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', sha(t), Date.now()) : undefined; };
  function throttle(key) { const f = fails.get(key); if (f && f.until < Date.now()) fails.delete(key); need((fails.get(key)?.n ?? 0) < 10, 'Too many attempts. Wait 15 minutes and try again.', 429); }
  function failed(key) { const f = fails.get(key) ?? { n: 0, until: Date.now() + 9e5 }; f.n++; fails.set(key, f); if (fails.size > 5000) fails.clear(); }

  const view = (a, on) => { const measures = JSON.parse(a.measures), fb = a.feedback ? JSON.parse(a.feedback) : null, d = delivery(measures, a.transcript); return { id: a.id, q: a.q, question: questions[a.q], attempt: a.attempt, created: a.created, transcript: a.transcript, status: a.status, disputed: !!a.disputed, feedback: fb, delivery: on ? d : null, score: answerScore(fb, d, on) }; };
  const runView = r => { const attempts = all('SELECT * FROM attempts WHERE run_id=? ORDER BY q,attempt', r.id).map(a => view(a, !!r.delivery)); return { id: r.id, created: r.created, planned: r.planned, delivery: !!r.delivery, attempts, score: runScore(attempts), deliveryScore: runDelivery(attempts) }; };
  const ownRun = (u, id) => { const r = one('SELECT * FROM runs WHERE id=? AND user_id=?', +id, u.id); need(r, 'Not found', 404); return r; };
  const ownAttempt = (u, id) => { const a = one('SELECT a.* FROM attempts a JOIN runs r ON r.id=a.run_id WHERE a.id=? AND r.user_id=?', +id, u.id); need(a, 'Not found', 404); return a; };
  const num = (v, max) => { need(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max, 'Invalid measurement'); return Math.round(v * 100) / 100; };
  const spans = (l, max) => { need(Array.isArray(l) && l.length <= max, 'Invalid measurement'); return l.map(x => { const s = { start: num(x?.start, 900), end: num(x?.end, 900) }; need(s.end >= s.start, 'Invalid measurement'); return s; }); };
  const measuresOf = m => ({ speechSeconds: num(m?.speechSeconds, 900), pauses: spans(m?.pauses, 300), fillers: m?.fillers == null ? null : spans(m.fillers, 600) });

  function judge(u, id, question, transcript) {
    if (!feedback) { run("UPDATE attempts SET status='unavailable' WHERE id=?", id); return; }
    const used = one('SELECT COUNT(*) n FROM ai_calls WHERE user_id=? AND at>?', u.id, Date.now() - 864e5).n;
    if (used >= dailyLimit) { run("UPDATE attempts SET status='limit' WHERE id=?", id); return; }
    run('INSERT INTO ai_calls VALUES(?,?)', u.id, Date.now());
    run("UPDATE attempts SET status='pending' WHERE id=?", id);
    feedback(question, transcript).then(f => run("UPDATE attempts SET status='done', feedback=? WHERE id=?", JSON.stringify(f), id), e => { console.error('feedback failed:', e.message); run("UPDATE attempts SET status='failed' WHERE id=?", id); });
  }

  const routes = [
    ['GET', /^\/api\/me$/, (u) => ({ user: u?.name ?? null, ai: !!feedback, fillers: uhmReady }), true],
    ['POST', /^\/api\/signup$/, async (_, __, b, ctx) => {
      const name = String(b.name ?? '').trim(), pw = String(b.password ?? '');
      need(/^[\p{L}\p{N}_.-]{3,30}$/u.test(name), 'Username must be 3 to 30 letters, numbers, dots, dashes or underscores.');
      need(pw.length >= 10 && pw.length <= 200, 'Password must be at least 10 characters.');
      throttle('signup:' + ctx.ip); failed('signup:' + ctx.ip);
      const salt = randomBytes(16).toString('hex'), h = await hash(pw, salt);
      need(!one('SELECT 1 x FROM users WHERE name=?', name), 'That username is taken.', 409);
      const id = Number(run('INSERT INTO users(name,salt,hash,created) VALUES(?,?,?,?)', name, salt, h, now()).lastInsertRowid);
      ctx.cookie = cookie(newSession(id), 604800); return { user: name };
    }, true],
    ['POST', /^\/api\/login$/, async (_, __, b, ctx) => {
      const name = String(b.name ?? '').trim().slice(0, 30), pw = String(b.password ?? '').slice(0, 200), k = `${ctx.ip}:${name.toLowerCase()}`;
      throttle(k);
      const u = one('SELECT * FROM users WHERE name=?', name), h = await hash(pw, u?.salt ?? 'x'.repeat(32));
      const ok = u && timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'));
      if (!ok) { failed(k); throw new Fail(401, 'Username or password is not right.'); }
      fails.delete(k); ctx.cookie = cookie(newSession(u.id), 604800); return { user: u.name };
    }, true],
    ['POST', /^\/api\/logout$/, (u, _, __, ctx) => { run('DELETE FROM sessions WHERE token=?', sha(ctx.token ?? '')); ctx.cookie = cookie('', 0); return {}; }],
    ['DELETE', /^\/api\/account$/, async (u, _, b, ctx) => {
      const row = one('SELECT * FROM users WHERE id=?', u.id), k = `delete:${u.id}`; throttle(k);
      const ok = timingSafeEqual(Buffer.from(await hash(String(b.password ?? '').slice(0, 200), row.salt), 'hex'), Buffer.from(row.hash, 'hex'));
      if (!ok) { failed(k); throw new Fail(403, 'Password is not right. Nothing was deleted.'); }
      run('DELETE FROM users WHERE id=?', u.id); ctx.cookie = cookie('', 0); return {};
    }],
    ['GET', /^\/api\/runs$/, u => ({ runs: all('SELECT * FROM runs WHERE user_id=? ORDER BY id DESC LIMIT 200', u.id).map(r => { const v = runView(r); return { id: v.id, created: v.created, planned: v.planned, answered: v.attempts.filter(a => a.attempt === 1).length, score: v.score, deliveryScore: v.deliveryScore }; }).filter(r => r.answered) })],
    ['POST', /^\/api\/runs$/, (u, _, b) => {
      need(Number.isInteger(b.planned) && b.planned >= 1 && b.planned <= 10, 'Choose 1 to 10 questions.');
      return { id: Number(run('INSERT INTO runs(user_id,created,planned,delivery) VALUES(?,?,?,?)', u.id, now(), b.planned, b.delivery === false ? 0 : 1).lastInsertRowid) };
    }],
    ['GET', /^\/api\/runs\/(\d+)$/, (u, [id]) => runView(ownRun(u, id))],
    ['DELETE', /^\/api\/runs\/(\d+)$/, (u, [id]) => { run('DELETE FROM runs WHERE id=?', ownRun(u, id).id); return {}; }],
    ['POST', /^\/api\/runs\/(\d+)\/attempts$/, (u, [id], b) => {
      const r = ownRun(u, id); need(Number.isInteger(b.q) && b.q >= 0 && b.q < r.planned, 'Unknown question.');
      const transcript = String(b.transcript ?? '').trim(); need(transcript.length > 0 && transcript.length <= 8000, 'No speech was recognised.');
      const n = one('SELECT COUNT(*) n FROM attempts WHERE run_id=? AND q=?', r.id, b.q).n; need(n < 10, 'You have reached the limit of 10 attempts for this question.');
      const aid = Number(run("INSERT INTO attempts(run_id,q,attempt,created,transcript,measures,status) VALUES(?,?,?,?,?,?,'pending')", r.id, b.q, n + 1, now(), transcript, JSON.stringify(measuresOf(b.measures))).lastInsertRowid);
      judge(u, aid, questions[b.q], transcript); return { id: aid, attempt: n + 1 };
    }],
    ['POST', /^\/api\/attempts\/(\d+)\/feedback$/, (u, [id]) => { const a = ownAttempt(u, id); need(['failed', 'unavailable', 'limit'].includes(a.status), 'Feedback is already done or on its way.', 409); judge(u, a.id, questions[a.q], a.transcript); return {}; }],
    ['POST', /^\/api\/attempts\/(\d+)\/disputed$/, (u, [id], b) => { run('UPDATE attempts SET disputed=? WHERE id=?', b.disputed ? 1 : 0, ownAttempt(u, id).id); return {}; }],
  ];

  function file(s, base, rel, js) {
    const f = path.resolve(base, rel);
    need(f.startsWith(path.resolve(base) + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile(), 'Not found', 404);
    const ext = path.extname(f), body = js && ext === '.js' ? rewrite(fs.readFileSync(f, 'utf8')) : fs.readFileSync(f);
    s.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); s.end(body);
  }
  const readBody = q => new Promise((ok, no) => { const p = []; let n = 0; q.on('data', d => { n += d.length; if (n > 65536) { no(new Fail(413, 'Too large')); q.resume(); q.removeAllListeners('data'); } else p.push(d); }); q.on('end', () => ok(Buffer.concat(p).toString())); q.on('error', no); });

  const server = http.createServer(async (q, s) => {
    for (const [k, v] of Object.entries({ 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(self), microphone=(self), geolocation=()' })) s.setHeader(k, v);
    const json = (c, o, ck) => { s.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(ck && { 'set-cookie': ck }) }); s.end(JSON.stringify(o)); };
    try {
      need(hosts.includes(q.headers.host), 'Wrong host', 403);
      const url = new URL(q.url, 'http://x'), p = decodeURIComponent(url.pathname);
      if (p.startsWith('/api/')) {
        if (q.method !== 'GET') { need(hosts.some(h => q.headers.origin === `http://${h}` || q.headers.origin === `https://${h}`), 'Wrong origin', 403); need((q.headers['content-type'] ?? '').startsWith('application/json'), 'Expected JSON', 415); }
        const route = routes.find(r => r[0] === q.method && r[1].test(p)); need(route, 'Not found', 404);
        const user = userOf(q); need(user || route[3], 'Please sign in.', 401);
        let b = {}; if (q.method !== 'GET') { const t = await readBody(q); try { b = t ? JSON.parse(t) : {}; } catch { throw new Fail(400, 'Invalid JSON'); } need(b && typeof b === 'object' && !Array.isArray(b), 'Invalid JSON'); }
        const ctx = { ip: q.socket.remoteAddress, token: tokenOf(q) };
        const out = await route[2](user, route[1].exec(p).slice(1), b, ctx);
        return json(200, out, ctx.cookie);
      }
      need(q.method === 'GET' || q.method === 'HEAD', 'Not found', 404);
      if (p.startsWith('/vendor/')) { const rel = p.slice(8); need(/^(@desert-ant-labs\/(uhm|core)|@bjorn3\/browser_wasi_shim)\//.test(rel) && !rel.includes('..'), 'Not found', 404); return file(s, vendorDir, rel, true); }
      file(s, PUBLIC, p === '/' ? 'index.html' : p.slice(1), false);
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      if (!s.headersSent) json(e.status ?? 500, { error: e.status ? e.message : 'Something went wrong.' }); else s.end();
    }
  });
  server.on('close', () => db.close());
  return server;
}
