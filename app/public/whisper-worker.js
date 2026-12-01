// Speech to text, on this device. Audio is never uploaded.
// import() rather than a static import: browsers check a worker's static imports against worker-src, which allows only this site.
let asr;
const load = () => asr ??= import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2').then(({ pipeline, env }) => { env.useWasmCache = false; return pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en_timestamped', { dtype: 'q8', device: 'wasm', progress_callback: p => p.status === 'progress_total' ? postMessage({ progress: p.progress }) : 0 }); }).catch(e => { asr = undefined; throw e; });
onmessage = async ({ data: { id, audio } }) => {
  try {
    const model = await load();
    if (!audio) return postMessage({ id, ok: true });
    const { pieces, isSilent } = await import('./audio.js'), text = [];
    for (const p of pieces(audio)) if (!isSilent(p)) text.push((await model(p.slice(), { return_timestamps: false })).text.trim()); // silence would be transcribed as made-up words
    postMessage({ id, ok: true, text: text.join(' ').trim() });
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
};
