/* Remarks: click a place on the page, write what should be better (R-REM). */
/* @relation(R-REM-1, R-REM-2, R-REM-3, R-REM-4, R-REM-5, R-REM-6, R-REM-7, R-REM-8, scope=file) */
import {store, item, message, saveRemark, deleteRemark, remarksText, copy} from './store.js';
import {btn, h} from './parts.js';
import {where} from './main.js';
import * as w from './words.js';

const KINDS = ['improvement', 'problem', 'bad pick', 'missing source'], STATES = ['open', 'planned', 'done', 'declined'];
let on = false, pins = false, hint, marked;
export const picking = () => on;
const own = e => e.closest('#hint,.pin');

/* A short path that finds the element again: inside its item if it has one. */
function path(e) {
  const base = e.closest('[data-id]') || e.closest('#story,#head,#page,#foot') || document.body, out = [];
  for (let x = e; x && x !== base; x = x.parentElement) {
    const same = [...x.parentElement.children].filter(y => y.tagName === x.tagName), c = [...x.classList].filter(y => !['picked', 'cur', 'done', 'starred', 'queued', 'on'].includes(y))[0];
    out.unshift(x.tagName.toLowerCase() + (c ? '.' + c : '') + (same.length > 1 ? `:nth-of-type(${same.indexOf(x) + 1})` : ''));
  }
  return {base: base.dataset.id ? null : base.id ? '#' + base.id : 'body', path: out.join(' > ')};
}
export function startRemark() {
  if (on) return stop();
  on = true; document.body.classList.add('choosing');
  hint = h('div', {id: 'hint'}, h('span', {}, 'Click the place you want to remark on.'), btn('Cancel', stop, null, {title: 'Esc'}));
  (document.querySelector('#story') || document.body).append(hint);
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) addEventListener(t, block, true);
  addEventListener('click', choose, true); addEventListener('mouseover', hover, true); addEventListener('keydown', esc, true);
}
function stop() {
  on = false; document.body.classList.remove('choosing'); hint?.remove(); marked?.classList.remove('picked'); marked = null;
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) removeEventListener(t, block, true);
  removeEventListener('click', choose, true); removeEventListener('mouseover', hover, true); removeEventListener('keydown', esc, true);
}
const block = e => { e.preventDefault(); e.stopImmediatePropagation() };
const esc = e => { if (e.key === 'Escape') { block(e); stop() } };
const hover = e => { marked?.classList.remove('picked'); marked = own(e.target) ? null : e.target; marked?.classList.add('picked') };
function choose(e) {
  block(e);
  if (e.target.closest('#hint')) return stop();
  if (own(e.target)) return;
  const t = e.target, b = t.getBoundingClientRect(), i = item(t.closest('[data-id]')?.dataset.id), p = path(t), pc = (a, x, l) => Math.max(0, Math.min(100, Math.round((a - x) / (l || 1) * 100)));
  const place = {...where(), element: p.path || t.tagName.toLowerCase(), base: p.base, text: (t.innerText || t.alt || '').trim().slice(0, 160), x: pc(e.clientX, b.left, b.width), y: pc(e.clientY, b.top, b.height),
    width: innerWidth, height: innerHeight, zoom: devicePixelRatio, mode: matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light', in_story: !!t.closest('#story')};
  stop();
  form({place, item_key: i?.key || null, item_title: i?.title || ''});
}
function form(r) {
  const text = h('textarea', {rows: 5, maxlength: 5000, 'aria-label': 'Your remark', placeholder: 'What should be better?'}); text.value = r.text || '';
  const kinds = h('div', {class: 'kinds'}, KINDS.map(k => { const x = h('input', {type: 'radio', name: 'kind', value: k}); x.checked = k === (r.kind || 'improvement'); return h('label', {}, x, ' ' + k[0].toUpperCase() + k.slice(1)) }));
  const save = async () => {
    if (!text.value.trim()) return text.focus();
    const v = {text: text.value.trim(), kind: kinds.querySelector(':checked').value};
    try { await saveRemark(r.id ? v : {...v, place: r.place, item_key: r.item_key, item_title: r.item_title}, r.id); d.close(); message('Remark saved.') } catch (e) { message('Not saved: ' + e.message + '. Your text is still here.') }
  };
  const d = h('dialog', {id: 'remark-form'}, h('h2', {}, r.id ? 'Change remark' : 'New remark'), h('p', {class: 'quote'}, r.place.text || r.place.element), text, kinds, h('div', {class: 'btns'}, btn('Save', save, 'b main'), btn('Cancel', () => d.close(), 'b')));
  d.addEventListener('close', () => { const t = document.querySelector('#toast'); if (d.contains(t)) document.body.append(t); d.remove() });
  text.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() });
  document.body.append(d); d.showModal(); text.focus();
}
export function togglePins() { pins = !pins; drawPins(where()); message(pins ? 'Marks of open remarks are shown.' : 'Marks are hidden.') }
export function drawPins(at) {
  document.querySelectorAll('.pin').forEach(p => p.remove());
  if (!pins) return;
  for (const r of store.remarks.filter(r => r.state === 'open' && !r.place.in_story && r.place.view === at.view && r.place.page === at.page)) {
    let e = null;
    try { const base = r.item_key ? document.querySelector(`#page [data-id="${CSS.escape(r.item_key)}"]`) : document.querySelector(r.place.base || 'body'); e = base && (base.querySelector(':scope > ' + r.place.element) || (r.place.element.includes('>') ? null : base)) } catch {}
    if (!e) continue;   // the place is gone, the remark stays in the list
    const b = e.getBoundingClientRect(), p = btn(String(r.id), () => form(r), 'pin', {title: r.text.slice(0, 200), 'aria-label': `Remark ${r.id}`});
    p.style.setProperty('left', b.left + scrollX + b.width * r.place.x / 100 + 'px'); p.style.setProperty('top', b.top + scrollY + b.height * r.place.y / 100 + 'px');
    document.body.append(p);
  }
}
export function remarksPage(intro, end) {
  const l = store.remarks;
  return [intro('Remarks', 'Press r or “Remark”, click a place on any page and write what should be better.'),
    l.length ? [h('div', {class: 'btns'}, btn('Copy open remarks as text', async () => { if (await copy(await remarksText())) message('Copied. Paste it to the developer or the coding agent.') }, 'b main'), btn(pins ? 'Hide marks on the page' : 'Show marks on the page', () => { togglePins() }, 'b')),
      l.map(r => { const s = h('select', {'aria-label': 'State'}, STATES.map(x => h('option', {value: x}, x[0].toUpperCase() + x.slice(1)))); s.value = r.state; s.addEventListener('change', () => saveRemark({state: s.value}, r.id));
        return h('div', {class: 'remark'}, h('p', {}, r.text), h('div', {class: 'meta'}, [`Remark ${r.id}`, r.kind, r.place.page && `${r.place.page}, ${r.place.view} view`, r.item_title || (r.place.text || '').slice(0, 60), w.when(r.created_at), 'version ' + r.app_version, r.done_version && 'done in ' + r.done_version].filter(Boolean).join(' · ')),
          h('div', {class: 'acts'}, h('span', {}, s), btn('Edit', () => form(r)), btn('Delete', async () => { if (confirm('Delete this remark?')) await deleteRemark(r.id) }))) })]
      : end('No remarks yet', 'The first one takes ten seconds.', btn('Write a remark', startRemark, 'b main'))];
}
