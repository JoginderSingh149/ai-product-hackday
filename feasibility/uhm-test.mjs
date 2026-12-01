// node run.mjs <recordings folder>  : runs all three Uhm presets on saved recordings
import fs from 'node:fs';
import { Uhm } from '@desert-ant-labs/uhm/native';
const dir = process.argv[2], selftest = !dir;
const uhm = await Uhm.load();
const read = f => { const b = fs.readFileSync(f), n = (b.length - 44) >> 1, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b.readInt16LE(44 + i * 2) / 32768; return a; };
const tone = (s, f) => Float32Array.from({ length: s * 16000 }, (_, i) => .3 * Math.sin(2 * Math.PI * f * i / 16000));
const set = selftest
  ? [{ n: 'silence', said: 0, a: new Float32Array(80000) }, { n: 'tone', said: 0, a: tone(5, 220) }]
  : fs.readdirSync(dir).filter(f => f.endsWith('.wav')).map(f => ({ ...JSON.parse(fs.readFileSync(`${dir}/${f.replace('.wav', '.json')}`)), a: read(`${dir}/${f}`) })).sort((x, y) => x.n - y.n);
const out = {};
for (const bias of ['precision', 'balanced', 'recall']) {
  const t = performance.now(), rows = [];
  for (const { n, said, a } of set) { const r = await uhm.detect(a, 16000, { bias }); rows.push({ n, said, heard: r.fillers.length, spans: r.fillers.map(f => `${f.start.toFixed(2)}-${f.end.toFixed(2)}@${f.confidence.toFixed(2)}`) }); }
  const sum = f => rows.reduce((x, r) => x + f(r), 0), said = sum(r => r.said);
  out[bias] = { recordings: rows.length, said, heard: sum(r => r.heard), caughtAtMost: sum(r => Math.min(r.said, r.heard)), extraAtLeast: sum(r => Math.max(0, r.heard - r.said)), within2: rows.filter(r => Math.abs(r.said - r.heard) <= 2).length, exact: rows.filter(r => r.said === r.heard).length, falseOnClean: rows.filter(r => !r.said).reduce((x, r) => x + r.heard, 0), seconds: ((performance.now() - t) / 1000).toFixed(1), rows };
}
console.log(JSON.stringify(out, null, 1));
await uhm.flushLicenses?.(); uhm.dispose();
