/* Summary of an item and questions about it (R-ASK). The panel stays the same element while the page is drawn again, so that typing is not disturbed. */
import {S, byMark, askItem, forgetTalk, loadTalk, message, onTalk, talks} from './store.js';
import {btn, ext, h} from './parts.js';

const panels = new Map(), IDEAS = ['Explain it in simpler words.', 'How strong is the evidence?', 'What is really new here?', 'What could I use from this?'];
const wanted = new Set();
const money = d => d < .01 ? 'less than 1 cent' : d < 1 ? Math.round(d * 100) + ' cents' : '$' + d.toFixed(2);

/* place: the same conversation can be on the page and in the chat window. */
export function askPanel(i, first = 'Summarise', ideas = IDEAS, place = 'page') {
  const id = place + ' ' + i.key;
  let p = panels.get(id);
  if (!p) {
    const input = h('textarea', {rows: 1, maxlength: 8000, placeholder: i.key.startsWith('news:') ? 'Ask about anything in the newsroom' : i.key.startsWith('room:') ? 'Ask about this topic' : 'Ask a question about this', 'aria-label': 'Question'});
    const send = () => { const t = input.value.trim(), x = talks.get(i.key); if (!t || !x || x.live || !x.connected) return; input.value = ''; p.up = false; grow(); askItem(i.key, t) };
    const grow = () => { input.style.setProperty('height', 'auto'); input.style.setProperty('height', input.scrollHeight + 2 + 'px') };
    input.addEventListener('input', grow);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } });
    const talk = h('div', {class: 'talk', 'aria-live': 'polite'}), foot = h('div', {class: 'ask-foot'});
    p = {el: h('section', {class: 'ask', 'aria-label': 'Summary and questions'}, talk, h('div', {class: 'askrow'}, input, btn('Ask', send, 'b')), foot), talk, foot, input, i, first, ideas, row: null};
    p.row = p.el.querySelector('.askrow');
    p.talk.addEventListener('scroll', () => { p.up = p.talk.scrollHeight - p.talk.scrollTop - p.talk.clientHeight > 60 });
    panels.set(id, p);
    loadTalk(i.key);
  }
  p.ideas = ideas;
  if (document.activeElement === p.input) { const [a, b] = [p.input.selectionStart, p.input.selectionEnd]; queueMicrotask(() => { if (p.el.isConnected) { p.input.focus({preventScroll: true}); p.input.setSelectionRange(a, b) } }) }
  draw(p);
  return p.el;
}
onTalk(key => {
  const t = talks.get(key), ps = ['page', 'chat'].map(x => panels.get(x + ' ' + key)).filter(Boolean);
  if (!ps.length) return;
  if (wanted.has(key) && t.connected !== undefined) { wanted.delete(key); if (t.connected && !t.messages.length) return askItem(key, '') }
  const p = ps.find(x => x.el.isConnected) || ps[0];
  if (t.unsent && !p.input.value) { p.input.value = t.unsent; t.unsent = '' }
  ps.forEach(draw);
});
/* Marks such as [[a1b2c3d4]] become links to items. */
let openItem = () => {};
export const onOpenItem = f => { openItem = f };
function withLinks(text) {
  return text.split(/\s?\[\[([0-9a-f]{8}|[0-9a-f]{5})\]\]/).map((x, n, all) => {
    if (n % 2 === 0) return x.replace(/\s?\[\[[0-9a-f]{0,8}\]?$/, '');      // a mark that is still arriving
    const i = byMark(x);
    const before = i && all[n - 1].slice(-160).toLowerCase(), named = i && (i.title.toLowerCase().match(/[\p{L}\d]{4,}/gu) || []).some(t => before.includes(t));      // a mark alone gets the title as its text
    return i ? btn(!named ? i.title.split(/\s+/).slice(0, 5).join(' ') : S(i.key).done ? 'open, done' : 'open', () => openItem(i), 'ref', {title: i.title, 'aria-label': 'Open: ' + i.title}) : '';
  });
}

function answer(parts, read) {
  const out = h('div', {class: 'answer'});
  let n = 0;
  for (const x of parts) {
    out.append(...withLinks(x.text));
    for (const q of x.quotes) {
      const b = btn(String(++n), () => {
        const open = b.nextElementSibling?.classList.contains('proof');
        if (open) b.nextElementSibling.remove();
        else b.after(h('span', {class: 'proof'}, '“' + q.text + '”', h('span', {class: 'meta'}, [q.page && 'Page ' + q.page, read.length > 1 && read[q.source]?.title].filter(Boolean).join(', '))));
        b.setAttribute('aria-expanded', String(!open));
      }, 'cite', {'aria-label': `Quote ${n}`, 'aria-expanded': 'false'});
      out.append(b);
    }
  }
  return out;
}
const drawn = new WeakMap();
function draw(p) {
  const t = talks.get(p.i.key), key = p.i.key;
  if (drawn.get(p) === t && !t?.live && t?.shown === t?.error) return;      // nothing new: open quotes stay open
  drawn.set(p, t); if (t) queueMicrotask(() => { t.shown = t.error });
  if (!t) { p.talk.replaceChildren(); p.foot.replaceChildren(h('span', {class: 'meta'}, 'Loading…')); return }
  p.el.classList.toggle('off', t.connected === false);
  p.row.hidden = t.connected === false;
  if (t.connected === false) { p.talk.replaceChildren(); p.foot.replaceChildren(h('span', {class: 'meta'}, 'Summaries and questions: Claude is not connected yet. The key or token is entered once on the server.')); return }
  const all = [...t.messages.map(m => m.role === 'reader' ? h('p', {class: 'question'}, m.parts[0].text) : [answer(m.parts, t.read), h('p', {class: 'meta'}, [m.stopped, m.cost > 0 && 'Cost: ' + money(m.cost)].filter(Boolean).join(' '))]),
    t.live && [h('p', {class: 'question'}, t.live.question), t.live.parts.length > 0 && answer(t.live.parts, t.read), t.live.state && h('p', {class: 'meta working'}, t.live.state + '…')]];
  p.talk.replaceChildren(...all.flat(3).filter(Boolean));
  if (!p.up) p.talk.scrollTop = p.talk.scrollHeight;
  const said = new Set(t.messages.map(m => m.parts[0].text));
  p.foot.replaceChildren(...[
    t.error && h('p', {class: 'neg', role: 'alert'}, t.error),
    !t.live && h('div', {class: 'ideas'}, !t.messages.length ? btn(p.first, () => askItem(key, ''), 'b main') : null, p.ideas.filter(x => !said.has(x)).map(x => btn(x, () => askItem(key, x), 'idea'))),
    key.startsWith('room:') && t.read.length > 1 && h('p', {class: 'meta'}, `Claude has read the list of sources, and ${t.read.length - 1} of them in full.`),
    t.read.length > 0 && !/^(news|room):/.test(key) && h('p', {class: 'meta'}, 'Claude has read: ', t.read.flatMap((r, n) => [n ? ', ' : '', r.url ? ext(r.kind === 'pdf' ? 'the PDF with its figures' : r.title, r.url) : r.title, r.note && ` (${r.note})`]).filter(Boolean)),
    t.messages.length > 0 && !t.live && h('p', {class: 'meta'}, t.plan ? 'Uses your Claude plan. ' + (t.used ? `${t.used.percent}% of its limit for ${t.used.window === 'week' ? 'the week' : 'these 5 hours'} is used. ` : '') : `This month: ${money(t.spent)} of $${t.limit}. `, btn('Delete this conversation', async () => { if (confirm('Delete this conversation?')) try { await forgetTalk(key) } catch { message('Not deleted: the server does not answer.') } }, 'link')),
  ].filter(Boolean));
}
/* From a list: one click gives the summary. If there is a conversation already, it is shown. */
export function wantSummary(i) { const t = talks.get(i.key); if (t?.connected && !t.messages.length && !t.live) askItem(i.key, ''); else if (!t || t.connected === undefined) wanted.add(i.key); show(i) }
export function focusQuestion(i) { const p = panels.get('page ' + i.key); show(i); p?.input.focus({preventScroll: true}) }
const show = i => setTimeout(() => panels.get('page ' + i.key)?.el.scrollIntoView({block: 'nearest'}), 0);
