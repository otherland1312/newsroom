/* View: a front page with tiles, then sections. */
/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
import {actions, btn, h, itemBox, picture} from '../js/parts.js';
import * as w from '../js/words.js';

export const view = {id: 'newspaper', name: 'Newspaper', order: 2, version: '2', css: '/css/newspaper.css', detail: 'dialog',
  sections: [['AI news', ['news'], 4], ['Research papers', ['hf', 'arxiv'], 4], ['New models', ['model'], 4], ['Articles and newsletters', ['article', 'substack', 'newsletter'], 4], ['Videos', ['video'], 4], ['Hacker News', ['hn'], 4]],
  today: (items, ctx) => [
    h('div', {class: 'mast'}, h('h1', {}, 'The Newsroom'), h('p', {}, h('span', {}, ctx.title), h('span', {}, ctx.summary))), ctx.notice,
    items.length > 0 && h('ul', {class: 'tiles'}, tile(items[0], ctx, 'big', 7), items.length > 1 && h('li', {class: 'pair'}, h('ul', {}, items.slice(1, 3).map(i => tile(i, ctx, 'mid', 12))))),
    items.length > 3 && [h('h2', {class: 'sec'}, 'Also today'), tiles(items.slice(3), ctx)],
    ctx.end,
    ctx.sections.map(s => [h('h2', {class: 'sec'}, s.name, btn('See all', () => ctx.seeAll(s.kinds), 'link')), tiles(s.items, ctx)])],
  items: (items, ctx) => tiles(items, ctx)};

const tile = (i, ctx, size, width) => {
  const e = itemBox('li', i, ctx, ['tile', size, i.kind].filter(Boolean).join(' '), picture(i), h('div', {class: 'kind'}, w.KIND[i.kind]), btn(i.title, () => ctx.show(i), 't'),
    i.body && h('p', {class: 'ex'}, i.body), h('div', {class: 'foot'}, h('div', {class: 'why'}, w.why(i)), h('div', {class: 'meta'}, w.meta(i)), actions(i, ctx)));
  e.style.setProperty('--w', width);
  return e;
};
/* Rows of three or four tiles, without a lonely one at the end. */
function tiles(l, ctx) {
  const out = [];
  for (let k = 0; k < l.length;) {
    const r = l.length - k, c = [5, 6, 9].includes(r) ? 3 : Math.min(4, r);
    for (const i of l.slice(k, k + c)) out.push(tile(i, ctx, c < 4 ? 'mid' : '', 12 / Math.max(c, 2)));
    k += c;
  }
  return h('ul', {class: 'tiles'}, out);
}
