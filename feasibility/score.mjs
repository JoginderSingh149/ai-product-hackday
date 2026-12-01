// Run: node --env-file=.env feasibility/score.mjs   (sends only the fictional answers to Groq)
import fs from 'node:fs';
import { body, check, model, quoteIsReal } from '../app/feedback.mjs'; // tests the prompt the app really uses
const dir = new URL('.', import.meta.url), key = process.env.GROQ_API_KEY;
const url = process.env.GROQ_URL ?? 'https://api.groq.com/openai/v1/chat/completions';
const gap = +(process.env.GAP_MS ?? 14000);
if (!key) { console.error('GROQ_API_KEY is missing from .env'); process.exit(1); }
const file = process.argv[2] ?? 'answers-unseen.json', answers = JSON.parse(fs.readFileSync(new URL(file, dir)));
const names = ['structure', 'clarity', 'relevance'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ask(x) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body(x.q, x.a)) });
    if (r.status === 429) { await sleep(1000 * (+r.headers.get('retry-after') || 20)); continue; }
    const b = await r.json();
    if (!r.ok) throw new Error(`${r.status} ${b.error?.message}`);
    return { f: JSON.parse(b.choices[0].message.content), tokens: b.usage.total_tokens };
  }
  throw new Error('still rate limited');
}
const runs = [], REPS = +(process.env.REPS ?? 2), say = m => console.log(new Date().toISOString().slice(11, 19), m);
for (let rep = 1; rep <= REPS; rep++) for (const [i, x] of answers.entries()) {
  try {
    const { f: raw, tokens } = await ask(x), f = check(structuredClone(raw), x.q, x.a);
    const quotes = names.flatMap(n => [raw[n].strength.quote, raw[n].fix.quote]), evidence = Object.entries(raw.evidence).filter(([, v]) => v.trim());
    runs.push({ id: x.id, kind: x.kind, rep, want: x.want, raw: names.map(n => raw[n].score), scores: names.map(n => f[n].score), onTopic: raw.on_topic, lost: evidence.filter(([, v]) => !quoteIsReal(v, x.a)), quotesOk: quotes.filter(q => quoteIsReal(q, x.a)).length, quotes: quotes.length, tokens, f });
    const r = runs.at(-1); say(`${rep}.${i + 1}/${answers.length} ${x.id} ${x.kind} AI ${r.raw.join('/')} final ${r.scores.join('/')} topic ${r.onTopic} lost ${JSON.stringify(r.lost)}`);
  } catch (e) { runs.push({ id: x.id, kind: x.kind, rep, error: e.message }); say(`${rep} ${x.id} ERROR ${e.message}`); }
  await sleep(gap);
}
const good = runs.filter(r => r.scores), mean = r => r.scores.reduce((a, b) => a + b) / 3;
const stable = answers.filter(x => { const g = good.filter(r => r.id === x.id); return g.length === REPS && names.every((_, c) => { const v = g.map(r => r.scores[c]); return Math.max(...v) - Math.min(...v) <= 1; }); }).length;
const ranged = good.filter(r => r.want), miss = ranged.filter(r => mean(r) < r.want[0] - .01 || mean(r) > r.want[1] + .01).map(r => `${r.id} ${mean(r).toFixed(1)} wanted ${r.want.join('-')}`);
const summary = { answered: `${good.length}/${runs.length}`, stable: `${stable}/${answers.length}`, inExpectedRange: ranged.length ? `${ranged.length - miss.length}/${ranged.length}` : 'n/a', miss, evidenceLost: good.reduce((a, r) => a + r.lost.length, 0), quotesReal: `${good.reduce((a, r) => a + r.quotesOk, 0)}/${good.reduce((a, r) => a + r.quotes, 0)}`, meanTokens: Math.round(good.reduce((a, r) => a + r.tokens, 0) / good.length), maxTokens: Math.max(...good.map(r => r.tokens)) };
fs.mkdirSync(new URL('results/', dir), { recursive: true });
fs.writeFileSync(new URL(`results/score-${file.replace('.json', '')}.json`, dir), JSON.stringify({ model, summary, runs }, null, 1));
console.log(JSON.stringify(summary, null, 1));
