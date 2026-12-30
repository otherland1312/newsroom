/* The page Ideas (R-IDEA): handovers from conversations. They are read, changed and approved here. The work happens elsewhere and reports back. */
/* @relation(R-IDEA-2, R-IDEA-3, scope=file) */
import {store, changeIdea, deleteIdea, message, named} from './store.js';
import {btn, ext, h, skeleton} from './parts.js';
import * as w from './words.js';

const STATE = {draft: ['Drafts', 'Read them, change them, and approve the good ones.'], approved: ['Approved', 'They wait. In Claude Code on your computer, type /ideas to start one.'], running: ['Running', ''], done: ['Done', ''], dropped: ['Dropped', '']};
const TO = [['later', 'Not decided yet'], ['new', 'A new project'], ['existing', 'A project that exists'], ['factory', 'A question for the research factory']];
const HINT = {new: 'Name of the folder (optional)', existing: 'Name of the project', factory: 'Which lab (optional)'};
const cards = new Map(), RUN = 3;
let opened = null;
export const openIdea = id => { opened = id };

/* A card stays the same element while the page is drawn again, so that typing is not disturbed. */
function card(i) {
  let c = cards.get(i.id);
  const stamp = JSON.stringify(i);
  if (c && (c.dirty || c.stamp === stamp)) { if (opened === i.id) { c.el.open = true; opened = null } return c.el }
  const wasOpen = c?.el.open;
  const title = h('input', {type: 'text', maxlength: 200, 'aria-label': 'Title', value: i.title}), body = h('textarea', {rows: 22, maxlength: 20000, 'aria-label': 'Handover'}); body.value = i.body;
  const to = h('select', {'aria-label': 'Where it goes'}, TO.map(([v, l]) => h('option', {value: v}, l))); to.value = i.goes_to;
  const target = h('input', {type: 'text', maxlength: 100, 'aria-label': 'Name', value: i.target}), save = btn('Save', () => put({}, 'Saved.'), 'b'), wait = i.state === 'draft';
  const values = () => ({title: title.value.trim(), body: body.value, goes_to: to.value, target: to.value === 'later' ? '' : target.value.trim()});
  const put = async (more, text) => {
    const v = {...values(), ...more};
    if (!v.title) return message('It needs a title.');
    if (v.state === 'approved' && v.goes_to === 'later') { message('First choose where it goes.'); return to.focus() }
    if (v.state === 'approved' && v.goes_to === 'existing' && !v.target) { message('First write the name of the project.'); return target.focus() }
    try { c.dirty = false; await changeIdea(i.id, v); message(text) } catch (e) { c.dirty = true; message(e.message || 'Not saved: the server does not answer.') }
  };
  const check = () => { const v = values(); c.dirty = ['title', 'body', 'goes_to', 'target'].some(k => v[k] !== i[k]); save.hidden = !c.dirty; target.hidden = to.value === 'later'; target.placeholder = HINT[to.value] || '' };
  const state = (s, label, text, cl = 'b') => btn(label, () => put({state: s}, text), cl);
  c = {stamp, dirty: false, el: h('details', {class: 'idea-card', open: wasOpen || opened === i.id, 'data-idea': i.id},
    h('summary', {}, h('b', {}, i.title), h('span', {class: 'meta'}, [`Idea ${i.id}`, i.goes_to !== 'later' && TO.find(x => x[0] === i.goes_to)[1] + (i.target ? ': ' + i.target : ''), w.when(i.changed_at)].filter(Boolean).join(' · ')), i.note && h('span', {class: 'said'}, i.note)),
    title, body, h('div', {class: 'idea-to'}, h('span', {}, 'Goes to'), to, target),
    (i.from_title || i.link) && h('p', {class: 'meta'}, i.from_title && ['From: ', i.from_url ? ext(i.from_title, i.from_url) : i.from_title], i.link && [i.from_title && ' · ', 'Now at: ', /^https:\/\//.test(i.link) ? ext(i.link, i.link) : i.link]),
    h('div', {class: 'btns'}, wait && state('approved', 'Approve', 'Approved. It waits for /ideas on your computer.', 'b main'), save, i.state === 'approved' && state('draft', 'Back to drafts', 'It is a draft again.'), i.state === 'running' && state('done', 'Done', 'Marked as done.'),
      i.state !== 'dropped' && i.state !== 'done' && state('dropped', 'Drop', 'Dropped.'), ['dropped', 'done'].includes(i.state) && state('draft', 'Open again', 'It is a draft again.'),
      btn('Delete', async () => { if (confirm(`Delete “${i.title}”?`)) try { await deleteIdea(i.id) } catch { message('Not deleted: the server does not answer.') } }, 'link')))};
  [title, body, target].forEach(e => e.addEventListener('input', check)); to.addEventListener('change', check);
  cards.set(i.id, c); if (opened === i.id) opened = null; check();
  return c.el;
}
export function ideasPage(intro, end) {
  const l = store.ideas;
  if (!l) return [intro('Ideas'), skeleton(6, 'lines')];
  const run = l.filter(i => i.state === 'running').length, old = l.filter(i => i.state === 'draft' && Date.now() - new Date(i.changed_at) > 30 * 864e5).length;
  return [intro('Ideas', 'What came out of your conversations and could become a project. Nothing starts by itself.'),
    run > RUN && h('p', {class: 'notice'}, `${run} ideas are running at the same time. Finish or drop one before you start the next.`),
    old > 0 && h('p', {class: 'notice'}, `${w.n(old, 'draft')} did not change for 30 days. Still interesting?`),
    l.length ? Object.entries(STATE).map(([s, [name, text]]) => { const some = l.filter(i => i.state === s); return some.length > 0 && h('section', {class: 'ideas-part'}, h('h2', {class: 'h'}, name), text && h('p', {class: 'meta'}, text), some.map(card)) })
      : end('No ideas yet', named('Talk with Claude about an item. Ask what exists already and what is missing. Then press “Make this an idea”.'))];
}
