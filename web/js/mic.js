/* Speak in place of typing (R-ASK-13): hold the space bar in a question field, or use the button. Release, and the words stand in the field. */
/* Requirements: R-ASK-13 */
import {btn, h} from './parts.js';
import {API} from './store.js';

const LONGEST = 300_000;
let now = null;      // the running recording: one at a time

const send = body => fetch(API + '/listen', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const base64 = b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1] || ''); f.readAsDataURL(b) });
const WHY = {NotAllowedError: 'The browser does not allow the microphone for this page. Allow it at the left of the address.', NotFoundError: 'There is no microphone.', NotReadableError: 'Another program uses the microphone.'};

/* input: the text field. key: the item that is talked about. tell: shows a message. */
export function microphone(input, key, tell) {
  const note = h('span', {class: 'mic-note', role: 'status', hidden: true}), say = t => { note.textContent = t; note.hidden = !t };
  const put = t => {
    const [a, b] = [input.selectionStart, input.selectionEnd], v = input.value, left = a && !/\s$/.test(v.slice(0, a)) ? ' ' : '', right = v[b] && !/\s/.test(v[b]) ? ' ' : '';
    input.setRangeText(left + t + right, a, b, 'end'); input.dispatchEvent(new Event('input')); input.focus({preventScroll: true});
  };
  const start = async () => {
    if (now) return;
    const me = now = {input, parts: []};
    if (!navigator.mediaDevices?.getUserMedia) { now = null; return tell('The microphone needs an address with https.') }
    button.classList.add('on'); button.setAttribute('aria-pressed', 'true'); say('Starting…'); send({audio: ''}).catch(() => {});      // the model gets ready while you speak
    try { me.stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true}}) } catch (e) { now = null; clear(); return tell(WHY[e.name] || 'The microphone does not work: ' + e.name) }
    if (me.over) return end(me);      // released before it began
    me.rec = new MediaRecorder(me.stream, {audioBitsPerSecond: 32000}); me.rec.ondataavailable = e => me.parts.push(e.data); me.rec.onstop = () => finish(me); me.rec.start(); me.since = Date.now(); say('Listening…');
    me.limit = setTimeout(() => stop(), LONGEST);
    const ctx = me.ctx = new AudioContext(), an = ctx.createAnalyser(), d = new Uint8Array(an.fftSize = 512); ctx.createMediaStreamSource(me.stream).connect(an);
    (function level() { if (now !== me || me.over) return; an.getByteTimeDomainData(d); button.style.setProperty('--level', Math.min(1, Math.max(...d.map(x => Math.abs(x - 128))) / 50).toFixed(2)); requestAnimationFrame(level) })();
  };
  const stop = cancel => { const me = now; if (!me || me.input !== input || me.over) return; me.over = true; me.cancel = cancel; if (me.rec) me.rec.stop() };
  const clear = () => { button.classList.remove('on'); button.setAttribute('aria-pressed', 'false'); button.style.setProperty('--level', 0); say('') };
  const end = me => { clearTimeout(me.limit); me.stream?.getTracks().forEach(t => t.stop()); me.ctx?.close(); if (now === me) now = null; clear() };
  const finish = async me => {
    const long = Date.now() - me.since; end(me);
    if (me.cancel || long < 300) return;
    say('Writing…');
    try {
      const r = await send({audio: await base64(new Blob(me.parts, {type: me.rec.mimeType})), key, languages: [...navigator.languages]}), a = await r.json().catch(() => ({}));
      if (!r.ok) tell(typeof a.detail === 'string' ? a.detail : 'The speech could not be read.'); else if (a.text) put(a.text); else tell('I heard no words.');
    } catch { tell('The server does not answer.') }
    if (!now) say('');
  };
  let down = 0;
  const button = btn('', e => { if (e.detail === 0) now ? stop() : start() }, 'b mic', {'aria-label': 'Speak', 'aria-pressed': 'false', title: 'Speak. Press once to start and once to stop, or hold it. In the text field: hold the space bar.'});
  button.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); button.setPointerCapture(e.pointerId); if (now) { down = 0; stop() } else { down = Date.now(); start() } });
  for (const x of ['pointerup', 'pointercancel']) button.addEventListener(x, () => { if (down && Date.now() - down > 500) stop(); down = 0 });
  button.addEventListener('contextmenu', e => e.preventDefault());
  /* The space bar: a short press writes a space, holding it listens. */
  let held = false;
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && now?.input === input) { e.preventDefault(); e.stopPropagation(); return stop(true) }
    if (e.key !== ' ' || !e.repeat || e.ctrlKey || e.altKey || e.metaKey || button.hidden) return;
    e.preventDefault();
    if (held || now) return;
    held = true; const a = input.selectionStart; if (input.value[a - 1] === ' ') input.setRangeText('', a - 1, a, 'end'); start();
  });
  input.addEventListener('keyup', e => { if (e.key === ' ' && held) { held = false; stop() } });
  input.addEventListener('blur', () => { if (held) { held = false; stop() } });
  return {button, note};
}
