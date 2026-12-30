/* View: one item at a time, for the phone or for full attention. */
/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
import {btn, detail, h} from '../js/parts.js';

export const view = {id: 'single', name: 'One at a time', order: 3, version: '2', css: '/css/single.css', detail: 'none',
  today: (items, ctx) => [h('p', {class: 'meta single-head'}, `${ctx.title}. ${ctx.summary}`), ctx.notice, one(items, ctx), ctx.end],
  items: (items, ctx) => one(items, ctx)};

function one(items, ctx) {
  const at = Math.max(0, items.findIndex(i => i.key === ctx.current)), i = items[at];
  if (!i) return null;
  const step = (n, label) => btn(label, () => ctx.show(items[n]), 'b', {disabled: !items[n]});
  return h('div', {class: 'single'}, h('div', {class: 'btns steps'}, step(at - 1, 'Previous'), h('span', {class: 'meta'}, `${at + 1} of ${items.length}`), step(at + 1, 'Next')), detail(i, ctx));
}
