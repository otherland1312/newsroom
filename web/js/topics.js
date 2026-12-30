/* The page Hot topics: what media and social networks talk about (R-TOP). */
/* @relation(R-TOP-1, R-TOP-2, R-TOP-3, R-TOP-5, scope=file) */
import {store} from './store.js';
import {btn, ext, h, skeleton} from './parts.js';
import {askPanel} from './ask.js';
import * as w from './words.js';

const open = new Set(), all = new Set(), regions = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], {type: 'region'}) : null;
const country = c => { try { return c === 'EU' ? 'Europe' : regions?.of(c) || c } catch { return c } };
const short = n => n == null ? '' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString('en-GB');
const UNIT = {x: 'posts', bluesky: 'posts', mastodon: 'people', hn: 'points', google: 'searches'};
const IDEAS = ['What did I miss that will matter next month?', 'Which stories touch AI companies?', 'Where do the countries see it differently?'];

function age(days) {      // outlets on each of the last seven days, today last
  const n = [...days].reverse().findIndex((x, k) => k > 1 && !x), since = n < 0 ? days.length : n, before = days.slice(0, -2), top = Math.max(...before), now = Math.max(...days.slice(-2));
  return !top ? 'New' : `${since >= days.length ? 'A week or longer' : w.n(since, 'day')}${now > top * 1.5 ? ', growing' : now < top * .6 ? ', fading' : ''}`;
}
const bars = days => { const top = Math.max(...days, 1); return h('span', {class: 'days', role: 'img', 'aria-label': `Outlets on the last ${days.length} days: ${days.join(', ')}`}, days.map(d => h('i', {vars: {v: (d / top).toFixed(2)}, class: d ? null : 'none'}))) };
function story(s, redraw) {
  const id = s.headlines[0].url, on = open.has(id);
  return h('li', {class: 'hot-story'},
    h('button', {type: 'button', class: 'hot-t', 'aria-expanded': String(on), on: () => { on ? open.delete(id) : open.add(id); redraw() }}, s.title),
    h('p', {class: 'meta'}, bars(s.days), `${w.n(s.outlets, 'outlet')} in ${s.countries.length === 1 ? country(s.countries[0]) : s.countries.length + ' countries'}. ${age(s.days)}.`),
    on && h('ul', {class: 'hot-heads'}, s.headlines.map(x => h('li', {}, ext(x.title, x.url), h('span', {class: 'meta'}, ` ${x.outlet}, ${country(x.country)}`)))));
}
function group(g, redraw) {
  const full = all.has(g.id), l = full ? g.stories : g.stories.slice(0, 6);
  return h('section', {class: 'hot-group'}, h('h2', {class: 'h'}, g.name),
    l.length ? h('ol', {}, l.map(s => story(s, redraw))) : h('p', {class: 'meta'}, 'No story is in three outlets at the moment.'),
    g.stories.length > l.length && btn(`Show ${g.stories.length - l.length} more`, () => { all.add(g.id); redraw() }, 'link'));
}
function trend(t) {
  const unit = UNIT[t.id.split('-')[0]];
  return h('section', {class: 'hot-trend'}, h('h3', {}, t.name), h('ol', {}, t.items.slice(0, 10).map(i => h('li', {}, h('bdi', {}, i.url ? ext(i.name, i.url) : i.name), i.volume ? h('span', {class: 'meta'}, ` ${short(i.volume)} ${unit}`) : null, i.note && h('div', {class: 'meta'}, i.note)))),
    h('p', {class: 'meta'}, t.at ? 'From ' + w.when(t.at) + (t.id.startsWith('x') ? ', through trends24.in' : '') : ''));
}
export function topicsPage(intro) {
  const d = store.hot, box = h('div', {class: 'hot'});
  if (!d) return [intro('Hot topics'), skeleton(6, 'lines')];
  if (!d.headlines) return [intro('Hot topics', 'The first headlines arrive in a few minutes after the start.')];
  const draw = () => {
    const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
    box.replaceChildren(h('div', {class: 'hot-groups'}, d.groups.map(g => group(g, draw))));
    if (at >= 0) box.querySelectorAll('button')[at]?.focus({preventScroll: true});
  };
  draw();
  const word = {new: 'new', more: 'more than before', less: 'less than before'};
  return [intro('Hot topics', `What ${w.n(d.outlets, 'outlet')} from ${d.countries} countries write about, today and yesterday. Counted from ${w.n(d.headlines, 'headline')}.`),
    askPanel({key: d.key}, 'Write an overview', IDEAS), box,
    d.names.length > 0 && h('section', {}, h('h2', {class: 'h'}, 'Names in the headlines'), h('ul', {class: 'hot-names'}, d.names.map(n => h('li', {class: n.change ? 'is-' + n.change : null}, h('b', {}, n.name), h('span', {class: 'meta'}, ` ${w.n(n.outlets, 'outlet')}${n.change ? ', ' + word[n.change] : ''}`))))),
    h('h2', {class: 'h'}, 'What people talk about'), h('div', {class: 'hot-trends'}, d.trends.filter(t => t.items.length).map(trend)),
    h('p', {class: 'meta'}, d.updated && `Updated ${w.when(d.updated)}, every hour. `, d.failing.length > 0 && `No answer last time: ${d.failing.join(', ')}.`)];
}
