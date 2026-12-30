/* The sign of the poster on each item, and the page Posters: what is prepared, what it needs, how far it is (R-POST-10). */
/* @relation(R-POST-9, R-POST-10, scope=file) */
import {store, changePosters, item, onSign, makePosters, message, named, mayPoster, stopPosters} from './store.js';
import {btn, h, skeleton} from './parts.js';
import * as w from './words.js';

const SAY = {none: 'No poster', waiting: 'Poster waits', making: 'Making the poster', quick: 'Quick poster', full: 'Full poster', failed: 'Poster failed'};
/* One word for what is there and what happens now. */
export const stateOf = s => !s ? 'none' : s.now || s.have || (s.failed ? 'failed' : 'none');
const time = s => s < 90 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : `${Math.round(s / 60)} minutes`;
/* A small sheet that is empty, half full or full, and a line that grows while it is made. */
export function sign(i) {
  if (!mayPoster(i) && !store.signs[i.key]?.have) return null;
  const s = store.signs[i.key], st = stateOf(s), whole = s?.have === 'quick', takes = store.poster_seconds?.[whole ? 'full' : 'quick'] || 60, gone = s?.since ? Math.max(0, Date.now() / 1000 - s.since) : 0;
  const words = st === 'making' ? (whole ? 'Making the full poster' : SAY.making) : SAY[st];
  return h('span', {class: 'poster-sign ' + st, 'data-sign': i.key, title: st === 'making' ? `${words}, ${gone < takes ? 'about ' + time(takes - gone) + ' left' : 'nearly ready'}` : {none: 'Opening the item makes a quick one', waiting: 'It is made soon, one after the other', quick: 'It opens at once. The full one can grow from it', full: 'It opens at once'}[st]},
    h('i', {'aria-hidden': 'true'}), h('span', {}, words), st === 'making' && h('b', {'aria-hidden': 'true', vars: {takes: takes + 's', gone: -Math.min(gone, takes * .98) + 's'}}));
}

onSign(key => { const i = item(key) || {key, kind: 'article'}; for (const e of document.querySelectorAll(`.poster-sign[data-sign="${CSS.escape(key)}"]`)) { const n = sign(i); if (n) e.replaceWith(n) } });

const count = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : (Math.round(n / 1000) * 1000).toLocaleString('en-GB');
const fail = e => message(e.status ? e.message : 'The server does not answer.');
export function postersPage(intro, open) {
  const p = store.posterPage, head = intro('Posters', named('A poster explains one item on one page. Here you see which ones exist, which are prepared in advance, and what this needs.'));
  if (!p) return [head, skeleton(6, 'lines')];
  const q = p.typical['quick poster'], f = p.typical['full poster'], dollars = (a, b) => a * q.worth + b * f.worth, need = (a, b) => a * q.tokens + b * f.tokens;
  const set = async x => { try { await changePosters(x) } catch (e) { fail(e) } };
  const radio = (v, label, n) => { const x = h('input', {type: 'radio', name: 'prepare', id: 'prepare-' + v, value: v}); x.checked = p.prepare === v; x.addEventListener('change', () => set({prepare: v})); const t = need(n, p.prepare_full ? n : 0);
    return h('label', {}, x, h('span', {}, h('b', {}, label), h('span', {class: 'meta'}, n ? `${w.n(n, 'poster')} today, about ${count(t)} tokens` : 'A poster is made when you open an item'))) };
  const whole = h('input', {type: 'checkbox', id: 'prepare-full'}); whole.checked = p.prepare_full; whole.addEventListener('change', () => set({prepare_full: whole.checked}));
  const until = h('select', {id: 'prepare-until'}, [...new Set([20, 40, 60, 80, 95, p.prepare_until])].sort((a, b) => a - b).map(n => h('option', {value: n}, n + '%'))); until.value = p.prepare_until; until.addEventListener('change', () => set({prepare_until: +until.value}));
  const l = [...p.today, ...p.new], states = l.map(x => stateOf(store.signs[x.key])), n = s => states.filter(x => x === s).length, ready = l.filter(x => store.signs[x.key]?.have).length;
  const now = (where, name) => { const m = p.missing[where]; return [m.quick > 0 && btn(`Make ${m.quick === 1 ? 'the missing one' : `the ${m.quick} missing`} ${name}, about ${count(need(m.quick, 0))} tokens`, () => makePosters(where, false).catch(fail), 'b'), !m.quick && m.full > 0 && btn(`Make ${w.n(m.full, 'full poster')} ${name}, about ${count(need(0, m.full))} tokens`, () => makePosters(where, true).catch(fail), 'b')] };
  const list = (title, l) => l.length > 0 && [h('h2', {class: 'h'}, title), h('ul', {class: 'poster-list'}, l.map(x => h('li', {}, sign(item(x.key) || x) || h('span'), btn(x.title, () => open(x.key), 'link'), h('span', {class: 'meta'}, x.tokens ? count(x.tokens) + ' tokens' : w.KIND[x.kind]))))];
  return [head, h('table', {class: 'table poster-facts'}, h('tbody', {}, h('tr', {}, ['', 'Time', 'Tokens', ''].map(t => h('th', {}, t))), [['Quick poster', q], ['Full poster, grows from the quick one', f]].map(([t, x]) => h('tr', {}, h('td', {}, t), h('td', {}, 'about ' + time(x.seconds)), h('td', {}, 'about ' + count(x.tokens) + ' tokens'), h('td', {class: 'meta'}, x.n ? `measured, the middle of the last ${x.n}` : 'a guess, none is measured yet'))))),
    h('fieldset', {class: 'prepare'}, h('legend', {}, 'Prepare in advance'), radio('none', 'Nothing', 0), radio('today', 'The list of the day', p.today.length), radio('new', 'All new stories', p.today.length + p.new.length),
      h('label', {}, whole, h('span', {}, h('b', {}, 'Also the full poster'), h('span', {class: 'meta'}, `about ${count(f.tokens)} tokens more for each`))), h('p', {}, h('label', {for: 'prepare-until'}, named('Stop when this much of the Claude plan is used: ')), until, p.used && h('span', {class: 'meta'}, ` Now ${p.used.percent}% of the ${p.used.window === 'week' ? 'week' : 'last 5 hours'}.`)),
      q.worth > 0 && p.prepare !== 'none' && h('p', {class: 'meta'}, (k => `At the prices for a key this would be about $${dollars(k, p.prepare_full ? k : 0).toFixed(2)} a day. With a plan you do not pay it, but it counts for the limits of the plan.`)(p.today.length + (p.prepare === 'new' ? p.new.length : 0)))),
    h('p', {class: 'notice', role: 'status'}, h('b', {}, `${ready} of ${l.length} posters are ready. `), n('making') + n('waiting') > 0 ? `${n('making')} being made, ${n('waiting')} waiting. ` : p.held || (p.prepare === 'none' ? 'Nothing is prepared in advance.' : ''), p.running && btn('Stop', () => stopPosters().catch(fail), 'link')),
    !p.running && (p.held_asked ? p.held_asked !== p.held && h('p', {class: 'meta'}, p.held_asked) : h('div', {class: 'btns'}, now('today', 'of the list of the day'), now('new', 'of the other new stories'))), list('List of the day', p.today), list('Other new stories of today', p.new)];
}
