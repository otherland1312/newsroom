/* Speak in place of typing (R-ASK-13): press the button, or hold the space bar in a question field. The words appear while you speak. */
/* @relation(R-ASK-13, scope=file) */
import {btn, h} from './parts.js';
import {API} from './store.js';

const LONGEST = 300_000, PIECE = 250, PAUSE = 60, AWAKE = 600_000;
let now = null, woken = 0;      // the running recording: one at a time

const send = async body => { const r = await fetch(API + '/listen', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}), a = await r.json().catch(() => ({})); if (!r.ok) throw Error(typeof a.detail === 'string' ? a.detail : 'The speech could not be read.'); return a };
const base64 = b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1] || ''); f.readAsDataURL(b) });
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const WHY = {NotAllowedError: 'The browser does not allow the microphone for this page. Tap the sign at the left of the address, then Permissions, and allow it. On a phone the browser itself also needs the permission, in the settings of the phone.', NotFoundError: 'There is no microphone.', NotReadableError: 'Another program uses the microphone.'};

/* input: the text field. key: the item that is talked about. Gives the button, the line for messages, and finish(): a promise while a recording runs, for "Ask" in the middle of it. */
export function microphone(input) {
  const note = h('span', {class: 'mic-note', role: 'status', hidden: true}), say = (t, bad) => { note.textContent = t; note.hidden = !t; note.classList.toggle('neg', !!bad) };
  /* The speech program needs about two seconds to start. It does so when the field is shown, not when the first word is spoken. */
  const wake = () => { if (Date.now() - woken < AWAKE) return; woken = Date.now(); send({audio: ''}).catch(() => { woken = 0 }) };
  /* The words stand where the cursor was. When the reader changes the text meanwhile, theirs counts. */
  const put = (me, t) => {
    if (input.value !== me.last) return false;
    const left = t && me.before && !/\s$/.test(me.before) ? ' ' : '', right = t && me.after && !/^\s/.test(me.after) ? ' ' : '', at = me.before.length + left.length + t.length;
    input.value = me.last = me.before + left + t + right + me.after; input.setSelectionRange(at, at); input.dispatchEvent(new Event('input')); input.scrollTop = input.scrollHeight;
    return true;
  };
  const start = async touch => {
    if (now) return;
    let done; const me = now = {input, id: Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join(''), parts: [], sent: 0, before: input.value.slice(0, input.selectionStart), after: input.value.slice(input.selectionEnd), last: input.value, touch};
    me.ready = new Promise(ok => { done = ok }); me.done = done;
    button.classList.add('on'); button.setAttribute('aria-pressed', 'true'); say('Starting…'); wake();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(Error(), {name: 'NoAccess'});
      me.stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, echoCancellation: true, noiseSuppression: true}});
      if (me.over) return end(me);
      me.rec = new MediaRecorder(me.stream, {audioBitsPerSecond: 32000});
      me.rec.ondataavailable = e => { if (e.data.size) me.parts.push(e.data) }; me.rec.onstop = () => finish(me); me.rec.onerror = e => { me.cancel = true; me.broken = e.error || {} };
      me.rec.start(PIECE);
    } catch (e) { end(me); return fault(e) }
    me.since = Date.now(); say('Listening…'); me.limit = setTimeout(() => stop(), LONGEST); level(me); live(me);
  };
  const fault = e => { const n = e?.name || 'Error'; say(n === 'NoAccess' ? 'This browser gives no microphone to the page. The address must begin with https.' : WHY[n] || 'The microphone does not work: ' + n, true); send({audio: '', fault: String(n).replace(/[^A-Za-z0-9 ]/g, '').slice(0, 60)}).catch(() => {}) };
  const level = me => {
    try {
      const ctx = me.ctx = new AudioContext(), an = ctx.createAnalyser(), d = new Uint8Array(an.fftSize = 512); ctx.createMediaStreamSource(me.stream).connect(an); let loud = false;
      (function look() {
        if (now !== me || me.over) return;
        an.getByteTimeDomainData(d); const x = Math.max(...d.map(x => Math.abs(x - 128))); button.style.setProperty('--level', Math.min(1, x / 50).toFixed(2)); loud ||= x > 2;
        if (!loud && ctx.state === 'running' && Date.now() - me.since > 2500) { loud = true; say('Listening, but the microphone gives no sound.') }
        requestAnimationFrame(look);
      })();
    } catch { /* only the ring around the button is missing */ }
  };
  /* One piece after the other. The answer has the text so far. */
  const piece = async (me, last) => {
    const all = new Blob(me.parts, {type: me.rec.mimeType}), a = await send({id: me.id, at: me.sent, audio: await base64(all.slice(me.sent)), end: last});
    me.sent = a.have; return a.text;
  };
  const live = async me => {
    while (now === me && !me.over) {
      await wait(PAUSE);
      if (me.over || new Blob(me.parts).size === me.sent) continue;
      try { me.turn = piece(me, false); const t = await me.turn; if (t && !me.over && !put(me, t)) stop(true) } catch { await wait(1000) }      // the whole recording is still here, the next piece brings the rest
    }
  };
  const stop = cancel => { const me = now; if (!me || me.input !== input || me.over) return; me.over = true; me.cancel ||= cancel; if (me.rec?.state === 'recording') me.rec.stop() };
  const clear = () => { button.classList.remove('on'); button.setAttribute('aria-pressed', 'false'); button.style.setProperty('--level', 0); say('') };
  const end = me => { clearTimeout(me.limit); me.stream?.getTracks().forEach(t => t.stop()); me.ctx?.close(); if (now === me) now = null; clear(); me.done() };
  const finish = async me => {
    clearTimeout(me.limit); me.stream.getTracks().forEach(t => t.stop()); button.classList.remove('on'); button.setAttribute('aria-pressed', 'false');
    let bad = '';
    if (me.cancel || Date.now() - me.since < 300) { put(me, ''); send({audio: '', id: me.id, drop: true}).catch(() => {}) } else {
      say('Writing…');
      try {
        await me.turn?.catch(() => {}); let t = await piece(me, true); if (t === null) t = await piece(me, true);      // the server had lost the beginning
        put(me, t || ''); if (!t) bad = 'I heard no words.';
      } catch (e) { bad = e instanceof TypeError ? 'The server does not answer.' : e.message }
    }
    end(me); if (me.broken) return fault(me.broken); if (bad) say(bad, true); if (!me.touch && !bad) input.focus({preventScroll: true});      // on a phone the keyboard would cover the talk
  };
  /* A mouse can also hold the button. A finger only taps: the question for the permission would take a held finger away. */
  let down = 0, eaten = false;
  const button = btn('', e => { if (eaten) { eaten = false; return } now ? stop() : start(e.pointerType === 'touch' || matchMedia('(pointer:coarse)').matches) }, 'b mic', {'aria-label': 'Speak', 'aria-pressed': 'false', title: 'Speak. Press once to start and once to stop. In the text field: hold the space bar.'});
  button.addEventListener('pointerdown', e => { eaten = false; if (e.button) return; e.preventDefault(); if (e.pointerType === 'mouse' && !now) { button.setPointerCapture(e.pointerId); down = Date.now(); eaten = true; start(false) } });
  button.addEventListener('pointerup', () => { if (down && Date.now() - down > 500) stop(); down = 0 });
  button.addEventListener('pointercancel', () => { down = 0 });
  button.addEventListener('contextmenu', e => e.preventDefault());
  /* The space bar: a short press writes a space, holding it listens. */
  let held = false;
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && now?.input === input) { e.preventDefault(); e.stopPropagation(); return stop(true) }
    if (e.key !== ' ' || !e.repeat || e.ctrlKey || e.altKey || e.metaKey || button.hidden) return;
    e.preventDefault();
    if (held || now) return;
    held = true; const a = input.selectionStart; if (input.value[a - 1] === ' ') input.setRangeText('', a - 1, a, 'end'); start(false);
  });
  input.addEventListener('keyup', e => { if (e.key === ' ' && held) { held = false; stop() } });
  input.addEventListener('blur', () => { if (held) { held = false; stop() } });
  return {button, note, wake, finish: () => { if (now?.input !== input) return null; const me = now; stop(); return me.ready }};
}
