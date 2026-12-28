/* The page Deep dive: rooms about one topic, with the best sources of all years (R-ROOM). */
/* Requirements: R-ROOM-1, R-ROOM-3, R-ROOM-4 */
import {store, S, closeRoom, item, message, named, moreForRoom, newRoom, pictureOf} from './store.js';
import {btn, h} from './parts.js';
import * as w from './words.js';

let go = () => {}, talk = () => {}, redraw = () => {};
export function setUpRooms(e) { go = e.go; talk = e.talk; redraw = e.redraw }
const fail = e => message(e.status ? e.message : 'The server does not answer.');

/* The form stays the same element while the page is drawn again, so that typing is not disturbed. */
const name = h('input', {type: 'text', id: 'room-name', maxlength: 120, placeholder: 'A topic, for example: Procedural world generation', 'aria-label': 'Topic'});
const goal = h('textarea', {id: 'room-goal', rows: 2, maxlength: 1000, placeholder: 'What do you want to know or do with it? Optional, but the choice gets better.', 'aria-label': 'What you want to know'});
const add = btn('Open the room', async () => {
  if (name.value.trim().length < 2) return name.focus();
  add.disabled = true;
  try { const r = await newRoom(name.value.trim(), goal.value.trim()); name.value = goal.value = ''; asked = false; go(r.id) } catch (e) { fail(e) }
  add.disabled = false;
}, 'b main');
name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add.click() } });
const chips = h('div', {class: 'ideas'});
let asked = false;      // the form is open
const form = h('section', {class: 'interest fresh', 'aria-label': 'New room'}, name, goal, h('div', {class: 'btns'}, add, chips));
export function prefill(text) { asked = true; name.value = text; queueMicrotask(() => { name.focus(); name.select() }) }

export function roomsPage(intro) {
  const l = store.rooms, up = s => s[0].toUpperCase() + s.slice(1);
  chips.replaceChildren(...store.topics.filter(t => !l?.some(r => r.name.toLowerCase() === t.toLowerCase())).slice(0, 6).map(t => btn(up(t), () => { name.value = up(t); goal.focus() }, 'idea')));
    const show = asked || l?.length === 0 || !!name.value;
  return [intro('Deep dives', named('A room for one topic. Claude searches the web, paper databases and Hacker News of all years, and puts the best sources in a good reading order. This takes about two minutes. Rooms stay until you delete them.')), l && (show ? form : h('p', {class: 'btns'}, btn('New deep dive', () => { asked = true; redraw(); name.focus() }, 'b main', {id: 'new-room'}))),
    !l ? h('p', {class: 'meta'}, 'Loading…') : l.length > 0 && h('ul', {class: 'rooms'}, l.map(r => { const p = r.picture && h('img', {src: pictureOf({key: r.picture}), alt: '', loading: 'lazy', class: 'fig'}); p && p.addEventListener('error', () => p.remove());
      return h('li', {class: 'room-card'}, h('div', {class: 'room-pic'}, p), btn(r.name, () => go(r.id), 't'), h('p', {}, r.goal || r.intro),
        h('p', {class: r.state === 'failed' ? 'neg' : r.state === 'working' ? 'meta working' : 'meta'}, r.state === 'working' ? (r.step || 'Starting') + '…' : r.state === 'failed' ? r.error : `${w.n(r.items, 'source')}, ${r.done} read`)) }))];
}

/* ---------- one room ---------- */
const more = h('input', {type: 'text', id: 'room-more', maxlength: 300, placeholder: 'For example: how rivers and roads are placed', 'aria-label': 'What you want more about'});
const send = async () => { const t = more.value.trim(); if (!t) return more.focus(); try { await moreForRoom(store.room.id, t); more.value = '' } catch (e) { fail(e) } };
const row = h('div', {class: 'askrow'}, more, btn('Find more', send, 'b'));
more.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send() } });

export function roomPage(view, ctx, visible) {
  const r = store.room, back = btn('All deep dives', () => go(null), 'link');
  if (!r) return [h('p', {}, back), h('p', {class: 'meta'}, 'Loading…')];
  const all = r.parts.map(p => ({...p, items: p.items.map(item).filter(visible)})).filter(p => p.items.length), n = all.flatMap(p => p.items), read = n.filter(i => S(i.key).done).length;
  const open = r.state === 'working' && h('p', {class: 'notice working', role: 'status'}, (r.step || 'Starting') + '…', h('span', {class: 'meta'}, ' About two minutes in total. You can leave this page.'));
  const bad = r.error && r.state !== 'working' && h('p', {class: 'notice'}, h('b', {}, r.state === 'failed' ? 'This room is empty. ' : r.chosen ? 'The last search did not work. ' : named('Claude did not choose these sources. They are ordered by numbers. ')), r.error, (!r.chosen || !n.length) && btn('Try again', async () => { try { await moreForRoom(r.id, '') } catch (e) { fail(e) } }, 'link'));
  const fresh = r.fresh.map(item).filter(visible);
  const jump = k => document.querySelector('#part-' + k)?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start'});
  return [h('div', {class: 'intro room-head'}, h('p', {class: 'meta'}, back), h('h1', {}, r.name), r.goal && h('p', {class: 'room-goal'}, r.goal)), open, bad,
    n.length > 0 && h('div', {class: 'room-top'}, h('div', {}, r.intro && h('p', {class: 'room-intro'}, r.intro), r.missing && h('p', {class: 'meta'}, 'Not covered: ' + r.missing),
        h('div', {class: 'btns'}, btn(named('Ask Claude about this topic'), () => talk(''), 'b main'), r.questions.length > 0 && h('div', {class: 'ideas'}, r.questions.map(q => btn(q, () => talk(q), 'idea'))))),
      h('nav', {class: 'room-toc', 'aria-label': 'Parts'}, h('p', {class: 'meta'}, `${w.n(n.length, 'source')} from ${r.looked_at} found. ${read} read.`), h('ol', {}, all.map((p, k) => h('li', {}, btn(p.title, () => jump(k), 'link'), h('span', {class: 'meta'}, ` ${p.items.filter(i => S(i.key).done).length}/${p.items.length}`)))))),
    view.detail === 'none' ? n.length > 0 && view.items(n, ctx) : all.map((p, k) => h('section', {class: 'room-part', id: 'part-' + k}, h('h2', {}, p.title), p.why && h('p', {class: 'room-why'}, p.why), view.items(p.items, ctx))),
    fresh.length > 0 && view.detail !== 'none' && h('section', {class: 'room-part'}, h('h2', {}, 'New in your newsroom'), h('p', {class: 'room-why'}, 'From the last 30 days, found by the words of this room.'), view.items(fresh, ctx)),
    n.length > 0 && h('section', {class: 'end room-more'}, h('h2', {}, 'Go deeper'), h('p', {}, named('What do you want to know more about? Claude searches again and adds a new part.')), r.state === 'working' ? null : row),
    r.state !== 'working' && h('p', {class: 'meta'}, btn('Delete this room', async () => { if (confirm(`Delete the room “${r.name}” and its conversation?`)) try { await closeRoom(r.id); go(null) } catch (e) { fail(e) } }, 'link'))];
}
