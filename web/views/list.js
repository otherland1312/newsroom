/* View: a plain list with the text at the side. */
/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
import {actions, btn, h, itemBox, picture} from '../js/parts.js';
import * as w from '../js/words.js';

export const view = {id: 'list', name: 'List', order: 1, version: '2', css: '/css/list.css', detail: 'side',
  today: (items, ctx) => [
    h('div', {class: 'intro'}, h('h1', {}, ctx.title), h('p', {}, ctx.summary)), ctx.notice,
    items.length > 3 ? [h('h2', {class: 'sec'}, 'Start with these three'), rows(items.slice(0, 3), ctx, 'lead'), h('h2', {class: 'sec'}, 'Then, if you have time'), rows(items.slice(3), ctx)] : rows(items, ctx, 'lead'),
    ctx.end],
  items: (items, ctx) => rows(items, ctx)};

const rows = (items, ctx, c) => h('ul', {class: 'rows'}, items.map(i => itemBox('li', i, ctx, 'row ' + (c || ''),
  h('div', {class: 'kind'}, w.KIND[i.kind]),
  i.picture && h('button', {type: 'button', class: 'window', tabindex: '-1', 'aria-hidden': 'true', on: () => ctx.show(i)}, picture(i)),
  h('div', {}, btn(i.title, () => ctx.show(i), 't'), h('div', {class: 'why'}, w.why(i)),
    h('div', {class: 'line'}, h('div', {class: 'meta'}, w.meta(i)), actions(i, ctx))),
  ctx.openInline(i))));
