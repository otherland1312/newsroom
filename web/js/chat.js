/* The chat window (R-ASK-8): a bubble that opens to a window. It stays while the page behind it changes. */
/* @relation(R-ASK-8, R-ASK-9, R-ASK-15, R-ROOM-7, scope=file) */
import {h, btn} from './parts.js';
import {askPanel, onOpenItem, scrollBack} from './ask.js';
import {store as data, askItem, loadTalk, talks} from './store.js';

const IDEAS = ['What is new about agents this week?', 'I have 20 minutes. What do I read?', 'What does everybody talk about, and is it important?', 'Which items disagree with each other?'];
const root = document.querySelector('#chat'), store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch {} };
let env, open = false, large = store('chat-large') === '1', home = null, side = null, room = null, day = '', docked = false, waits = false, still = false;      // home: null is the whole newsroom, or the room that is open. side: the item that the chat stands beside
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s };
const ICON = {talk: 'M4 4h16v12H10l-5 4v-4H4z', close: 'M6 6l12 12M18 6L6 18', large: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', small: 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6'};

const bubble = btn(svg(ICON.talk), () => toggleChat(), 'bubble', {id: 'chat-bubble', 'aria-label': 'Chat with the newsroom', 'aria-expanded': 'false', title: 'Chat (t)'});
const tabs = h('div', {class: 'chat-tabs', role: 'group', 'aria-label': 'Talk about'}), size = btn('', () => { large = !large; store('chat-large', large ? '1' : '0'); draw() }, 'icon'), body = h('div', {class: 'chat-body'});
const box = h('section', {class: 'chat-box', role: 'dialog', 'aria-label': 'Chat', hidden: true}, h('header', {}, tabs, size, btn(svg(ICON.close), () => toggleChat(false), 'icon', {'aria-label': 'Close the chat', title: 'Close (Esc)'})), body);

/* The line between an item and its chat: the reader moves it. Wide windows (side by side) and narrow ones (one above the other) keep a size each, on this device. */
const line = h('div', {class: 'split', role: 'separator', tabindex: '0', 'aria-label': 'Size of the chat', 'aria-valuemin': '0', 'aria-valuemax': '100', title: 'Drag to change the size. Double-click for the usual size.'});
const way = () => matchMedia('(max-width:1000px)').matches ? 'high' : 'wide', LEAST = {wide: 320, high: 170};      // so much stays for each of the two, in pixels
const share = () => +store('chat-' + way()) || 0;      // of the window, in percent. 0: the usual size
function setShare(x) {
  const d = root.closest('dialog'); if (!d) return;
  const least = LEAST[way()] / (way() === 'wide' ? d.clientWidth : d.clientHeight) * 100;
  store('chat-' + way(), x ? Math.max(least, Math.min(100 - least, x)).toFixed(1) : '0'); fitShare();
}
function fitShare() {
  const x = share(), wide = way() === 'wide'; root.classList.toggle('sized', docked && x > 0); root.style.setProperty('--share', x + '%'); line.setAttribute('aria-orientation', wide ? 'vertical' : 'horizontal');
  const d = docked && root.closest('dialog'); if (d) line.setAttribute('aria-valuenow', Math.round((wide ? root.offsetWidth / d.clientWidth : root.offsetHeight / d.clientHeight) * 100));
}
export const chatWidth = () => root.offsetWidth;
{
  let from = null;
  line.addEventListener('pointerdown', ev => { if (ev.button) return; ev.preventDefault(); const r = root.getBoundingClientRect(); from = way() === 'wide' ? ev.clientX - r.left : ev.clientY - r.top; line.setPointerCapture(ev.pointerId); root.closest('dialog').classList.add('moving') });
  line.addEventListener('pointermove', ev => { if (from === null) return; const r = root.closest('dialog').getBoundingClientRect(); setShare(way() === 'wide' ? (r.right - ev.clientX + from) / r.width * 100 : (r.bottom - ev.clientY + from) / r.height * 100) });
  for (const x of ['pointerup', 'pointercancel', 'lostpointercapture']) line.addEventListener(x, () => { if (from === null) return; from = null; root.closest('dialog')?.classList.remove('moving'); env.sized() });
  line.addEventListener('dblclick', () => { setShare(0); env.sized() });
  line.addEventListener('keydown', ev => {
    const wide = way() === 'wide', by = {[wide ? 'ArrowLeft' : 'ArrowUp']: 4, [wide ? 'ArrowRight' : 'ArrowDown']: -4, Home: -100, End: 100}[ev.key]; if (!by && ev.key !== 'Enter') return;
    ev.preventDefault(); ev.stopPropagation(); setShare(by ? Math.max(1, +line.getAttribute('aria-valuenow') + by) : 0); env.sized();
  });
  addEventListener('resize', () => { if (docked) fitShare() });
}
root.append(line, box, bubble);

function draw() {
  box.hidden = !open; root.className = docked ? still ? 'open docked still' : 'open docked' : open ? large ? 'open large' : 'open' : '';
  bubble.setAttribute('aria-expanded', String(open)); document.querySelector('#story')?.classList.toggle('still', docked && still);
  if (!open) return body.replaceChildren();      // what is typed stays in the panel
  fitShare();
  size.replaceChildren(svg(large ? ICON.small : ICON.large)); size.setAttribute('aria-label', large ? 'Make the chat smaller' : 'Make the chat larger'); size.title = size.getAttribute('aria-label');
  const tab = (label, on, f) => btn(label, f, on ? 'on' : null, {'aria-pressed': String(on), title: label});
  tabs.replaceChildren(...docked ? [h('h2', {class: 'on', tabindex: '-1', title: side.title}, side.title)] : room ? [tab('Room: ' + room.title, home === room, () => talkAbout(room)), tab('Newsroom', !home, () => talkAbout(null))] : [h('h2', {class: 'on', tabindex: '-1'}, 'Newsroom')]);
  day = env.day();
  const panel = docked ? askPanel(side, 'Summarise', undefined, 'chat') : home ? askPanel({key: home.key}, 'Give me an overview', home.questions, 'chat') : askPanel({key: 'news:' + day}, 'What should I read first today?', IDEAS, 'chat');
  if (body.firstChild !== panel) { body.replaceChildren(panel); scrollBack(panel) }
}
function talkAbout(r) { home = r; draw(); focus() }
const focus = () => { if (!matchMedia('(pointer:coarse)').matches) body.querySelector('textarea')?.focus({preventScroll: true}) };
export const chatOpen = () => open, isDocked = () => docked, chatKey = () => docked ? side.key : home ? home.key : 'news:' + env.day();
/* Beside an open item stands the talk about this item, and only that. The talk about the newsroom waits, and is there again when the item is closed. */
/* quiet: it comes with the item. The keyboard stays free, and on a narrow screen there is only the field, until the reader uses it. */
export function dockChat(d, i, quiet) {
  side = i; still = !!quiet && matchMedia('(max-width:1000px)').matches;
  if (!docked) { waits ||= open; docked = open = true; d.append(root); d.classList.add('with-chat'); body.replaceChildren() }
  draw(); if (!quiet) focus();
}
/* closed: the item is closed too, not only the talk about it. */
export function undockChat(closed = true) {
  if (docked) { docked = open = false; root.closest('dialog')?.classList.remove('with-chat'); document.body.append(root); body.replaceChildren() }
  if (closed) { open ||= waits; waits = false }
  draw();
}
export function toggleChat(to = !open) {
  if (docked) { undockChat(false); return env.undocked() }
  if (to && !env.day()) return;
  open = to; draw();
  if (open) focus(); else if (root.contains(document.activeElement)) bubble.focus({preventScroll: true});
}
/* From a room: open the chat about it, and ask at once when there is a question. */
export async function talkInRoom(question) {
  if (!room) return;
  home = room; toggleChat(true);
  if (!question) return;
  const key = room.key;
  if (talks.get(key)?.connected === undefined) await loadTalk(key);
  if (talks.get(key)?.connected) askItem(key, question);
}
/* The page tells which item is selected, after each drawing. */
export function chatKeys(i) {
  data.selected = i?.key || null;
  if (docked && i && side.key !== i.key) { side = i; return draw() }
  const r = env?.room() || null;
  if (r?.key !== room?.key || String(r?.questions) !== String(room?.questions)) { if (r?.key !== room?.key || home) home = r; room = r; if (open) draw(); return }
  if (open && day !== env?.day()) draw();
}
export function setUpChat(e) {
  env = e;
  onOpenItem(i => {
    const phone = open && !docked && matchMedia('(max-width:640px)').matches;      // there the chat covers the page: it makes room, and comes back
    if (phone) toggleChat(false);
    env.open(i);
    if (phone) waits = !!document.querySelector('#story')?.open;
  });
  for (const x of ['focusin', 'click']) root.addEventListener(x, ev => { if (still && ev.target.closest('.askrow')) { still = false; draw(); env.undocked() } });
  root.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !docked) { ev.stopPropagation(); toggleChat(false) } });
  let began = null;
  addEventListener('pointerdown', ev => { began = ev.target });
  addEventListener('click', ev => { if (open && began?.isConnected && !root.contains(began) && !root.contains(ev.target) && ev.target.isConnected && !ev.target.closest('dialog,#toast,[data-id],button,a,input,select,label')) toggleChat(false) }, true);
}
