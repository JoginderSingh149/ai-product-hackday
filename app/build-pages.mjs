// Run: npm run build:pages   Builds the browser-only demo into dist/ for GitHub Pages.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { CLOUD } from './public/cloud-config.js';
const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, 'public'), out = path.join(here, '..', 'dist');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
// Uhm is left out: live use needs a licence key, and its code may not be redistributed.
for (const f of fs.readdirSync(src)) if (f !== 'uhm-worker.js') fs.copyFileSync(path.join(src, f), path.join(out, f));
const csp = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; worker-src 'self'; connect-src 'self' ${CLOUD.url} https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co; media-src 'self' blob:; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`;
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error(`index.html changed: ${a}`); html = html.replace(a, b); };
swap('<html lang="en">', '<html lang="en" data-mode="pages">');
swap('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">`);
swap('<title>InterviewMirror</title>', '<title>InterviewMirror</title>');
swap(' <span>Filler detection powered by <a href="https://desertant.com/">Desert Ant Labs</a></span>', ' <span>Hackday project. Practice only; use made-up answers.</span>');
fs.writeFileSync(path.join(out, 'index.html'), html); fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(fs.readdirSync(out).join(' '));
