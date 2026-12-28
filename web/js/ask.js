/* Summary of an item and questions about it (R-ASK). The panel stays the same element while the page is drawn again, so that typing is not disturbed. */
/* Requirements: R-ASK-1, R-ASK-2, R-ASK-4, R-ASK-5, R-ASK-6, R-IDEA-1 */
import {API, S, store, addIdea, byMark, changeIdea, loadIdeas, askItem, forgetTalk, loadTalk, message, named, onTalk, talks} from './store.js';
import {btn, ext, h} from './parts.js';
import {cut, fromFile, linked} from './stage.js';
import {microphone} from './mic.js';

const panels = new Map(), IDEAS = ['Explain it in simpler words.', 'How strong is the evidence?', 'What is really new here?', 'What could I use from this?', 'Show me how it works.'];
const money = d => d < .01 ? 'less than 1 cent' : d < 1 ? Math.round(d * 100) + ' cents' : '$' + d.toFixed(2);

/* place: the same conversation can be on the page and in the chat window. */
/* After it was away: at the place where the reader was. */
export const scrollBack = box => { for (const p of panels.values()) if (p.el === box) p.talk.scrollTop = p.up ? p.at : p.talk.scrollHeight };
export function askPanel(i, first = 'Summarise', ideas = IDEAS, place = 'page') {
  const id = place + ' ' + i.key;
  let p = panels.get(id);
  if (!p) {
    const input = h('textarea', {rows: 1, maxlength: 8000, placeholder: i.key.startsWith('news:') ? 'Ask about the news' : i.key.startsWith('room:') ? 'Ask about this topic' : 'Ask a question about this', 'aria-label': 'Question'});
    const send = () => { const speaking = p.mic.finish(); if (speaking) return speaking.then(() => { if (input.value.trim()) send() }); const t = input.value.trim(), x = talks.get(i.key); if (!t && !p.shown.length || !x || x.live || !x.connected) return; input.value = ''; p.up = false; grow(); const s = p.shown.splice(0); drawShown(p); askItem(i.key, t, s) };
    const grow = () => { input.style.setProperty('height', 'auto'); input.style.setProperty('height', input.scrollHeight + 2 + 'px') };
    input.addEventListener('input', grow);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } });
    const mic = microphone(input, i.key);
    const file = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true}), things = h('ul', {class: 'things', hidden: true});
    const take = async l => { for (const f of [...l].filter(f => f.type.startsWith('image/'))) try { giveClaude(i.key, await fromFile(f)) } catch { message('This picture cannot be read.') } };
    file.addEventListener('change', () => { take(file.files); file.value = '' });
    if (place === 'chat') input.addEventListener('paste', e => { if ([...e.clipboardData.files].some(f => f.type.startsWith('image/'))) { e.preventDefault(); take(e.clipboardData.files) } });
    const talk = h('div', {class: 'talk', 'aria-live': 'polite'}), foot = h('div', {class: 'ask-foot', 'aria-live': 'off'}), end = place === 'chat' ? [foot] : [];      // in the chat window suggestions and small print stand at the end of the talk and scroll with it
    p = {id, el: h('section', {class: 'ask', 'aria-label': 'Summary and questions'}, talk, h('div', {class: 'askrow'}, things, place === 'chat' ? btn('+', () => file.click(), 'b add', {'aria-label': named('Show Claude a picture'), title: named('Show Claude a picture. You can also paste or drop one.')}) : null, input, mic.button, btn('Ask', send, 'b'), file, mic.note), place === 'chat' ? null : foot), end, things, mic, shown: [], talk, foot, input, i, first, ideas, row: null};
    p.row = p.el.querySelector('.askrow');
    if (place === 'chat') { p.el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }); p.el.addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files) }) }
    p.talk.addEventListener('scroll', () => { if (!p.talk.clientHeight) return; p.at = p.talk.scrollTop; p.up = p.talk.scrollHeight - p.talk.scrollTop - p.talk.clientHeight > 60 });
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
  const p = ps.find(x => x.el.isConnected) || ps[0];
  if (t.unsent && !p.input.value) { p.input.value = t.unsent; t.unsent = '' }
  if (t.unshown?.length && p.id.startsWith('chat')) { p.shown.push(...t.unshown.splice(0)); drawShown(p) }
  ps.forEach(draw); stage.news(key);
});
/* Marks such as [[a1b2c3d4]] become links to items. */
let openItem = () => {};
export const onOpenItem = f => { openItem = f };
function withLinks(text) {
  return text.split(/\s?\[\[([0-9a-f]{8}|[0-9a-f]{5})\]\]/).map((x, n, all) => {
    if (n % 2 === 0) return linked(x.replace(/\s?\[\[[0-9a-f]{0,8}\]?$/, ''), true);      // a mark that is still arriving
    const i = byMark(x);
    const before = i && all[n - 1].slice(-160).toLowerCase(), named = i && (i.title.toLowerCase().match(/[\p{L}\d]{4,}/gu) || []).some(t => before.includes(t));      // a mark alone gets the title as its text
    return i ? btn(!named ? i.title.split(/\s+/).slice(0, 5).join(' ') : S(i.key).done ? 'open, done' : 'open', () => openItem(i), 'ref', {title: i.title, 'aria-label': 'Open: ' + i.title}) : '';
  }).flat();
}

/* An answer: text with links and quotes. What belongs on the stage becomes a button. count: how many things came before. */
function answer(parts, read, key, count) {
  const out = h('div', {class: 'answer'}), quotes = [];
  const text = parts.map(x => x.text + x.quotes.map(q => `\uE000${quotes.push(q)}\uE001`).join('')).join('');
  for (const x of cut(text, count.n)) {
    if (x.show) { count.n++; out.append(btn(x.show.whole ? x.show.title : `Making “${x.show.title}”…`, () => stage.open(key, x.show.id), 'shown', {title: 'Show it on the stage'})); continue }
    if (x.poster) { out.append(h('span', {class: 'shown', role: 'status'}, x.poster.again ? 'The poster is being made anew' : x.poster.whole ? 'Changed the poster' : 'Changing the poster…')); continue }
    if (x.idea) { out.append(ideaCard(x.idea, key)); continue }
    x.text.split(/\uE000(\d+)\uE001/).forEach((t, k) => {
      if (k % 2 === 0) return out.append(...withLinks(t));
      const q = quotes[t - 1], b = btn(t, () => {
        const open = b.nextElementSibling?.classList.contains('proof');
        if (open) b.nextElementSibling.remove();
        else b.after(h('span', {class: 'proof'}, '“' + q.text + '”', q.url ? h('span', {class: 'meta'}, ext(q.title, q.url)) : h('span', {class: 'meta'}, [q.page && 'Page ' + q.page, read.length > 1 && read[q.source]?.title].filter(Boolean).join(', '))));
        b.setAttribute('aria-expanded', String(!open));
      }, 'cite', {'aria-label': `Quote ${t}`, 'aria-expanded': 'false'});
      out.append(b);
    });
  }
  return inBlocks(out);
}
/* Paragraphs and lists of an answer. The words, links and quotes stay the same nodes. */
function inBlocks(from) {
  const out = h('div', {class: 'answer'}); let box = null, list = null;
  const begin = item => { if (item) { list ||= out.appendChild(h('ul')); box = list.appendChild(h('li')) } else { list = null; box = out.appendChild(h('p')) } };
  for (const n of [...from.childNodes]) {
    if (n.nodeType !== 3) { if (n.matches('.shown,.idea-in')) { box = list = null; out.append(n) } else { if (!box) begin(false); box.append(n) } continue }
    n.data.split(/(\n+)/).forEach((t, k) => {
      if (k % 2) { box = null; return }
      if (!t || !box && !t.trim()) return;
      if (!box) { const item = /^\s*[-•] /.test(t); begin(item); t = t.replace(item ? /^\s*[-•] / : /^\s+/, ''); const lead = !item && /^\p{Lu}[^.:!?]{2,30}:(?=\s|$)/u.exec(t)?.[0]; if (lead) { box.append(h('strong', {}, lead)); t = t.slice(lead.length) } }
      box.append(t);
    });
  }
  return out;
}
/* An idea in an answer (R-IDEA-1). Only the reader saves it. */
let showIdea = () => {};
export const onOpenIdea = f => { showIdea = f };
const saved = new Map();
function ideaCard(x, key) {
  const body = x.body.replace(/\[\[([0-9a-f]{8}|[0-9a-f]{5})\]\]/g, (all, m) => { const i = byMark(m); return i?.url ? `(${i.url})` : '' }), id = key + '\n' + x.title + '\n' + body;
  const before = () => store.ideas?.find(i => i.from_key === key && i.title === x.title), have = () => before()?.body === body ? before().id : store.ideas?.some(i => i.id === saved.get(id)) ? saved.get(id) : null;
  const b = btn('', async () => {
    if (have()) return showIdea(have());
    const old = before()?.state === 'draft' && before();
    if (old && !confirm('A draft with this name is saved already. Replace its text?')) return;
    b.disabled = true;
    try { old ? await changeIdea(old.id, {body}) : saved.set(id, (await addIdea({title: x.title, body, key})).id); message(old ? 'The draft has the new text.' : 'Saved as a draft on the page Ideas.') } catch (e) { message(e.message || 'Not saved: the server does not answer.') }
    b.disabled = false; name();
  }, 'b'), name = () => { b.textContent = have() ? 'Open in Ideas' : before()?.state === 'draft' ? 'Replace the saved draft' : 'Save this idea' };
  name(); if (x.whole && !store.ideas) loadIdeas().then(name);
  return h('div', {class: 'idea-in'}, h('p', {class: 'meta'}, 'Idea'), h('b', {}, x.title), h('div', {class: 'idea-text'}, body.split(/^#+ +(.*)$\n?/m).map((t, n) => n % 2 ? h('h4', {}, t) : linked(t.trim(), false))), x.whole ? b : h('p', {class: 'meta working'}, 'Writing…'));
}
/* ---------- the stage ---------- */
let stage = {open: () => {}, news: () => {}};
export const onStageNews = s => { stage = s };
/* Everything that was shown in a conversation, by both, in order. */
export function showsOf(key) {
  const t = talks.get(key), out = []; let n = 0;
  if (!t) return out;
  for (const m of [...t.messages, ...(t.live ? [{role: 'model', parts: t.live.parts, live: true}] : [])]) {
    if (m.role === 'reader') for (const x of m.parts[0].shown || []) x.id && out.push({id: 'p' + x.id, kind: 'picture', n: x.id, title: x.label, whole: true, mine: true});
    if (m.role === 'model') for (const x of cut(m.parts.map(p => p.text).join(''), n)) if (x.show) { n++; out.push({...x.show, live: !!m.live}) }
  }
  return out;
}
/* The reader puts something next to the question. */
export function giveClaude(key, thing) {
  const p = panels.get('chat ' + key); if (!p) return;
  if (p.shown.length >= 4) return message('Four things at a time. Send these first.');
  p.shown.push(thing); drawShown(p); p.input.focus({preventScroll: true});
}
export function prepareQuestion(key, text) { const p = panels.get('chat ' + key); if (p) { p.input.value = text; p.input.dispatchEvent(new Event('input')); p.input.focus({preventScroll: true}) } }
const thumb = x => x.url || x.id ? h('img', {src: x.url || `${API}/shown/${x.id}`, alt: x.label}) : h('span', {}, x.text.slice(0, 90) + (x.text.length > 90 ? '…' : ''));
function drawShown(p) {
  p.things.hidden = !p.shown.length;
  p.things.replaceChildren(...p.shown.map(x => h('li', {title: x.label}, thumb(x), btn('×', () => { p.shown.splice(p.shown.indexOf(x), 1); drawShown(p) }, null, {'aria-label': 'Do not show: ' + x.label}))));
}
const said = (text, shown, key) => h('div', {class: 'question'}, shown?.length ? h('span', {class: 'given'}, shown.map(x => x.id ? btn(thumb(x), () => stage.open(key, 'p' + x.id), null, {title: x.label}) : thumb(x))) : null, text);
const drawn = new WeakMap();
function draw(p) {
  const t = talks.get(p.i.key), key = p.i.key;
  if (drawn.get(p) === t && !t?.live && t?.shown === t?.error) return;      // nothing new: open quotes stay open
  drawn.set(p, t); if (t) queueMicrotask(() => { t.shown = t.error });
  if (!t) { p.talk.replaceChildren(...p.end); p.foot.replaceChildren(h('span', {class: 'meta'}, 'Loading…')); return }
  p.el.classList.toggle('off', t.connected === false);
  p.row.hidden = t.connected === false; p.mic.button.hidden = !t.ears;
  if (t.connected === false) { p.talk.replaceChildren(...p.end); p.foot.replaceChildren(h('span', {class: 'meta'}, 'Summaries and questions: no model is connected yet. It is set once on the server.')); return }
  const count = {n: 0}, all = [...t.messages.map(m => m.role === 'reader' ? said(m.parts[0].text, m.parts[0].shown, key) : [answer(m.parts, t.read, key, count), h('p', {class: 'meta'}, [m.stopped, m.cost > 0 && 'Cost: ' + money(m.cost)].filter(Boolean).join(' '))]),
    t.live && [said(t.live.question, t.live.shown, key), t.live.parts.length > 0 && answer(t.live.parts, t.read, key, count), t.live.state && h('p', {class: 'meta working'}, t.live.state + '…')]];
  if (!all.flat(3).filter(Boolean).length && !/^(news|room|topics):/.test(key)) all.push(h('p', {class: 'meta'}, named('Claude has this item in front of it, and reads the whole source when you ask. The large side is a stage for both of you: ask Claude to show or draw something, or show Claude a figure, a passage or a picture of yours.')));
  const at = p.talk.scrollTop; p.talk.replaceChildren(...all.flat(3).filter(Boolean), ...p.end);
  const asked = new Set(t.messages.map(m => m.parts[0].text));
  p.foot.replaceChildren(...[
    t.error && h('p', {class: 'neg', role: 'alert'}, t.error),
    !t.live && h('div', {class: 'ideas'}, !t.messages.length ? btn(p.first, () => askItem(key, ''), 'b main') : null, p.ideas.filter(x => !asked.has(x)).slice(t.messages.length ? -3 : 0).map(x => btn(x, () => askItem(key, x), 'idea')), t.messages.length > 1 && !key.startsWith('topics:') && btn('Make this an idea', () => askItem(key, 'Make this an idea.'), 'idea', {title: named('Claude writes a handover for a project from this conversation')})),
    key.startsWith('room:') && t.read.length > 1 && h('p', {class: 'meta'}, named(`Claude has read the list of sources, and ${t.read.length - 1} of them in full.`)),
    t.read.length > 0 && !/^(news|room):/.test(key) && h('p', {class: 'meta'}, named('Claude has read: '), t.read.flatMap((r, n) => [n ? ', ' : '', r.url ? ext(r.kind === 'pdf' ? 'the PDF with its figures' : r.title, r.url) : r.title, r.note && ` (${r.note})`]).filter(Boolean)),
    t.messages.length > 0 && !t.live && h('p', {class: 'meta'}, t.plan ? 'Uses your Claude plan. ' + (t.used ? `${t.used.percent}% of its limit for ${t.used.window === 'week' ? 'the week' : 'these 5 hours'} is used. ` : '') : t.paid ? `This month: ${money(t.spent)} of $${t.limit}. ` : '', btn('Delete this conversation', async () => { if (confirm('Delete this conversation?')) try { await forgetTalk(key) } catch { message('Not deleted: the server does not answer.') } }, 'link')),
  ].filter(Boolean));
  p.talk.scrollTop = p.up ? at : p.talk.scrollHeight;
}
