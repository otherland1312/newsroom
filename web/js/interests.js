/* The page Interests: what counts as interesting, in plain words (R-INT). */
import {store, addInterest, changeInterest, deleteInterest, message, previewWords, rebuildToday} from './store.js';
import {btn, h} from './parts.js';
import * as w from './words.js';

const WEIGHT = [[2, 'Strong: at least one item a day'], [1, 'Normal'], [0, 'Off']];
const cards = new Map();
const split = t => [...new Set(t.split(/[,\n]/).map(x => x.trim()).filter(x => x.length > 1))];
const same = (a, b) => a.length === b.length && a.every((x, n) => x === b[n]);
const NEW = {id: 0, name: '', words: [], weight: 2, count: 0, titles: []};

/* A card stays the same element while the page is drawn again, so that typing is not disturbed. */
function card(i) {
  let c = cards.get(i.id);
  if (c && !c.dirty && c.stamp !== JSON.stringify(i)) c = null;      // changed on another device
  if (c) return c.el;
  const fresh = !i.id, id = 'int-' + i.id;
  const name = h('input', {type: 'text', maxlength: 40, id: id + '-n', placeholder: 'Name, for example: City building', 'aria-label': 'Name', value: i.name});
  const words = h('textarea', {rows: fresh ? 2 : 3, id: id + '-w', 'aria-label': 'Words', placeholder: 'Words, with commas between them: city builder, road network*, zoning'}); words.value = i.words.join(', ');
  const weight = h('select', {id: id + '-s', 'aria-label': 'How strong'}, WEIGHT.map(([v, l]) => h('option', {value: v}, l))); weight.value = i.weight;
  const hits = h('div', {class: 'hits'}), save = btn(fresh ? 'Add' : 'Save', () => store_(), 'b main'), undo = btn('Undo changes', () => { cards.delete(i.id); store.redraw() }, 'link');
  c = {el: h('section', {class: 'interest' + (fresh ? ' fresh' : '')}, h('div', {class: 'int-head'}, name, weight), words, hits,
    h('div', {class: 'btns'}, save, !fresh && undo, !fresh && btn('Delete', async () => { if (confirm(`Delete “${i.name}”?`)) await go(() => deleteInterest(i.id), 'Deleted.') }, 'link'))), dirty: false, stamp: JSON.stringify(i)};
  cards.set(i.id, c);
  const show = (r, now) => hits.replaceChildren(h('p', {class: 'meta'}, r.count ? `${now ? 'Would match' : 'Matches'} ${w.n(r.count, 'title')} of the last 30 days, for example:` : fresh && !words.value.trim() ? 'Type words to see what they find.' : 'Matches nothing in the last 30 days. It may need a source about it, see the page Sources.'), h('ul', {}, r.titles.slice(0, fresh || now ? 6 : 3).map(t => h('li', {}, t))));
  const check = () => { c.dirty = name.value.trim() !== i.name || +weight.value !== i.weight || !same(split(words.value), i.words); save.hidden = !fresh && !c.dirty; undo.hidden = !c.dirty; save.disabled = !name.value.trim() || !split(words.value).length };
  let timer, turn = 0;
  words.addEventListener('input', () => { check(); clearTimeout(timer); timer = setTimeout(async () => { const n = ++turn; try { const r = await previewWords(split(words.value)); if (n === turn) show(r, true) } catch {} }, 350) });
  name.addEventListener('input', check); weight.addEventListener('change', () => { check(); if (!fresh && +weight.value !== i.weight && same(split(words.value), i.words) && name.value.trim() === i.name) store_() });
  const go = async (f, done) => { try { cards.delete(i.id); await f(); message(done) } catch (e) { cards.set(i.id, c); message(e.message || 'Not saved: the server does not answer.') } };
  const store_ = () => { const v = {name: name.value.trim(), words: split(words.value), weight: +weight.value}; return go(() => fresh ? addInterest(v) : changeInterest(i.id, v), fresh ? 'Added. arXiv is searched for it now.' : 'Saved.') };
  show(i, false); check();
  return c.el;
}
export function interestsPage(intro) {
  const l = store.interests;
  if (!l) return [intro('Interests', 'Loading…')];
  return [intro('Interests', 'Items that match your interests get more points and come first. Write plain words. A star at the end fits every ending: procedural* finds procedural and procedurally.'),
    h('p', {class: 'notice'}, 'Changes count at once in Everything. The list of today stays as it is until tomorrow.', btn('Choose today’s list again', async () => { try { await rebuildToday(); message('Today’s list is chosen again.') } catch { message('The server does not answer.') } }, 'link')),
    card(NEW), h('div', {class: 'interests'}, l.map(card))];
}
