/* The stage (R-ASK-10): what Claude shows the reader, and what the reader shows Claude. */
/* @relation(R-ASK-10, R-ASK-11, R-POST-4, scope=file) */
import {btn, ext, h} from './parts.js';
import {API, byMark, named, pictureOf} from './store.js';
import {when} from './words.js';

/* ---------- what is in an answer ---------- */
const TAG = /<(show|idea|poster)\b([^>]*?)(\/>|>([\s\S]*?)(<\/\1\s*>|$))/g, SIGN = /\uE000\d+\uE001/g;
/* Cuts an answer into text and things for the stage. n: how many things came before in this conversation. */
export function cut(text, n = 0) {
  const out = []; let at = 0;
  for (const m of text.matchAll(TAG)) {
    out.push({text: (at ? text.slice(at, m.index).trimStart() : text.slice(at, m.index)).trimEnd()}); at = m.index + m[0].length;
    const a = Object.fromEntries([...m[2].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)].map(x => [x[1], x[2]])), talk = 'discussion' in a, kind = talk ? 'discussion' : ['figure', 'page', 'picture'].find(k => /^\d+$/.test(a[k] || ''));
    if (m[1] === 'poster') { out.push({poster: {whole: !!m[5] || m[3] === '/>', again: 'wish' in a}}); continue }
    if (m[1] === 'idea') { out.push({idea: {title: (a.title || 'Idea').slice(0, 200), body: (m[4] || '').replace(SIGN, '').trim(), whole: !!m[5]}}); continue }
    out.push({show: {id: 's' + n++, title: (a.title || (talk ? 'Hacker News' + (a.by ? ': ' + a.by : '') : kind ? kind + ' ' + a[kind] : 'Drawing')).slice(0, 80), kind: kind || 'made', n: talk ? /[0-9a-f]{8}/.exec(a.discussion)?.[0] || null : kind ? +a[kind] : null, by: a.by || '', whole: !!kind || !!m[5], html: kind ? '' : (m[4] || '').replace(SIGN, '').replace(/^\s*```\w*\n|\n```\s*$/g, '')}});
  }
  out.push({text: (at ? text.slice(at).trimStart() : text.slice(at)).replace(/<(s(h(o(w[^>]*)?)?)?|i(d(e(a[^>]*)?)?)?|p(o(s(t(e(r[^>]*)?)?)?)?)?)?$/, '')});      // a tag that is still arriving
  return out;
}

/* ---------- pictures for Claude ---------- */
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src });
/* At most 1500 wide, as WebP. box: only this part, in shares of the width and height. */
async function shrink(img, box = [0, 0, 1, 1]) {
  const [x, y, w, t] = [box[0] * img.naturalWidth, box[1] * img.naturalHeight, box[2] * img.naturalWidth, box[3] * img.naturalHeight], f = Math.min(1, 1500 / Math.max(w, t)), c = h('canvas', {width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(t * f))});
  c.getContext('2d').drawImage(img, x, y, w, t, 0, 0, c.width, c.height);
  const b = await new Promise(ok => c.toBlob(ok, 'image/webp', .9)), a = new Uint8Array(await b.arrayBuffer()); let s = '';
  for (let n = 0; n < a.length; n += 32768) s += String.fromCharCode(...a.subarray(n, n + 32768));
  return {picture: btoa(s), url: URL.createObjectURL(b)};
}
export async function fromFile(f) { const u = URL.createObjectURL(f); try { return {label: f.name && !/^image\.\w+$/.test(f.name) ? f.name : 'a picture of mine', ...await shrink(await load(u))} } finally { URL.revokeObjectURL(u) } }
const fromData = async d => { const [, type, b] = /^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(d) || []; if (!b) return null; const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], {type})); try { return await shrink(await load(u)) } finally { URL.revokeObjectURL(u) } };

/* ---------- on the stage ---------- */
const src = (s, key) => s.kind === 'figure' ? pictureOf({key}, s.n) : s.kind === 'page' ? `${API}/page?key=${encodeURIComponent(key)}&n=${s.n}` : s.url || `${API}/shown/${s.n}`;
const places = new Map();      // how far the reader has scrolled a poster. It stays there when the poster changes.
export const placeOf = (key, to) => { if (to !== undefined) places.set(key, to); return places.get(key) || 0 };
export const look = () => frame?.contentWindow?.postMessage({look: true}, '*');
let frame = null, now = null;      // the frame of what Claude made, and what belongs to it
/* to: {give(thing) for Claude, ask(text), repair(text)} */
export function onStage(s, key, item, to) {
  frame = now = null;
  if (s.kind === 'discussion') return discussion(s, s.n ? byMark(s.n) : item);
  if (s.kind !== 'made') return shownPicture(s, key, item, to);
  if (!s.whole) return h('div', {class: 'stage-in'}, s.wait || h('p', {class: 'stage-wait working'}, s.live ? named(`Claude is making “${s.title}”…`) : named(`“${s.title}” was not finished. Ask Claude to show it again.`)));
  const fault = h('p', {class: 'stage-foot neg', role: 'alert', hidden: true});
  frame = h('iframe', {src: '/stage.html', sandbox: 'allow-scripts', title: s.title, referrerpolicy: 'no-referrer'});
  now = {s, key, to, fault, frame};
  return h('div', {class: 'stage-in'}, frame, fault, s.foot ? s.foot(look) : h('p', {class: 'stage-foot'}, h('span', {class: 'meta'}, named('Made by Claude.')), btn(named('Show Claude what I see'), look, 'link'), btn('Start again', e => { e.currentTarget.closest('.stage-in').replaceWith(onStage(s, key, item, to)) }, 'link')));
}
/* ---------- exhibits in a room (R-ROOM-9) ---------- */
const highs = new Map(), jobs = new WeakMap();      // how high each one was, so that the page does not jump
/* A place for an exhibit. fillExhibits puts the frame in, or the one that is there already, with what the reader did in it. */
export const exhibit = (key, title, to) => { const e = h('div', {class: 'exhibit-in', 'data-exhibit': key, vars: {high: (highs.get(key.split('@')[0]) || 320) + 'px'}}); jobs.set(e, {title, ...to}); return e };
export function fillExhibits(now, before) {
  for (const e of now.querySelectorAll('.exhibit-in')) {
    const key = e.dataset.exhibit, to = jobs.get(e), there = before.map(b => b.querySelector?.(`.exhibit-in[data-exhibit="${key}"] iframe`)).find(Boolean);
    let f = there;
    if (there && e.moveBefore) e.moveBefore(there, null);
    else { f = h('iframe', {src: '/stage.html', sandbox: 'allow-scripts', title: to.title, referrerpolicy: 'no-referrer'}); e.append(f) }
    jobs.set(f, {...to, key, sent: f === there && !!jobs.get(f)?.sent});      // a frame that was moved before it was ready still waits for its content
  }
}
addEventListener('message', async e => {
  const f = [...document.querySelectorAll('.exhibit-in iframe')].find(x => x.contentWindow === e.source), d = e.data, n = f && jobs.get(f);
  if (!n || typeof d !== 'object' || !d) return;
  if (d.ready && !n.sent) { n.sent = true; try { const html = await whole({id: 'exhibit', html: await n.load()}, ''); f.contentWindow?.postMessage({html}, '*') } catch { n.fault('') } }
  if (typeof d.high === 'number') { const y = Math.max(80, Math.min(1000, Math.ceil(d.high))); highs.set(n.key.split('@')[0], y); f.parentElement.style.setProperty('--high', y + 'px') }
  if (typeof d.fault === 'string') jobs.get(f).fault(d.fault.slice(0, 300));
  if (typeof d.ask === 'string') n.ask(d.ask.slice(0, 500));
});
addEventListener('message', async e => {
  if (!frame || e.source !== frame.contentWindow || typeof e.data !== 'object' || !e.data) return;
  const n = now, d = e.data, words = (x, most) => typeof x === 'string' ? x.slice(0, most) : '';
  if (d.ready && !n.sent) { n.sent = true; const html = await whole(n.s, n.key); if (now === n) n.frame.contentWindow?.postMessage({html}, '*') }
  if (d.fault && n.fault.hidden) { const t = words(d.fault, 300); n.fault.hidden = false; n.fault.replaceChildren('This does not work: ' + t + ' ', btn(named('Ask Claude to repair it'), () => n.to.repair(`“${n.s.title}” on the stage has a fault: ${t}. Repair it and show it again.`), 'link')) }
  if (d.ask) n.to.ask(words(d.ask, 500));
  if (d.source) n.to.source?.(words(d.source, 400));
  if (typeof d.at === 'number' && n.s.id === 'poster') places.set(n.key, d.at);
  if (d.look) { const p = await fromData(words(d.look.picture, 9e6)).catch(() => null); n.to.give({label: `“${n.s.title}” as I see it now`, text: words(d.look.text, 3500), ...p}) }
});
/* A figure, a page or a picture. The reader can mark a part of it for Claude. */
function shownPicture(s, key, item, to) {
  const img = h('img', {src: src(s, key), alt: s.title, draggable: 'false'}), box = h('i', {class: 'mark', hidden: true}), hold = h('div', {class: 'stage-pic'}, img, box), cap = s.kind === 'figure' && item?.figures?.find(f => f.position === s.n)?.caption;
  const name = s.kind === 'figure' ? `figure ${s.n}${cap ? ` (${cap.slice(0, 120)})` : ''}` : s.kind === 'page' ? `page ${s.n} of the PDF` : `picture “${s.title}”`;
  img.addEventListener('error', () => hold.replaceChildren(h('p', {class: 'stage-wait'}, 'This picture is not there.')));
  let a = null;
  const at = e => { const r = img.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))] }, area = b => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  img.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); a = at(e); img.setPointerCapture(e.pointerId) });
  img.addEventListener('pointermove', e => { if (!a) return; const [x, y, w, t] = area(at(e)); box.hidden = false; for (const [k, v] of Object.entries({left: img.offsetLeft + x * img.offsetWidth, top: img.offsetTop + y * img.offsetHeight, width: w * img.offsetWidth, height: t * img.offsetHeight})) box.style.setProperty(k, v + 'px') });
  img.addEventListener('pointerup', async e => { if (!a) return; const b = area(at(e)); a = null; if (b[2] < .01 || b[3] < .01) { box.hidden = true; return } to.give({label: 'a marked part of ' + name, ...await shrink(img, b)}) });
  img.addEventListener('pointercancel', () => { a = null; box.hidden = true });
  return h('div', {class: 'stage-in'}, h('div', {class: 'stage-scroll'}, hold, cap && h('p', {class: 'meta'}, cap)), h('p', {class: 'stage-foot'}, h('span', {class: 'meta'}, named('Drag over a part to show it to Claude.')), btn(named('Show Claude all of it'), async () => to.give({label: name, ...await shrink(img)}), 'link')));
}

const site = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } };
/* The discussion on Hacker News, drawn here. A click on a name folds the comment and its answers. */
export const linked = (t, short) => t.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/).map((x, n) => n % 2 ? ext(short ? site(x) : x.length > 60 ? x.slice(0, 57) + '…' : x, x) : x);
const comment = (c, depth, op) => h('details', {class: 'hn' + (depth > 7 ? ' deep' : ''), open: true, 'data-by': c.by}, h('summary', {}, h('b', {}, c.by || 'deleted'), c.by && c.by === op && h('span', {class: 'op'}, 'posted this'), h('span', {class: 'meta'}, [c.at && when(c.at), c.answers > 0 && (c.answers === 1 ? '1 answer' : c.answers + ' answers')].filter(Boolean).join(' · '))),
  c.text.map(([kind, t]) => kind === 'code' ? h('pre', {}, t) : h('p', {class: /^>/.test(t) ? 'said' : null}, linked(t))), c.below.map(x => comment(x, depth + 1, op)));
function discussion(s, item) {
  const box = h('div', {class: 'stage-scroll stage-talk', tabindex: '0'}, h('p', {class: 'stage-wait working'}, 'Getting the discussion…')), foot = h('p', {class: 'stage-foot'}, h('span', {class: 'meta'}, named('Click a name to fold a thread. Select a passage to show it to Claude.')));
  const say = t => box.replaceChildren(h('p', {class: 'stage-wait'}, t));
  (async () => {
    if (!item) return say('This item is not in the newsroom any more.');
    const r = await fetch(`${API}/discussion?key=${encodeURIComponent(item.key)}`), d = await r.json().catch(() => ({}));
    if (!r.ok) return say(typeof d.detail === 'string' ? d.detail : 'The discussion could not be loaded.');
    box.replaceChildren(h('h2', {}, d.title || item.title), h('p', {class: 'meta'}, `${d.points} points · ${d.cut ? 'the first ' : ''}${d.count} comments · posted by ${d.by}`), ...d.comments.length ? d.comments.map(c => comment(c, 0, d.by)) : [h('p', {}, 'Nobody has commented yet.')]);
    foot.append(ext('Open on Hacker News', d.url, 'link'), btn('Fold all', e => { const all = [...box.querySelectorAll(':scope > .hn')], to = !all.some(x => x.open); for (const x of all) x.open = to; e.currentTarget.textContent = to ? 'Fold all' : 'Unfold all' }, 'link'));
    const one = s.by && [...box.querySelectorAll('.hn')].find(x => x.dataset.by.toLowerCase() === s.by.toLowerCase());
    if (one) { one.classList.add('meant'); requestAnimationFrame(() => { box.scrollTop += one.getBoundingClientRect().top - box.getBoundingClientRect().top - 20 }) }
  })().catch(() => say('The discussion could not be loaded.'));
  return h('div', {class: 'stage-in'}, box, foot);
}

/* ---------- the document for the closed frame ---------- */
let three = null;
const asData = async u => { const r = await fetch(u); if (!r.ok) return ''; const b = await r.blob(); return new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b) }) };
async function whole(s, key) {
  let html = s.html;
  for (const m of new Set(html.match(/\b(figure|page|picture):\d+\b/g) || [])) { const [kind, n] = m.split(':'), d = await asData(src({kind, n: +n}, key)); html = html.replace(new RegExp(`(["'(])${m}(?=["')])`, 'g'), (_, q) => q + d) }
  if (/\bTHREE\b/.test(html)) three ||= await (await fetch('/lib/three.min.js')).text();
  const c = getComputedStyle(document.body), dark = c.colorScheme.includes('dark') && matchMedia('(prefers-color-scheme:dark)').matches, probe = document.body.appendChild(h('i', {hidden: true}));
  const vars = ['bg', 'ink', 'soft', 'rule', 'wash', 'acc', 'onacc'].map(k => { probe.style.setProperty('color', `var(--${k})`); return `--${k}:${getComputedStyle(probe).color}` }); probe.remove();
  const data = dark ? ['#7fb0ea', '#f0a35c', '#6cc79c', '#e98aa6', '#b49cf0', '#a7aeb8'] : ['#2f6fb7', '#c96f17', '#2c8a5b', '#b23f66', '#6d50b5', '#68717c'];
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>:root{color-scheme:${dark ? 'dark' : 'light'};${vars.join(';')};${data.map((x, n) => `--c${n + 1}:${x}`).join(';')}}
*{box-sizing:border-box}body{margin:0;padding:24px 28px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}h1,h2,h3{line-height:1.2;margin:0 0 12px}img,svg,canvas{max-width:100%}button,input,select{font:inherit}button{background:var(--bg);color:var(--ink);border:1px solid var(--soft);border-radius:4px;padding:6px 12px;cursor:pointer}a[data-source]{color:inherit;text-decoration:underline;text-underline-offset:3px;text-decoration-color:var(--acc);cursor:pointer}a[data-source]:hover{color:var(--acc)}table{border-collapse:collapse}td,th{padding:6px 12px;border-bottom:1px solid var(--rule);text-align:left}@media(max-width:500px){body{padding:14px 16px}}${s.id === 'exhibit' ? 'html{overflow:hidden}body{padding:2px 0!important;font-size:15px;display:flow-root}' : ''}</style>
<script>(${inside})(${s.id === 'poster' ? JSON.stringify({at: places.get(key) || 0, pages: !!s.pdf}) : s.id === 'exhibit' ? '{"high":true}' : 'null'})</script>${/\bTHREE\b/.test(html) ? `<script>${three}</script>` : ''}</head><body>${html}</body></html>`;
}
/* Runs inside the closed frame. */
function inside(poster) {
  const tell = x => parent.postMessage(x, '*'), get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, o) { return get.call(this, k, /webgl/.test(k) ? {...o, preserveDrawingBuffer: true} : o) };      // so that a picture of it can be taken
  addEventListener('error', e => tell({fault: String(e.message || 'something did not load')}));
  addEventListener('unhandledrejection', e => tell({fault: String(e.reason?.message || e.reason)}));
  document.addEventListener('click', e => { const x = e.target.closest('[data-source],[data-ask]'); if (!x) return; e.preventDefault(); tell(x.dataset.source ? {source: x.dataset.source} : {ask: x.dataset.ask}) });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('a[data-source]')) { e.preventDefault(); e.target.click() } });
  if (poster?.high) {      // says how high it is, also without the observer: outside the visible part the browser does not draw the frame, and then the observer says nothing
    const high = () => tell({high: document.body.getBoundingClientRect().height + 2});
    addEventListener('DOMContentLoaded', () => { high(); new ResizeObserver(high).observe(document.body) }); addEventListener('load', high);
  }
  else if (poster) {
    let wait = 0; addEventListener('scroll', () => { wait ||= setTimeout(() => { wait = 0; tell({at: scrollY}) }, 200) });
    addEventListener('DOMContentLoaded', () => {
      if (poster.pages) {      // a page that is only named becomes a way to it
        const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), found = []; while (all.nextNode()) { const n = all.currentNode; if (/\bpages? \d+/i.test(n.data) && !n.parentElement.closest('svg,script,style,button,summary,label,a,h1,h2')) found.push(n) }
        for (const n of found) n.replaceWith(...n.data.split(/(\bpages? \d+)/i).map((t, k) => { if (k % 2 === 0) return t; const a = document.createElement('a'); a.dataset.source = 'page:' + t.match(/\d+/)[0]; a.textContent = t; return a }));
      }
      for (const a of document.querySelectorAll('a[data-source]')) { a.tabIndex = 0; a.setAttribute('role', 'link'); a.title ||= 'Open it in the original' }
      if (poster.at) requestAnimationFrame(() => scrollTo(0, poster.at));
    });
  }
  window.ask = t => tell({ask: String(t)});
  window.css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  window.orbit = (cam, el, target) => {
    const t = target || new THREE.Vector3(), s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(t)), on = new Map(); let gap = 0;
    const put = () => { s.phi = Math.max(.05, Math.min(3.09, s.phi)); cam.position.setFromSpherical(s).add(t); cam.lookAt(t) }; put(); el.style.touchAction = 'none';
    el.addEventListener('pointerdown', e => { on.set(e.pointerId, e); el.setPointerCapture(e.pointerId); gap = 0 });
    el.addEventListener('pointermove', e => { const o = on.get(e.pointerId); if (!o) return; on.set(e.pointerId, e); if (on.size === 1) { s.theta -= (e.clientX - o.clientX) * .008; s.phi -= (e.clientY - o.clientY) * .008 } else { const [a, b] = [...on.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (gap) s.radius *= gap / d; gap = d } put() });
    for (const x of ['pointerup', 'pointercancel']) el.addEventListener(x, e => { on.delete(e.pointerId); gap = 0 });
    el.addEventListener('wheel', e => { e.preventDefault(); s.radius *= Math.exp(e.deltaY * .001); put() }, {passive: false});
  };
  addEventListener('message', async e => {
    if (e.source !== parent || !e.data?.look) return;
    const fields = [...document.querySelectorAll('input,select')].map(x => `${(x.labels?.[0]?.innerText || x.getAttribute('aria-label') || x.id || x.name || x.type).trim()}: ${/checkbox|radio/.test(x.type) ? x.checked : x.value}`), area = x => { const r = x.getBoundingClientRect(); return r.width * r.height };
    const big = [...document.querySelectorAll('canvas,svg')].filter(x => !x.parentElement.closest('svg')).sort((a, b) => area(b) - area(a))[0]; let picture = '';
    try {
      if (big?.tagName === 'CANVAS') picture = big.toDataURL('image/png');
      else if (big) {
        const r = big.getBoundingClientRect(), k = big.cloneNode(true), st = document.createElementNS('http://www.w3.org/2000/svg', 'style'), c = document.createElement('canvas'), i = new Image();
        st.textContent = [...document.querySelectorAll('style')].map(x => x.textContent).join('\n'); k.prepend(st); k.setAttribute('width', r.width); k.setAttribute('height', r.height); k.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(k)) });
        c.width = r.width * 1.5; c.height = r.height * 1.5; const g = c.getContext('2d'); g.fillStyle = css('--bg'); g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); picture = c.toDataURL('image/png');
      }
    } catch {}
    tell({look: {picture, text: (fields.length ? 'Settings: ' + fields.join('; ') + '\n' : '') + 'Text on it: ' + document.body.innerText.slice(0, 2500)}});
  });
}
