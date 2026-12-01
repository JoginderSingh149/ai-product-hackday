import { questions, comingSoon } from './questions.js';
import { CONTENT, DELIVERY, LABEL, RUBRIC } from './scoring.js';
import { topFix } from './priority.js';
import { deliveryMean } from './scoring.js';
import { RATE, isSilent, speech } from './audio.js';

const $main = document.getElementById('main'), $nav = document.getElementById('nav'), $live = document.getElementById('live');
let me = { user: null }, current = null, stream = null; // current: the interview in this tab, with its videos
const videos = new Map(); // attempt id -> local video URL; never uploaded, gone when the tab closes

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === false || v == null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat(Infinity).filter(x => x != null && x !== false)); return e;
}
const say = t => { $live.textContent = ''; setTimeout(() => { $live.textContent = t; }, 50); };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const one = n => n === null ? 'Not scored' : `${(Math.round(n * 10) / 10).toFixed(1)} out of 5`;
function svg(body, attrs = {}) { const t = document.createElement('template'); t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`; const e = t.content.firstChild; for (const [k, v] of Object.entries({ class: 'i', ...attrs })) e.setAttribute(k, v); return e; } // fixed markup only, never user text
const ICON = { info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.01"/>', chev: '<path d="m6 9 6 6 6-6"/>', go: '<path d="M5 12h14m-6-6 6 6-6 6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-6 8-6s7 1 8 6"/>', gear: '<path d="M4 7h10m4 0h2M4 17h2m4 0h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', redo: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>', vol: '<path d="M4 9v6h4l5 4V5L8 9zm12 0c1.5 2 1.5 4 0 6m3-9c3 4 3 8 0 12"/>' };
const icon = n => svg(ICON[n]), chev = () => svg(ICON.chev, { class: 'i chev' });
const more = (name, ...kids) => h('details', { class: 'more' }, h('summary', {}, name, chev()), kids);
// What each score means and how it is worked out. Keep in step with scoring.js and feedback.mjs.
const ABOUT = {
  structure: 'Opening, your actions, then a result. Scored 1–5 by AI from your transcript; missing evidence limits it.',
  clarity: 'Specific and concise. Scored 1–5 by AI from your transcript; missing detail limits it.',
  relevance: 'Answers the question asked. Scored 1–5 by AI; 1 or 2 limits the whole answer.',
  length: 'Time from your first word to your last. 1:00 to 2:15 scores 5; under 0:15 scores 1.',
  pace: 'Words per minute. 120 to 160 scores 5; under 75 or over 210 scores 1.',
  pauses: 'Silences of 2 seconds or more. None scores 5; over 3 a minute scores 1.',
  fillers: 'Ums and uhs per minute. Up to 1 scores 5; over 8 scores 1.',
};
// One shared tooltip, kept on screen. Opens on hover, focus or tap; Escape closes it.
const $tip = h('div', { id: 'tip', role: 'tooltip', hidden: true }); document.body.append($tip);
let tipFor = null, tipTimer;
function hideTip() { clearTimeout(tipTimer); tipFor?.removeAttribute('aria-describedby'); tipFor = null; $tip.hidden = true; }
function showTip(b, text) {
  if (tipFor && tipFor !== b) hideTip(); clearTimeout(tipTimer); tipFor = b; $tip.textContent = text; $tip.hidden = false; b.setAttribute('aria-describedby', 'tip');
  const r = b.getBoundingClientRect(), t = $tip.getBoundingClientRect(), W = document.documentElement.clientWidth;
  $tip.style.left = `${Math.max(12, Math.min(r.left + r.width / 2 - t.width / 2, W - t.width - 12))}px`; $tip.style.top = `${r.top - t.height - 6 < 8 ? r.bottom + 6 : r.top - t.height - 6}px`;
}
const hideSoon = () => { clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 150); };
$tip.addEventListener('pointerenter', () => clearTimeout(tipTimer)); $tip.addEventListener('pointerleave', hideSoon);
addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); }); addEventListener('scroll', hideTip, true); addEventListener('resize', hideTip); addEventListener('hashchange', hideTip);
document.addEventListener('click', e => { if (!e.target.closest?.('.info')) hideTip(); });
function info(name, text) { const b = h('button', { type: 'button', class: 'info', 'aria-label': `About ${name.toLowerCase()}` }, icon('info')), open = () => showTip(b, text); b.addEventListener('pointerenter', open); b.addEventListener('pointerleave', hideSoon); b.addEventListener('focus', open); b.addEventListener('blur', hideTip); b.addEventListener('click', open); return b; }
const hidden = new Set(['New mock interview']); // pages whose heading is spoken, not seen
function show(title, ...kids) { const t = h('h1', { tabIndex: -1, class: hidden.has(title) || /^Question \d/.test(title) ? 'sr' : '' }, title); $main.replaceChildren(t, ...kids.flat().filter(Boolean)); hideTip(); document.title = `${title} - InterviewMirror`; t.focus(); scrollTo(0, 0); }
const PAGES = document.documentElement.dataset.mode === 'pages'; // the GitHub Pages build: Supabase instead of the local server
let DEMO = PAGES && sessionStorage.getItem('im_demo') === '1'; // no account: nothing leaves the browser, and no AI
// Colour always comes with a word: 4 and up is good, 3 is improve, below 3 is review.
const band = n => { const v = Math.round(n * 10) / 10; return v >= 4 ? ['good', 'Good'] : v >= 3 ? ['mid', 'Improve'] : ['bad', 'Review']; };
const pill = (n, text, big) => { const [c, word] = n == null ? ['none', ''] : band(n); return h('span', { class: `score${big ? ' big' : ''}` }, word ? [h('b', {}, text), ' ', h('span', { class: `pill ${c}` }, word)] : h('span', { class: 'pill none' }, text)); };
const overallPill = (score, del) => { const n = score ?? del; return n == null ? h('span', { class: 'pill none' }, 'Not scored') : h('span', { class: `pill ${band(n)[0]}` }, `${score == null ? 'Delivery ' : ''}${(Math.round(n * 10) / 10).toFixed(1)} ${band(n)[1]}`); };
async function api(method, path, data) {
  if (DEMO) return (await import('./local-api.js')).localApi(method, path, data);
  if (PAGES) return (await import('./cloud-api.js')).cloudApi(method, path, data);
  let r; try { r = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(data ?? {}) }); } catch { throw new Error('Cannot reach InterviewMirror. Check it is still running.'); }
  const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error ?? 'Something went wrong.'); return b;
}
const errorLine = () => h('p', { class: 'error', role: 'alert' });
// Runs an action from a button: no double clicks, errors shown in words.
const act = (err, fn) => async ev => { const b = ev?.currentTarget; ev?.preventDefault?.(); if (b?.tagName === 'BUTTON') b.disabled = true; err.textContent = ''; try { await fn(ev); } catch (e) { err.textContent = e.message; } finally { if (b?.tagName === 'BUTTON') b.disabled = false; } };

// ---------- background speech processing ----------
function worker(file, type, onprogress) {
  let w, n = 0; const waiting = new Map();
  const start = () => { w = new Worker(file, { type }); w.onmessage = ({ data }) => { if (data.progress != null) return onprogress?.(data.progress); const p = waiting.get(data.id); if (!p) return; waiting.delete(data.id); data.error ? p.no(new Error(data.error)) : p.ok(data); }; w.onerror = e => { e.preventDefault?.(); const err = new Error(e.message || 'Speech processing could not start.'); for (const p of waiting.values()) p.no(err); waiting.clear(); w.terminate(); w = null; }; };
  return audio => new Promise((ok, no) => { if (!w) start(); const id = ++n; waiting.set(id, { ok, no }); w.postMessage({ id, audio }); });
}
let loadNote = () => {};
const whisper = worker('whisper-worker.js', 'module', p => loadNote(p)), uhm = worker('uhm-worker.js', 'classic');
async function pcm(blob) {
  const c = new AudioContext(); let a; try { a = await c.decodeAudioData(await blob.arrayBuffer()); } finally { c.close(); }
  const o = new OfflineAudioContext(1, Math.ceil(a.duration * RATE), RATE), s = o.createBufferSource(); s.buffer = a; s.connect(o.destination); s.start(); return (await o.startRendering()).getChannelData(0);
}
// One answer: transcript first, then fillers, then save. Failure is kept so the user can try again.
function process(item) {
  item.status = 'working'; item.error = null;
  item.done = (async () => {
    try {
      const { text } = await whisper(item.audio);
      if (!/[a-z]{2}/i.test(text)) throw new Error('No words were recognised in this answer.');
      let fillers = null;
      if (me.fillers && item.run.delivery) try { fillers = (await uhm(item.audio)).fillers; } catch (e) { console.warn('fillers', e); item.run.fillerProblem = true; }
      const measures = { ...speech(item.audio), fillers };
      const { id } = await api('POST', `/runs/${item.run.id}/attempts`, { q: item.q, transcript: text, measures });
      videos.set(id, URL.createObjectURL(item.video)); item.audio = null; item.status = 'saved';
    } catch (e) { item.status = 'failed'; item.error = e.message; }
    item.run.onchange?.();
  })();
}

// ---------- pages ----------
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; speechSynthesis?.cancel(); }
function dropVideos() { for (const u of videos.values()) URL.revokeObjectURL(u); videos.clear(); }
function nav() {
  $nav.replaceChildren(...(me.user ? [DEMO && h('button', { class: 'link', onclick: async () => { if (busy() && !confirm('Your interview is still being processed and will be lost. Leave?')) return; sessionStorage.removeItem('im_demo'); DEMO = false; current = null; stopCamera(); dropVideos(); try { me = await api('GET', '/me'); } catch { me = { user: null, ai: true }; } goTo('home'); route(); } }, 'Sign in'), h('a', { class: 'round', href: '#account', 'aria-label': DEMO ? 'Your data' : 'Account', title: DEMO ? 'Your data' : 'Account' }, icon('user'))].filter(Boolean) : []));
}
async function signOut() { if (busy() && !confirm('Your interview is still being processed and will be lost. Sign out?')) return; await api('POST', '/logout'); me.user = null; current = null; stopCamera(); dropVideos(); goTo('home'); route(); }
const busy = () => !!current && (current.recording || current.items.some(i => i.status !== 'saved'));
addEventListener('beforeunload', e => { if (busy()) e.preventDefault(); });

function signIn() {
  const err = errorLine(), name = h('input', { autocomplete: 'username', required: true, name: 'username', type: PAGES ? 'email' : 'text' }), pw = h('input', { type: 'password', required: true, name: 'password', autocomplete: 'current-password' });
  const go = path => act(err, async () => { await api('POST', path, { name: name.value, password: pw.value }); me = await api('GET', '/me'); route(); });
  show('Practise. Fix one thing. Go again.',
    h('form', { class: 'login', onsubmit: go('/login') }, h('label', {}, PAGES ? 'Email' : 'Username', name), h('label', {}, 'Password', pw, h('span', { class: 'muted' }, '10+ characters')), err,
      h('button', { class: 'primary', type: 'submit' }, 'Sign in', icon('go')), h('button', { type: 'button', onclick: go('/signup') }, 'Create account'),
      PAGES && h('button', { class: 'link', type: 'button', onclick: act(err, async () => { sessionStorage.setItem('im_demo', '1'); DEMO = true; me = await api('GET', '/me'); route(); }) }, 'Try without an account'),
      more('Good to know', h('p', {}, PAGES ? ['Your email is used only to sign in. It is not checked, and a forgotten password cannot be reset yet. Use a password you use nowhere else. Interview transcripts are saved online to your account: see ', h('a', { href: '#privacy' }, 'Privacy'), '.'] : 'No email is needed. That also means a forgotten password cannot be reset, so keep it safe.'), PAGES && h('p', {}, 'Without an account, nothing is saved online, but there is no AI feedback on what you say.'))));
}

async function home() {
  let runs = [], problem = ''; try { runs = (await api('GET', '/runs')).runs; } catch (e) { problem = e.message; }
  const opt = JSON.parse(localStorage.getItem('im_options') || '{}');
  const pick = (label, list, v) => h('select', { 'aria-label': label }, list.map(([val, t]) => h('option', { value: val, selected: val === v }, t)));
  const count = pick('Number of questions', Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), opt.planned ?? 5);
  const prep = pick('Time to prepare', [[30, '30 sec'], [60, '1 min'], [120, '2 min'], [0, 'no limit']], opt.prep ?? 30), limit = pick('Time to answer', [[120, '2 min'], [180, '3 min'], [0, 'up to 5 min']], opt.limit ?? 120);
  const del = h('input', { type: 'checkbox', class: 'switch', checked: opt.delivery ?? true }), read = h('input', { type: 'checkbox', class: 'switch', checked: opt.read ?? false });
  const est = h('span', { class: 'muted' }), noun = h('span', {}), grows = CSS.supports('field-sizing', 'content');
  const upd = () => { const p = +prep.value, l = +limit.value; noun.textContent = count.value === '1' ? 'question' : 'questions'; est.textContent = p && l ? `${Math.ceil(count.value * (p + l) / 60)} min max` : 'Untimed'; if (!grows) for (const x of [count, prep, limit]) x.style.width = `${x.selectedOptions[0].text.length + 1}ch`; }; [count, prep, limit].forEach(x => x.addEventListener('change', upd)); upd();
  show('New mock interview', h('p', { class: 'say' }, 'Ask me ', count, ' ', noun, ', with ', prep, ' to think and ', limit, ' to answer.'),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { const o = { planned: +count.value, prep: +prep.value, limit: +limit.value, delivery: del.checked, read: read.checked }; localStorage.setItem('im_options', JSON.stringify(o)); check(o); } }, 'Start', icon('go')), est, DEMO && h('span', { class: 'muted' }, 'No account: delivery scores only')),
    more([icon('gear'), 'Options'], h('div', { class: 'opts' }, h('label', { class: 'opt' }, 'Question set', h('select', {}, h('option', { selected: true }, 'Default'), h('optgroup', { label: 'Coming soon' }, comingSoon.map(r => h('option', { disabled: true }, r))))),
      h('label', { class: 'opt' }, 'Read questions aloud', read), h('label', { class: 'opt' }, h('span', {}, 'Score my delivery', h('span', { class: 'muted hint' }, `Length, pace, pauses${PAGES ? '' : ', fillers'}. Turn off if unfair to how you speak.`)), del))),
    h('section', { class: 'past' }, h('h2', {}, 'Past interviews'), problem && h('p', { class: 'error' }, problem), runs.length ? h('ul', {}, runs.map(r => h('li', {}, h('a', { href: `#run/${r.id}` }, h('span', { class: 'when' }, new Date(r.created).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })), h('span', { class: 'muted', 'aria-label': `${r.answered} of ${r.planned} answered` }, `${r.answered}/${r.planned}`), overallPill(r.score, r.deliveryScore))))) : !problem && h('p', { class: 'muted' }, 'Nothing here yet.')));
}

const privacyList = () => h('ul', {}, [
  'Your video and audio stay in this browser tab. They are never uploaded, and are lost when you close the tab.',
  'Speech is turned into text on your device. The first time, your browser downloads a speech model (about 77 MB) from Hugging Face, and software from jsDelivr.',
  me.fillers && 'Fillers are found on your device using Uhm by Desert Ant Labs (about 24 MB the first time). It contacts Desert Ant Labs to check its licence, sending a random ID for this browser, this site\'s address and version details, but not your audio or words.',
  me.ai ? 'Each question and your transcript are sent to Groq, an AI service that stores data in the United States, to get feedback. Your ' + (PAGES ? 'email' : 'username') + ', video and audio are not sent. Do not say anything you want kept private.' : 'AI feedback is not connected, so nothing you say is sent to an AI service.',
  PAGES && !DEMO && 'Your account and interviews are stored online by Supabase. The person running this project could read them. Delete your account at any time to remove them. This is a hackday project, so use made-up answers.',
  DEMO ? 'Transcripts and measurements are saved only in this browser, until you delete them. Anyone else who uses this browser profile could see them.' : 'Transcripts, measurements, feedback and scores are saved to your account until you delete them.'].filter(Boolean).map(t => h('li', {}, t)));

function check(opt) {
  const err = errorLine(), agree = h('input', { type: 'checkbox' }), video = h('video', { class: 'self', autoplay: true, muted: true, playsInline: true, hidden: true, 'aria-label': 'Your camera preview' }), lvl = h('meter', { min: 0, max: 0.4, value: 0, 'aria-label': 'Microphone level' });
  const note = h('p', { role: 'status', class: 'ok', tabIndex: -1 }), dl = h('p', { role: 'status', class: 'muted' }), mic = h('select', { disabled: true }), cam = h('select', { disabled: true });
  const start = h('button', { class: 'primary', disabled: true, hidden: true }, 'Start', icon('go')), test = h('button', { class: 'primary', disabled: true }, 'Check camera');
  const off = h('p', { class: 'off' }, 'Camera off'), devices = more([icon('gear'), 'Devices'], h('div', { class: 'opts' }, h('label', { class: 'opt' }, 'Microphone', mic), h('label', { class: 'opt' }, 'Camera', cam))); devices.hidden = true; lvl.hidden = true;
  let ctx, tick, heard = false, modelReady = false;
  const ready = () => { start.disabled = !(heard && agree.checked && modelReady && stream); };
  const end = () => { clearInterval(tick); ctx?.close(); ctx = null; };
  const open = act(err, async () => {
    end(); stopCamera(); heard = false; ready(); test.hidden = false; start.hidden = true; off.hidden = false; video.hidden = true; note.textContent = ''; lvl.hidden = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: mic.value ? { deviceId: { exact: mic.value } } : true, video: cam.value ? { deviceId: { exact: cam.value } } : true }); } catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Camera or microphone access was blocked. Allow both for this page in your browser, then check again.' : e.name === 'NotFoundError' ? 'No camera or microphone was found. InterviewMirror needs both.' : 'Could not open the camera or microphone. Another app may be using it.'); }
    if (!video.isConnected) return stopCamera();
    video.hidden = false; off.hidden = true; lvl.hidden = false; video.srcObject = stream; test.hidden = true; start.hidden = false; devices.hidden = false; if (document.activeElement === document.body || document.activeElement === test) note.focus();
    const devs = await navigator.mediaDevices.enumerateDevices();
    for (const [sel, kind, track] of [[mic, 'audioinput', stream.getAudioTracks()[0]], [cam, 'videoinput', stream.getVideoTracks()[0]]]) { const id = track.getSettings().deviceId; sel.replaceChildren(...devs.filter(d => d.kind === kind).map(d => h('option', { value: d.deviceId, selected: d.deviceId === id }, d.label || kind))); sel.disabled = false; }
    ctx = new AudioContext(); ctx.resume(); const an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize); ctx.createMediaStreamSource(stream).connect(an); note.textContent = 'Say a few words.';
    tick = setInterval(() => { if (!video.isConnected) return end(); an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); lvl.value = m; if (m > .05 && !heard) { heard = true; note.textContent = 'We can hear you'; ready(); } }, 100);
    if (!modelReady) { dl.textContent = 'Getting the speech model ready…'; loadNote = p => { dl.textContent = `Downloading the speech model: ${Math.round(p)}%`; }; whisper(null).then(() => { modelReady = true; dl.textContent = ''; ready(); if (!start.disabled) say('Ready to start'); }, e => { dl.textContent = ''; err.textContent = `The speech model could not load: ${e.message}`; }); if (me.fillers && opt.delivery) uhm(null).catch(e => console.warn('fillers', e)); }
  });
  test.addEventListener('click', open); mic.addEventListener('change', open); cam.addEventListener('change', open);
  agree.addEventListener('change', () => { test.disabled = !agree.checked; ready(); });
  start.addEventListener('click', act(err, async () => { const { id } = await api('POST', '/runs', { planned: opt.planned, delivery: opt.delivery }); end(); dropVideos(); current = { id, ...opt, items: [], recording: true }; goTo('interview'); ask(0); }));
  show('Ready?', h('div', { class: 'two' }, h('div', { class: 'cam' }, off, video), h('div', { class: 'stack' }, note, lvl,
    h('p', {}, DEMO ? 'Everything you say stays in this browser.' : me.ai ? 'Video stays on this device. Your words go to an AI.' : 'Video stays on this device.'),
    h('label', { class: 'check' }, agree, 'I agree to how my data is used'),
    more('What is shared?', privacyList(), h('p', {}, DEMO ? 'Scores come from simple rules. They can be wrong, and they do not predict whether you would be hired.' : 'Scores come from simple rules and an AI. They can be wrong, and they do not predict whether you would be hired.')),
    dl, err, h('div', { class: 'row' }, test, start, h('button', { onclick: () => { end(); stopCamera(); home(); } }, 'Back')), devices)));
}

// Ask one question: prepare, record, check for sound. `retry` returns to the results afterwards.
function ask(q, retry = false) {
  const run = current, total = run.planned; run.recording = true; let timer, left, rec, arec, finished = false;
  const err = errorLine(), status = h('p', { role: 'status' }), time = h('p', { class: 'timer', role: 'timer', 'aria-live': 'off' }), video = h('video', { class: 'self', autoplay: true, muted: true, playsInline: true, 'aria-label': 'Your camera preview' }), buttons = h('div', { class: 'controls' }), extra = h('div', { class: 'row' });
  video.srcObject = stream;
  const speak = () => { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(questions[q])); };
  const leave = () => { finished = true; clearInterval(timer); speechSynthesis?.cancel(); };
  const alive = () => video.isConnected && current === run;
  const count = (secs, label, end) => { clearInterval(timer); const t0 = performance.now(); let warned = false; const f = () => { if (!alive()) { leave(); if (rec?.state === 'recording') { rec.onstop = null; rec.stop(); arec.stop(); } if (current === run) run.recording = false; return; } const gone = (performance.now() - t0) / 1000; left = secs ? Math.max(0, secs - gone) : gone; time.textContent = `${label} ${clock(secs ? Math.ceil(left) : left)}`; if (secs && left <= 10 && !warned) { warned = true; say('10 seconds left'); } if (secs && left <= 0) end(); }; f(); timer = setInterval(f, 200); };
  function prepare() {
    finished = false; status.className = ''; status.textContent = ''; const startB = h('button', { class: 'rec', 'aria-label': 'Start recording', title: 'Start recording', onclick: record }, h('i', {}));
    buttons.replaceChildren(window.speechSynthesis ? h('button', { class: 'round', 'aria-label': 'Read question aloud', title: 'Read question aloud', onclick: speak }, icon('vol')) : h('span', {}), startB, time);
    extra.replaceChildren(...(!retry && run.items.length ? [h('button', { class: 'link', onclick: () => { leave(); finishRun(); } }, 'Finish now')] : []), ...(retry ? [h('button', { class: 'link', onclick: () => { leave(); run.recording = false; stopCamera(); results(run.id); } }, 'Cancel')] : []));
    if (run.prep) count(run.prep, 'Starts in', record); else { time.textContent = 'Tap to record'; }
    if (run.read && window.speechSynthesis) speak();
  }
  function record() {
    if (finished || rec?.state === 'recording') return; speechSynthesis?.cancel(); clearInterval(timer);
    const live = stream?.getTracks() ?? []; if (live.length < 2 || live.some(t => t.readyState !== 'live')) { err.textContent = 'The camera or microphone stopped. Reconnect it, then press Try again.'; extra.replaceChildren(); buttons.replaceChildren(h('button', { class: 'primary', onclick: act(err, async () => { stopCamera(); stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }); video.srcObject = stream; prepare(); }) }, 'Try again')); return; }
    const v = [], a = []; rec = new MediaRecorder(stream); arec = new MediaRecorder(new MediaStream(stream.getAudioTracks()));
    rec.ondataavailable = e => v.push(e.data); arec.ondataavailable = e => a.push(e.data);
    const both = Promise.all([rec, arec].map(r => new Promise(ok => { r.onstop = ok; })));
    rec.start(); arec.start(); status.className = 'sr'; status.textContent = ''; time.classList.add('recording'); say('Recording');
    const stop = () => { if (rec.state !== 'recording') return; clearInterval(timer); status.className = ''; time.classList.remove('recording'); status.textContent = 'Checking…'; buttons.replaceChildren(); rec.stop(); arec.stop(); };
    const stopB = h('button', { class: 'rec on', 'aria-label': 'Stop and save answer', title: 'Stop and save answer', onclick: stop }, h('i', {})); extra.replaceChildren(); buttons.replaceChildren(h('span', {}), stopB, time); stopB.focus();
    count(run.limit || 0, '● Rec', stop); if (!run.limit) setTimeout(() => { if (rec?.state === 'recording' && alive()) stop(); }, 300000);
    both.then(async () => {
      if (!alive()) return; leave(); let audio; try { audio = await pcm(new Blob(a, { type: arec.mimeType })); } catch { audio = new Float32Array(0); }
      if (!alive()) return;
      if (isSilent(audio) || speech(audio).speechSeconds < 1) { err.textContent = 'No speech was heard in that recording, so it was not used. Check your microphone and try again.'; return prepare(); }
      err.textContent = ''; const item = { run, q, audio, video: new Blob(v, { type: rec.mimeType }) }; run.items.push(item); process(item);
      if (retry) { run.recording = false; stopCamera(); return finishRun(); }
      if (q + 1 >= total) return finishRun();
      ask(q + 1);
    });
  }
  show(`Question ${q + 1} of ${total}`, h('section', { class: 'asking' }, h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => h('i', { class: i <= q ? 'on' : '' }))), h('p', { class: 'question' }, questions[q]), h('div', { class: 'cam' }, video), buttons, status, err, extra));
  prepare(); buttons.querySelector('.rec')?.focus(); say(`Question ${q + 1} of ${total}. ${questions[q]}`);
}

function finishRun() {
  const run = current; run.recording = false; stopCamera(); const bar = h('progress', { max: run.items.length, value: 0, 'aria-label': 'Answers processed' }), note = h('p', { role: 'status' }), bad = h('div');
  show('Preparing your feedback', h('section', { class: 'stack' }, h('p', {}, 'Keep this tab open.'), bar, note, bad, more('How long?', h('p', {}, 'Two minutes of speech can take a minute or more on some computers.'))));
  const upd = () => {
    if (!bar.isConnected) return; const done = run.items.filter(i => i.status === 'saved').length, failed = run.items.filter(i => i.status === 'failed'); bar.value = done; note.textContent = `${done} of ${run.items.length} done`;
    bad.replaceChildren(...failed.map(i => h('div', {}, h('p', { class: 'error' }, `Question ${i.q + 1}: ${i.error}`), h('button', { onclick: () => { process(i); upd(); } }, 'Try again'), ' ', h('button', { onclick: () => { run.items.splice(run.items.indexOf(i), 1); upd(); } }, 'Skip this answer'))));
    if (!run.items.length) return home(); if (done === run.items.length) results(run.id);
  }; run.onchange = upd; upd();
}

const scoreRow = (k, s) => h('li', {}, h('span', {}, h('span', { class: 'name' }, LABEL[k], info(LABEL[k], ABOUT[k])), h('b', {}, `${s}/5`)), h('div', { class: 'bar' }, h('i', { class: `${band(s)[0]} w${s}` })));
const fold = (opened, key, name, ...kids) => h('details', { class: 'more', open: opened.has(key), ontoggle: e => { e.target.open ? opened.add(key) : opened.delete(key); } }, h('summary', {}, name, chev()), kids);
// The overview: averages over the same answers the overall score uses (first attempts, not flagged).
function summary(run) {
  const list = run.attempts.filter(a => a.attempt === 1 && !a.disputed), mean = l => l.length ? l.reduce((x, y) => x + y, 0) / l.length : null;
  const of = (k, from) => mean(list.map(a => a[from]?.[k]?.score).filter(x => x != null));
  const all = [...CONTENT.map(k => [k, of(k, 'feedback')]), ...DELIVERY.map(k => [k, of(k, 'delivery')])].filter(x => x[1] !== null);
  const content = mean(list.filter(a => a.feedback).map(a => mean(CONTENT.map(k => a.feedback[k].score)))), del = mean(list.map(a => deliveryMean(a.delivery)).filter(x => x !== null));
  const best = all.reduce((a, b) => !a || b[1] > a[1] ? b : a, null), worst = all.reduce((a, b) => !a || b[1] < a[1] ? b : a, null);
  const row = (name, tip, n, label) => h('div', {}, h('dt', {}, h('span', { class: 'name' }, name, tip && info(name, tip))), h('dd', {}, label && h('span', {}, label), overallPill(n)));
  return h('dl', { class: 'facts' }, [content !== null && row('Content', `Average of structure, clarity and relevance. ${run.delivery ? '70% of each answer\'s score when delivery is scored.' : 'The whole score, as delivery is off.'}`, content), del !== null && row('Delivery', `Average of your delivery scores. ${content !== null ? '30% of each answer\'s score.' : 'Content is not scored yet.'}`, del),
    best && worst && best[1] > worst[1] && row('Strongest', null, best[1], LABEL[best[0]]), worst && worst[1] < 5 && row('Work on', null, worst[1], LABEL[worst[0]])].filter(Boolean));
}
function ring(n, words) { const b = n == null ? null : band(n); return h('div', { class: `ring ${b?.[0] ?? ''}`, role: 'img', 'aria-label': n == null ? 'Not scored' : `${words}: ${one(n)}, ${b[1]}` }, svg(`<circle cx="50" cy="50" r="43"/>${n == null ? '' : `<circle class="val" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${+n * 20} 100"/>`}`, { viewBox: '0 0 100 100', class: '' }), h('div', {}, h('b', {}, n == null ? '–' : (Math.round(n * 10) / 10).toFixed(1)), h('span', {}, b ? b[1] : 'Not scored'))); }
// One fix is shown, then every score. The transcript is folded.
function attemptView(a, refresh, opened, label, latest, retry) {
  const err = errorLine(), out = [], fix = topFix(a.feedback, a.delivery), anyScore = a.feedback || deliveryMean(a.delivery) !== null;
  out.push(!latest && h('div', { class: 'score-head' }, h('h3', {}, label), overallPill(a.score, deliveryMean(a.delivery))), a.disputed && h('p', { class: 'muted' }, 'Not counted: transcript flagged.'));
  const msg = { pending: 'Feedback is on its way…', failed: 'Feedback failed.', unavailable: DEMO ? 'Content not scored without an account.' : 'AI feedback unavailable. Content not scored.', limit: 'You have reached today\'s feedback limit.' }[a.status];
  if (msg) out.push(h('p', { role: 'status' }, msg, ' ', !DEMO && ['failed', 'unavailable', 'limit'].includes(a.status) && h('button', { onclick: act(err, async () => { await api('POST', `/attempts/${a.id}/feedback`); refresh(); }) }, 'Try feedback again')));
  if (a.status !== 'pending') { if (fix) { const c = band(fix.score)[0]; out.push(h('div', { class: `top ${c}` }, h('p', {}, h('strong', {}, `${fix.score >= 4 ? 'Polish' : 'Fix first'}: ${LABEL[fix.k].toLowerCase()}`)), h('p', {}, fix.text))); } else if (anyScore) out.push(h('div', { class: 'top good' }, h('p', {}, h('strong', {}, a.feedback ? 'Strong answer. Nothing to fix.' : 'Strong delivery. Nothing to fix.')))); }
  const rows = []; if (a.feedback) CONTENT.forEach(k => rows.push(scoreRow(k, a.feedback[k].score))); if (a.delivery) DELIVERY.forEach(k => a.delivery[k].score !== null && rows.push(scoreRow(k, a.delivery[k].score)));
  out.push(rows.length > 0 && h('ul', { class: 'scores' }, rows), err, !latest && videos.has(a.id) && h('video', { src: videos.get(a.id), controls: true, 'aria-label': `Your recording, attempt ${a.attempt}` }), retry,
    fold(opened, `t${a.id}`, 'Transcript', h('p', { class: 'transcript' }, a.transcript), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.disputed, onchange: async e => { try { await api('POST', `/attempts/${a.id}/disputed`, { disputed: e.target.checked }); refresh(); } catch (x) { e.target.checked = !e.target.checked; err.textContent = x.message; } } }), "Transcript is wrong, don't count it")));
  return h('section', {}, out.flat().filter(Boolean));
}
let pollFor = 0;
async function results(id) {
  goTo(`run/${id}`); const mine = ++pollFor; let run; try { run = await api('GET', `/runs/${id}`); } catch (e) { return show('Interview', h('p', { class: 'error' }, e.message)); }
  const here = current?.id === +id, err = errorLine(), body = h('div');
  const overall = h('div', { class: 'overall' }), tile = h('div', { class: 'tile' }), opened = new Set(), shown = new Map(); let picked = null;
  // The tile plays the latest recording of the open question. It is left alone if nothing changed, so playback is not cut off.
  const player = () => {
    const list = run.attempts.filter(a => a.q === picked), a = list.findLast(x => videos.has(x.id)), key = a ? `${a.id}` : 'none'; if (tile.dataset.key === key) return; tile.dataset.key = key;
    tile.replaceChildren(...(a ? [h('video', { src: videos.get(a.id), controls: true, playsInline: true, preload: 'metadata', 'aria-label': `Your recording, question ${a.q + 1}` }), h('span', { class: 'tag' }, `Q${a.q + 1}${list.length > 1 ? ` · Attempt ${a.attempt}` : ''}`)] : [h('p', { class: 'off' }, 'Videos are not saved')]));
  };
  const draw = () => {
    const firsts = run.attempts.filter(a => a.attempt === 1).length, n = run.score ?? run.deliveryScore;
    if (tipFor && overall.contains(tipFor)) hideTip(); overall.replaceChildren(...[ring(n, run.score === null ? 'Delivery only' : 'Overall'), summary(run), h('p', { class: 'muted note' }, `${firsts} of ${run.planned} answered${run.attempts.length > firsts ? ' · first attempts' : ''}`), run.score === null && n != null && h('p', { class: 'muted' }, DEMO ? 'Delivery only. Sign in for AI feedback.' : 'Delivery only'), here && current.fillerProblem && h('p', { class: 'error' }, 'Filler detection did not work, so fillers were not scored.')].filter(Boolean));
    for (let q = 0; q < run.planned; q++) {
      const list = run.attempts.filter(a => a.q === q); if (!list.length) continue; let s = shown.get(q);
      if (picked === null) { picked = q; opened.add(`c${q}`); }
      const key = JSON.stringify(list); if (s?.key === key) continue; const a = list.at(-1);
      const card = h('details', { class: 'acc', name: 'answers', open: opened.has(`c${q}`), ontoggle: e => { if (e.target.open) { opened.add(`c${q}`); picked = q; player(); } else opened.delete(`c${q}`); } }, h('summary', {}, h('h2', {}, list[0].question), overallPill(a.score, deliveryMean(a.delivery)), chev()),
        h('div', { class: 'in' }, attemptView(a, refresh, opened, '', true, here && h('div', { class: 'row' }, h('button', { class: 'primary', 'aria-label': `Try question ${q + 1} again`, onclick: act(err, () => again(q)) }, icon('redo'), 'Try again'))), list.length > 1 && fold(opened, `q${q}`, 'Earlier attempts', list.slice(0, -1).reverse().map(x => attemptView(x, refresh, opened, `Attempt ${x.attempt}`)))));
      if (s) { if (tipFor && s.card.contains(tipFor)) hideTip(); s.card.replaceWith(card); } else body.append(card); shown.set(q, { key, card });
    }
    player();
  };
  const refresh = async () => { const had = run; try { run = await api('GET', `/runs/${id}`); } catch { run = had; } if (mine === pollFor && overall.isConnected) { draw(); poll(); } };
  let t; const poll = () => { clearTimeout(t); if (run.attempts.some(a => a.status === 'pending')) t = setTimeout(refresh, 3000); };
  const again = async q => { try { stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }); } catch { throw new Error('Could not open the camera and microphone. Allow both, then try again.'); } ask(q, true); };
  show('Your feedback', h('div', { class: 'top-row' }, overall, tile), err, body,
    h('div', { class: 'row' }, h('button', { onclick: () => { location.hash = 'home'; } }, 'New interview', icon('go')), h('button', { class: 'link danger', onclick: act(err, async () => { if (!confirm('Delete this interview, its transcripts and scores? This cannot be undone.')) return; await api('DELETE', `/runs/${id}`); if (here) { current = null; dropVideos(); } location.hash = 'home'; }) }, 'Delete')));
  draw(); poll();
}
function scores() {
  const tbl = (keys, cap) => h('div', { class: 'table', tabIndex: 0, role: 'region', 'aria-label': cap }, h('table', {}, h('caption', {}, cap), h('thead', {}, h('tr', {}, ['', '1', '3', '5'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', {}, keys.map(k => h('tr', {}, h('th', { scope: 'row' }, LABEL[k]), RUBRIC[k].map(t => h('td', {}, t)))))));
  show('How scores work', h('section', { class: 'card' }, PAGES && h('p', {}, h('strong', {}, 'This website does not score filler words yet. Without an account, it scores delivery only.')), h('p', {}, 'Content is judged by an AI from your transcript and is 70% of an answer\'s score. Delivery is measured by fixed rules and is 30%, or nothing if you turn it off. Scores of 2 and 4 fall between. Your overall score averages first attempts.'), more('Content', tbl(CONTENT, 'Content')), more('What limits a content score', h('p', {}, 'The AI must quote evidence from your answer, and the app checks the quote is really there. Missing evidence limits the score, whatever the AI suggests:'), h('ul', {}, ['Questions about a past time: no mention of what you did yourself limits Structure and Relevance to 2. No clear result limits them to 3.', 'Strength, weakness and similar questions: no real example limits all three to 3.', 'Questions about your reasons, background or plans: no specific detail limits all three to 2.', 'An answer that misses the question scores 1 for all three. The whole answer is then limited to 2, or to 3 if Relevance is 2, however well it was delivered.'].map(x => h('li', {}, x)))), more('Delivery', tbl(DELIVERY, 'Delivery')), h('p', {}, 'The delivery ranges are starting assumptions, not proven standards. Transcription and filler detection make mistakes, and can be less accurate for some accents and speech differences. Nothing here judges your face, tone or volume, or predicts whether you would be hired.')));
}
function account() {
  const err = errorLine(), pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  if (DEMO) return show('Your data', h('section', { class: 'card' }, h('p', {}, 'Your interviews are saved only in this browser.'), err, h('button', { class: 'danger', onclick: act(err, async () => { if (!confirm('Delete every saved interview from this browser? This cannot be undone.')) return; await api('DELETE', '/all'); current = null; dropVideos(); location.hash = 'home'; }) }, 'Delete all my interviews')));
  show('Account', h('form', { class: 'card', onsubmit: act(err, async () => { if (!confirm('Delete your account and everything saved in it? This cannot be undone.')) return; await api('DELETE', '/account', { password: pw.value }); me.user = null; current = null; stopCamera(); dropVideos(); goTo('home'); route(); }) }, h('p', {}, me.user), err, h('div', { class: 'row' }, h('button', { type: 'button', onclick: act(err, signOut) }, 'Sign out')), more('Delete account', h('p', {}, 'Deletes your account, interviews, transcripts and scores.'), h('label', {}, 'Password', pw), h('button', { class: 'danger', type: 'submit' }, 'Delete my account'))));
}
function route() {
  const p = location.hash.slice(1); nav();
  if (p === 'scores') return scores(); if (p === 'privacy') return show('Privacy', h('section', { class: 'card' }, privacyList()));
  if (!me.user) return signIn(); if (p === 'interview' && current) return; if (p === 'interview') { location.hash = 'home'; return; }
  const m = /^run\/(\d+)$/.exec(p); if (m) return results(+m[1]); if (p === 'account') return account();
  home();
}
let last = location.hash;
// Set the address without triggering a page load: the caller draws the page itself.
function goTo(p) { if (location.hash !== '#' + p) history.pushState(null, '', '#' + p); last = location.hash; }
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); $main.focus(); });
document.addEventListener('click', e => { const a = e.target.closest?.('a[href="#home"]'); if (a && location.hash === '#home' && !current?.recording) { stopCamera(); route(); } });
addEventListener('hashchange', () => {
  if (location.hash === last) return; const p = location.hash.slice(1), leaving = current?.recording && p !== 'interview';
  if (leaving && !confirm('Leave this interview? The answer you are on will be lost.')) { history.replaceState(null, '', last || '#interview'); return; }
  last = location.hash; if (leaving) { current.recording = false; stopCamera(); } stopCamera(); route();
});
try { me = { user: null, ai: PAGES }; me = await api('GET', '/me'); route(); } catch (e) { show('InterviewMirror', h('p', { class: 'error' }, e.message)); }
