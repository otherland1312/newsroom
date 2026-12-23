/* The chat window (R-ASK-8): a bubble that opens to a window. It stays while the page behind it changes. */
import {h, btn} from './parts.js';
import {askPanel, onOpenItem} from './ask.js';
import {store as data, askItem, loadTalk, talks} from './store.js';

const IDEAS = ['What is new about agents this week?', 'I have 20 minutes. What do I read?', 'What does everybody talk about, and is it important?', 'Which items disagree with each other?'];
const root = document.querySelector('#chat'), store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch {} };
let env, open = false, large = store('chat-large') === '1', about = null, selected = null, room = null, day = '', docked = false, before = {open: false, about: null};      // about: null is the whole newsroom, or an item
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s };
const ICON = {talk: 'M4 4h16v12H10l-5 4v-4H4z', close: 'M6 6l12 12M18 6L6 18', large: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7', small: 'M20 10h-6V4M14 10l6-6M4 14h6v6M10 14l-6 6'};

const bubble = btn(svg(ICON.talk), () => toggleChat(), 'bubble', {id: 'chat-bubble', 'aria-label': 'Chat with the newsroom', 'aria-expanded': 'false', title: 'Chat (t)'});
const tabs = h('div', {class: 'chat-tabs', role: 'group', 'aria-label': 'Talk about'}), size = btn('', () => { large = !large; store('chat-large', large ? '1' : '0'); draw() }, 'icon'), body = h('div', {class: 'chat-body'});
const box = h('section', {class: 'chat-box', role: 'dialog', 'aria-label': 'Chat', hidden: true}, h('header', {}, tabs, size, btn(svg(ICON.close), () => toggleChat(false), 'icon', {'aria-label': 'Close the chat', title: 'Close (Esc)'})), body);
root.append(box, bubble);

function draw() {
  box.hidden = !open; root.className = docked ? 'open docked' : open ? large ? 'open large' : 'open' : '';
  bubble.setAttribute('aria-expanded', String(open));
  if (!open) return body.replaceChildren();      // what is typed stays in the panel
  size.replaceChildren(svg(large ? ICON.small : ICON.large)); size.setAttribute('aria-label', large ? 'Make the chat smaller' : 'Make the chat larger'); size.title = size.getAttribute('aria-label');
  const other = selected && selected.key !== about?.key ? selected : null, tab = (label, on, f, title) => btn(label, f, on ? 'on' : null, {'aria-pressed': String(on), title});
  const inRoom = room && about?.key === room.key;
  tabs.replaceChildren(...[room && tab('Room: ' + room.title, inRoom, () => talkAbout(room), room.title), tab('Newsroom', !about, () => talkAbout(null)), about && !inRoom && tab(about.title, true, () => {}, about.title), other && tab(about || room ? 'Selected item' : 'Selected: ' + other.title, false, () => talkAbout(other), other.title)].filter(Boolean));
  day = env.day();
  const panel = inRoom ? askPanel({key: room.key}, 'Give me an overview', room.questions, 'chat') : about ? askPanel({key: about.key}, 'Summarise', undefined, 'chat') : askPanel({key: 'news:' + day}, 'What should I read first today?', IDEAS, 'chat');
  if (body.firstChild !== panel) { body.replaceChildren(panel); const t = panel.querySelector('.talk'); t.scrollTop = t.scrollHeight }
}
function talkAbout(i) { about = i; draw(); focus() }
const focus = () => { if (!matchMedia('(pointer:coarse)').matches) body.querySelector('textarea')?.focus({preventScroll: true}) };
export const chatOpen = () => open, isDocked = () => docked, chatKey = () => about ? about.key : 'news:' + env.day();
/* In the large window of an item the chat stands at its side. i: talk about this item. Without it the conversation stays the same. */
export function dockChat(d, i) {
  if (!docked) { before = {open, about}; docked = open = true; d.append(root); d.classList.add('with-chat'); body.replaceChildren() }
  if (i) about = i;
  draw(); focus();
}
export function undockChat(stay = before.open) {
  if (!docked) return;
  docked = false; open = stay; about = before.about; root.closest('dialog')?.classList.remove('with-chat'); document.body.append(root); body.replaceChildren(); draw();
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
  about = room; toggleChat(true);
  if (!question) return;
  const key = room.key;
  if (talks.get(key)?.connected === undefined) await loadTalk(key);
  if (talks.get(key)?.connected) askItem(key, question);
}
/* The page tells which item is selected, after each drawing. */
export function chatKeys(i) {
  data.selected = i?.key || null;
  if (docked && about && i && about.key !== i.key && about.key !== room?.key) { about = selected = i; return draw() }
  const r = env?.room() || null;
  if (r?.key !== room?.key || String(r?.questions) !== String(room?.questions)) { if (r?.key !== room?.key) about = r; room = r; selected = i || null; if (open) draw(); return }
  if (i?.key === selected?.key && day === env?.day()) return; selected = i || null; if (open) draw() }
export function setUpChat(e) {
  env = e;
  onOpenItem(i => { if (!docked && matchMedia('(max-width:640px)').matches) toggleChat(false); env.open(i) });
  root.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !docked) { ev.stopPropagation(); toggleChat(false) } });
  let began = null;
  addEventListener('pointerdown', ev => { began = ev.target });
  addEventListener('click', ev => { if (open && began?.isConnected && !root.contains(began) && !root.contains(ev.target) && ev.target.isConnected && !ev.target.closest('dialog,#toast,#bar,[data-id] button,[data-id] a')) toggleChat(false) }, true);
}
