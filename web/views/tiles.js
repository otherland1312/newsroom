/* View: the front page as a composition of flat tiles. The hue is the kind, its strength is the rank, the size follows rank and figure. */
/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
import {actions, btn, h, itemBox, picture} from '../js/parts.js';
import {isSaved, S} from '../js/store.js';
import * as w from '../js/words.js';

export const view = {id: 'tiles', name: 'C: Colour', order: 6, version: '1', css: '/css/tiles.css', detail: 'dialog',
  sections: [['AI news', ['news'], 3], ['Papers', ['hf', 'arxiv'], 3], ['Articles and newsletters', ['article', 'substack', 'newsletter'], 3], ['Models', ['model'], 3], ['Videos', ['video'], 3], ['Hacker News', ['hn'], 3]],
  today: (items, ctx) => [
    h('div', {class: 'cmast'}, h('h1', {}, 'The Newsroom'), h('p', {}, ctx.title)),
    h('div', {class: 'rail'}, h('p', {}, ctx.summary), h('div', {class: 'daybar', 'aria-hidden': 'true'}, items.map(i => h('i', {'data-fam': FAM[i.kind], class: S(i.key).done ? 'off' : null})))),
    ctx.notice, compose(items, ctx), ctx.end && h('div', {class: 'close'}, ctx.end),
    ctx.sections.map(s => h('section', {class: 'part', 'data-fam': FAM[s.kinds[0]]}, h('div', {class: 'parthead'}, sign(s.kinds[0]), h('h2', {}, s.name), btn('See all', () => ctx.seeAll(s.kinds), 'link')), rows(s.items, ctx, 'plain')))],
  items: (items, ctx) => rows(items, ctx, '3'),
  after: fit};

const FAM = {news: 'news', article: 'writing', substack: 'writing', newsletter: 'writing', hf: 'papers', arxiv: 'papers', video: 'video', model: 'models', hn: 'talk'};
const SIGN = {news: 'M0 0h24v24H0zM4 4v7h16V4zM4 14v2h16v-2zM4 18v2h10v-2z', article: 'M0 0h24v4H0zM0 6.7h24v4H0zM0 13.3h24v4H0zM0 20h14v4H0z', substack: 'M0 2h11v11a9 9 0 0 1-9 9H0v-5h1a4 4 0 0 0 4-4H0zM13 2h11v11a9 9 0 0 1-9 9h-2v-5h1a4 4 0 0 0 4-4h-5z',
  newsletter: 'M0 3h24v3l-12 8L0 6zM0 9.5l12 8 12-8V21H0z', hf: 'M1 0h14v8h8v16H1zM17 0l6 6h-6z', arxiv: 'M0 0h8l4 6.5L16 0h8l-7.7 12L24 24h-8l-4-6.5L8 24H0l7.7-12z', video: 'M2 0l22 12L2 24z', hn: 'M12 0l12 12h-7v12H7V12H0z',
  model: [3, 12, 21].flatMap(y => [3, 12, 21].map(x => `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0-6 0z`)).join('')};
function sign(kind) {
  const [s, p] = ['svg', 'path'].map(t => document.createElementNS('http://www.w3.org/2000/svg', t));
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'sign'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', SIGN[kind] || SIGN.article); s.append(p);
  return s;
}

/* ---------- figures: always whole, the box has the proportions of the figure ---------- */
const failed = new Set(), kept = new Map();
const ratio = i => { const f = i.figures[0]; return i.kind === 'video' || !f?.width || !f?.height ? 16 / 9 : Math.max(.5, Math.min(7, f.width / f.height)) };
const hasFigure = i => !!i.picture && !failed.has(i.key);
/* The image node is kept between two drawings, so that it does not load and flash again. */
function figure(i) {
  const f = i.figures[0], mark = [f?.url, f?.width, f?.height, f?.caption].join('|'), old = kept.get(i.key);
  if (old?.mark === mark) return old.img;
  const img = picture(i);
  img.addEventListener('error', () => { failed.add(i.key); kept.delete(i.key); document.querySelectorAll(`.view-tiles .ctile[data-id="${CSS.escape(i.key)}"]`).forEach(t => { t.querySelector('.plate')?.remove(); t.classList.remove('beside') }); memo.clear(); const p = document.querySelector('#page'); if (p && document.body.classList.contains('view-tiles')) fit(p) });
  img.addEventListener('load', () => { if (i.kind !== 'video' && lightEdge(img)) img.classList.add('paper') });
  kept.set(i.key, {mark, img});
  return img;
}
/* A drawing on white gets a white margin. A photo or a dark picture goes to the edge. */
function lightEdge(img) {
  try {
    const n = 12, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data; let light = 0, all = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!x || !y || x === n - 1 || y === n - 1) { const k = (y * n + x) * 4; all++; if (Math.min(d[k], d[k + 1], d[k + 2]) > 225) light++ }
    return light > all * .7;
  } catch { return false }
}

/* ---------- a tile ---------- */
/* Very flat figures need the full width of a tile, very tall ones stand beside the text. */
const beside = (i, cols, wish) => { const a = ratio(i); return hasFigure(i) && cols >= 5 && (wish ? a <= 2.3 || cols === 12 && a <= 3.2 : a < 1.05) };
function tile(i, ctx, {size, cols, level, wish, n}) {
  const lead = size === 'lead', fig = hasFigure(i), side = !lead && beside(i, cols, wish), s = S(i.key), f = i.figures[0];
  const plate = fig && h('div', {class: 'plate', vars: {a: ratio(i)}}, h('div', {class: 'pic', on: () => ctx.show(i)}, figure(i)), i.kind !== 'video' && f?.caption && h('p', {class: 'cap'}, f.caption));
  const long = i.title.length > (lead ? 95 : 72);
  const e = itemBox('article', i, ctx, ['ctile', size, side && 'beside', long && 'long', !i.body && 'bare'].filter(Boolean).join(' '), !lead && plate,
    h('div', {class: 'in'},
      h('div', {class: 'kind'}, sign(i.kind), h('span', {}, w.KIND[i.kind] || 'Item'), isSaved(i) && h('span', {class: 'flags'}, h('b', {}, 'Saved'))),
      btn(i.title || 'Untitled', () => ctx.show(i), 't'), lead && plate,
      h('div', {class: 'mid'}, i.body && h('p', {class: 'ex'}, i.body.slice(0, 2400)), h('div', {class: 'fill'}, sign(i.kind))),
      h('div', {class: 'foot'}, h('div', {class: 'why'}, w.why(i)), h('div', {class: 'meta'}, w.meta(i)), actions(i, ctx))));
  e.dataset.fam = FAM[i.kind] || 'writing'; e.dataset.level = level; e.style.setProperty('--n', n);
  return e;
}

/* ---------- the composition of the day ---------- */
/* A block has columns [width, tiles], a tile is [place in the block, size, figure beside the text]. Both columns end on the same line. */
const T = n => [n, 'mid', false], W = n => [n, 'mid', true], G = n => [n, 'big', false], L = [0, 'lead', false];
const BLOCK = {O1: [[12, [L]]], O2: [[7, [L]], [5, [T(1)]]], O3: [[7, [L]], [5, [T(1), T(2)]]], O5: [[7, [L, W(3), W(4)]], [5, [T(1), T(2)]]], O6: [[7, [L, W(3), W(5)]], [5, [T(1), T(2), T(4)]]],
  C1: [[12, [W(0)]]], C2: [[5, [T(0)]], [7, [G(1)]]], C3: [[4, [T(0)]], [4, [T(1)]], [4, [T(2)]]], C4: [[5, [T(0), T(2)]], [7, [G(1), W(3)]]]};
function plan(n) {
  if (n <= 3) return n ? ['O' + n] : [];
  if (n === 4) return ['O3', 'C1'];
  const p = [n === 5 || n === 7 ? 'O5' : 'O6'];
  for (let r = n - +p[0][1]; r > 0;) { const k = r === 5 || r === 6 ? 3 : Math.min(4, r); p.push('C' + k); r -= k }
  return p;
}
/* About how high a tile gets on a page of 1440 px. A fixed width keeps the composition the same when the window changes. */
function height(i, cols, size, wish) {
  const width = cols * 116 - 6, a = ratio(i), lead = size === 'lead', side = beside(i, cols, wish) && !lead, inner = side ? width / 2 : width;
  const title = Math.ceil(i.title.length * (lead ? 27 : size === 'big' ? 17 : 13) / inner) * (lead ? 62 : size === 'big' ? 35 : 28), text = title + 150 + (i.body ? lead ? 104 : 92 : 0);
  if (!hasFigure(i)) return text;
  return side ? Math.max(text, width / 2 / a + 50) : text + Math.min(lead ? 560 : 440, width / a) + (i.figures[0]?.caption ? 44 : 0);
}
const orders = l => l.length < 2 ? [l] : l.flatMap((x, k) => orders([...l.slice(0, k), ...l.slice(k + 1)]).map(r => [x, ...r]));
/* Ranks 1 to 3 have fixed places. The others may swap inside their block, so that the columns are about equally high. */
function arrange(cols, items, first) {
  const fixed = Math.max(0, 3 - first), all = items.map((_, k) => k), free = all.slice(fixed);
  if (cols.length < 2 || free.length < 2) return all;
  let best = all, low = Infinity;
  for (const o of orders(free)) {
    const p = [...all.slice(0, fixed), ...o], hs = cols.map(([c, ts]) => ts.reduce((s, [k, size, wish]) => s + height(items[p[k]], c, size, wish), 0));
    const cost = Math.max(...hs) - Math.min(...hs) + 25 * p.reduce((s, x, k) => s + Math.abs(x - k), 0);
    if (cost < low) { low = cost; best = p }
  }
  return best;
}
function compose(items, ctx) {
  let first = 0;
  const out = plan(items.length).map(name => {
    const cols = BLOCK[name], size = cols.reduce((s, c) => s + c[1].length, 0), part = items.slice(first, first + size), p = arrange(cols, part, first), at = first;
    first += size;
    return h('div', {class: 'block'}, cols.map(([c, ts]) => h('div', {class: 'col', vars: {c}}, ts.map(([k, sz, wish]) => {
      const n = at + p[k], e = tile(part[p[k]], ctx, {size: sz, cols: c, wish, n, level: n < 3 ? '1' : n < 6 ? '2' : '3'});
      if (n === items.length - 1 && items.length % 2 === 0) e.classList.add('last');
      return e;
    }))));
  });
  return h('div', {class: 'mosaic'}, out);
}
/* Other lists: rows of three in the given order, without a lonely tile at the end. */
function rows(items, ctx, level) {
  const out = [];
  for (let k = 0; k < items.length;) {
    const r = items.length - k, c = r === 4 ? 2 : Math.min(3, r);
    out.push(h('div', {class: 'block'}, items.slice(k, k + c).map((i, x) => { const e = tile(i, ctx, {size: 'mid', cols: 12 / c, wish: c < 3, level, n: k + x}); if (k + x === items.length - 1 && items.length % 2) e.classList.add('last'); return h('div', {class: 'col', vars: {c: 12 / c}}, e) })));
    k += c;
  }
  return h('div', {class: 'mosaic'}, out);
}

/* ---------- fitting: the text takes the free space in whole lines, the sign of the kind takes what is still empty ---------- */
const memo = new Map();
let fonts = '';
if (document.fonts) document.fonts.addEventListener('loadingdone', () => { if (!document.body.classList.contains('view-tiles')) return; fonts += '.'; memo.clear(); const p = document.querySelector('#page'); if (p) fit(p) });
function fit(root) {
  const tiles = [...root.querySelectorAll('.ctile')];
  if (!tiles.length) return;
  const id = [root.clientWidth, innerWidth < 680, fonts, ...tiles.map(t => t.dataset.id + (t.querySelector('.plate') ? '+' : ''))].join('|');
  let plan = memo.get(id);
  if (!plan) {
    for (const t of tiles) { t.style.removeProperty('--lines'); t.classList.remove('signed') }
    plan = tiles.map(t => {
      const room = t.querySelector('.mid').clientHeight, p = t.querySelector('.ex');
      if (!p) return [0, room > 110];
      const line = parseFloat(getComputedStyle(p).lineHeight), all = Math.round(p.scrollHeight / line), n = Math.min(all, Math.max(Math.round(p.clientHeight / line), Math.floor((room + 1) / line)));
      return [n, room - n * line > 110];
    });
    if (memo.size > 30) memo.clear();
    memo.set(id, plan);
  }
  tiles.forEach((t, k) => { if (plan[k][0]) t.style.setProperty('--lines', plan[k][0]); t.classList.toggle('signed', plan[k][1]) });
}
