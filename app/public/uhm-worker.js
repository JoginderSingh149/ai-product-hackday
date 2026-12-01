// Filler detection, on this device, using Uhm by Desert Ant Labs through its own SDK.
// A classic worker on purpose: LiteRT needs importScripts, and import() still works here.
const LITERT = 'https://cdn.jsdelivr.net/npm/@litertjs/core@2.6.0/wasm/';
let uhm;
const load = () => uhm ??= (async () => { const { Uhm } = await import('/vendor/@desert-ant-labs/uhm/browser.js'); self.Module = { locateFile: f => LITERT + f }; return Uhm.load({ litertWasmDir: LITERT }); })().catch(e => { uhm = undefined; throw e; });
let queue = Promise.resolve();
onmessage = ({ data: { id, audio } }) => { queue = queue.then(async () => {
  try {
    const model = await load();
    if (!audio) return postMessage({ id, ok: true });
    const r = await model.detect(audio, 16000, { bias: 'balanced' });
    postMessage({ id, ok: true, fillers: r.fillers.map(f => ({ start: f.start, end: f.end })) });
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
}); };
