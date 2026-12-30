/* The page Interests: what counts as interesting, in plain words (R-INT). */
/* @relation(R-INT-1, R-INT-2, R-INT-6, R-INT-7, scope=file) */
import {store, addInterest, change, changeInterest, changePreference, deleteInterest, message, previewWords, rebuildToday, taught} from './store.js';
import {btn, ext, h, skeleton} from './parts.js';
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
/* What the reader taught with "More like this" and "Not for me". Each answer can be taken back. */
function answers() {
  const more = taught('more'), less = taught('hidden'), sum = {};
  for (const [l, d] of [[more, 1], [less, -1]]) for (const i of l) for (const x of i.like || []) sum[x] = (sum[x] || 0) + d;
  const names = f => Object.keys(sum).filter(x => f(sum[x])).join(', '), up = names(n => n > 0), down = names(n => n < 0);
  const part = (t, l, back) => l.length > 0 && [h('h3', {}, t), h('ul', {}, l.map(i => h('li', {}, ext(i.title, i.url || i.full_url), ' ', btn('Forget', () => change([i.key], back, 'Forgotten.'), 'link', {'aria-label': 'Forget: ' + i.title}))))];
  return h('section', {class: 'interest avoid taught'}, h('h2', {}, 'What you taught'), h('p', {class: 'meta'}, more.length + less.length ? [up && `More about: ${up}. `, down && `Less about: ${down}. `, 'It counts from the next day.'].filter(Boolean).join('') : 'Nothing yet. Open an item and press More: there you find “More like this” and “Not for me”.'),
    part('More like this', more, {more: false}), part('Not for me', less, {hidden: false}));
}
/* The words that keep papers and discussions out of the list. */
let avoid = null;
function leaveOut() {
  const now = store.preference.avoid, out = store.order.filter(i => i.reasons.some(r => r.code === 'applied_field')), stamp = JSON.stringify(now);
  if (!avoid || avoid.stamp !== stamp && !avoid.dirty) {
    const words = h('textarea', {rows: 4, id: 'avoid', 'aria-label': 'Words to leave out'}); words.value = now.join(', ');
    const save = btn('Save', async () => { try { const v = split(words.value); avoid = null; await changePreference({avoid: v}); message('Saved.') } catch (e) { message(e.message || 'Not saved: the server does not answer.') } }, 'b main'), list = h('div', {class: 'out'});
    avoid = {stamp, words, save, list, dirty: false}; save.hidden = true; words.addEventListener('input', () => { avoid.dirty = !same(split(words.value), store.preference.avoid); save.hidden = !avoid.dirty });
  }
  const open = avoid.list.querySelector('details')?.open;
  avoid.list.replaceChildren(out.length ? h('details', {open}, h('summary', {}, `${w.n(out.length, 'item')} left out now`), h('ul', {}, out.slice(0, 200).map(i => h('li', {}, ext(i.title, i.url || i.full_url), ' ', h('span', {class: 'meta'}, i.reasons.find(r => r.code === 'applied_field').word))))) : h('p', {class: 'meta'}, 'Nothing is left out now.'));
  return h('section', {class: 'interest avoid'}, h('h2', {}, 'Leave out'), h('p', {class: 'meta'}, 'A paper or a Hacker News post with one of these words in its title does not get into the list of the day. It stays in Everything. A strong interest in the title counts more than these words.'), avoid.words, avoid.list, h('div', {class: 'btns'}, avoid.save));
}
export function interestsPage(intro) {
  const l = store.interests;
  if (!l || !store.preference) return [intro('Interests'), skeleton(6, 'lines')];
  return [intro('Interests', 'Items that match your interests get more points and come first. Write plain words. A star at the end fits every ending: procedural* finds procedural and procedurally.'),
    h('p', {class: 'notice'}, 'Changes count at once in Everything. The list of today stays as it is until tomorrow. How many you see a day is set at the top of Today.', btn('Choose today’s list again', async () => { try { await rebuildToday(); message('Today’s list is chosen again.') } catch { message('The server does not answer.') } }, 'link')),
    card(NEW), h('div', {class: 'interests'}, l.map(card)), answers(), leaveOut()];
}
