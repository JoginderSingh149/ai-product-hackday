// Run: node feasibility/serve.mjs   Local test page; saves test recordings to feasibility/recordings (git-ignored).
import http from 'node:http'; import fs from 'node:fs';
const root = new URL('.', import.meta.url), port = +(process.env.PORT ?? 8765);
const origins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`], MAX = 40e6;
http.createServer((q, s) => {
  const end = (c, t, type = 'text/plain') => { s.writeHead(c, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store' }); s.end(t); };
  if (!origins.some(o => o.endsWith('//' + q.headers.host))) return end(403, 'wrong host');
  if (q.method === 'GET' && q.url === '/') return end(200, fs.readFileSync(new URL('web/index.html', root)), 'text/html');
  const m = q.method === 'POST' && /^\/save\/(\d{1,2})$/.exec(q.url), n = m && +m[1];
  if (!m || n < 1 || n > 10) return end(404, 'not found');
  if (!origins.includes(q.headers.origin)) return end(403, 'wrong origin');
  const parts = []; let size = 0, over = false;
  q.on('data', d => { size += d.length; if (size > MAX) { over = true; q.destroy(); } else parts.push(d); });
  q.on('end', () => {
    if (over) return;
    const b = Buffer.concat(parts), said = /^\d{1,2}$/.test(q.headers['x-said'] ?? '') ? +q.headers['x-said'] : null;
    if (b.subarray(0, 4).toString() !== 'RIFF' || said === null) return end(400, 'bad recording');
    const dir = new URL('recordings/', root); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(new URL(`${n}.wav`, dir), b); fs.writeFileSync(new URL(`${n}.json`, dir), JSON.stringify({ n, said }));
    end(200, 'saved');
  });
}).listen(port, '127.0.0.1', () => console.log('ready'));
