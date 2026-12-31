/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
/* View: every headline is fitted to its column by the width of its letters. Size = rank, weight and style = kind, width = the fit.
   The fit of a row is measured once and kept. A later drawing uses it while it builds the page, so nothing moves. */
import {actions, btn, h, itemBox, picture} from '../js/parts.js';
import {isSaved, S} from '../js/store.js';
import * as w from '../js/words.js';

export const view = {id: 'fit', name: 'A: Fitted', order: 4, version: '1', css: '/css/fit.css', detail: 'dialog',
  sections: [['AI news', ['news'], 4], ['Papers', ['hf', 'arxiv'], 4], ['Articles and newsletters', ['article', 'substack', 'newsletter'], 4], ['Models', ['model'], 4], ['Videos', ['video'], 4], ['Hacker News', ['hn'], 4]],
  today: (items, ctx) => [
    house('h1', 'f-mast', 'The Newsroom'),
    h('p', {class: 'f-bar'}, h('span', {}, ctx.title), h('span', {}, ctx.summary)), ctx.notice,
    edition(items, ctx),
    h('section', {class: 'f-end'}, items.length > 0 && house('h2', 'f-close', ctx.title.startsWith('The last') ? 'End of the list' : 'End of today’s edition'), ctx.end),
    ctx.sections.map(s => h('section', {class: 'f-sec'}, h('div', {class: 'f-head'}, h('h2', {}, s.name), btn('See all', () => ctx.seeAll(s.kinds), 'link', {'aria-label': 'See all: ' + s.name})), rows(s.items, ctx)))],
  items: (items, ctx) => rows(items, ctx),
  after: root => settle(root)};

/* ---------- voices ---------- */
const VOICE = {news: 'article', article: 'article', substack: 'column', newsletter: 'column', hf: 'paper', arxiv: 'paper', video: 'video', hn: 'forum', model: 'model'};
// narrowest, widest and most comfortable width of the letters, in percent
const RANGE = {article: [56, 150, 86], column: [56, 150, 90], paper: [56, 150, 90], video: [62, 125, 88], forum: [62, 125, 96], model: [62, 125, 100], house: [50, 150, 150]};

/* ---------- building ---------- */
/* One, two, three, four, and then fours. No row has only one headline, except the first. */
function edition(items, ctx) {
  const out = [];
  for (let i = 0, want = 1; i < items.length; want = Math.min(want + 1, 4)) {
    const rest = items.length - i, c = rest - want === 1 && want > 2 ? want - 1 : Math.min(want, rest);
    out.push(row(items.slice(i, i + c), ctx, i + 1, c)); i += c;
  }
  return out;
}
const rows = (items, ctx) => Array.from({length: Math.ceil(items.length / 4)}, (_, k) => row(items.slice(k * 4, k * 4 + 4), ctx, 0, 4));
function row(items, ctx, rank, n) {
  const r = h('div', {class: 'f-row'}, items.map((i, k) => tile(i, ctx, rank && rank + k)));
  r.fit = {n, rank, key: JSON.stringify([rank, n, items.map(i => [i.key, i.title, (i.body || '').length, i.author, i.picture && !broken.has(i.key) ? size(i) : 0])])};
  if (page.W) { columns(r); recall(r) }
  return r;
}
const broken = new Set();
const size = i => { const f = i.figures[0]; return f ? [f.width, f.height, (f.caption || '').length] : 1 };
const tidy = t => (t || '').trim().replace(/\s+([;,.:)…])(?=[\s;,.:)]|$)/g, '$1').replace(/\(\s+/g, '(');   // stray spaces from the text extraction
function tile(i, ctx, rank) {
  const lead = rank === 1, voice = VOICE[i.kind] || 'article', s = S(i.key), t = btn(i.title || 'Untitled', () => ctx.show(i), 't');
  const marks = [s.done && 'Read', isSaved(i) && 'Saved'].filter(Boolean).join(', ');
  let text = tidy(i.body);
  if (lead && text.length > 900) text = text.slice(0, 900).replace(/\s+\S*$/, '') + '…';
  const fig = figure(i, ctx), person = i.author && i.kind !== 'model' && !i.sources.some(x => x.includes(i.author)) ? i.author : '';
  const under = [fig, text && h('p', {class: 'f-text'}, text),
    h('div', {class: 'f-foot'}, person && h('p', {class: 'f-by'}, person), h('p', {class: 'why'}, w.why(i)), h('p', {class: 'meta', 'data-url': i.url || ''}, w.meta(i)), actions(i, ctx))];
  const e = itemBox('article', i, ctx, ['f-tile', 'f-' + voice, lead && 'f-lead', !fig && 'f-nopic'].filter(Boolean).join(' '),
    h('p', {class: 'kind'}, h('b', {}, w.KIND[i.kind]), marks && h('span', {}, marks)), h(rank ? 'h2' : 'h3', {class: 'f-title'}, t), lead ? h('div', {class: 'f-under'}, under) : under);
  e.fit = {voice, rank, title: t, parts: pieces(i.title), text: e.querySelector('.f-text')};
  return e;
}
/* The figure is the window into an item: whole, in its own colours, on white. Only stills of videos fill their frame. */
function figure(i, ctx) {
  const p = !broken.has(i.key) && picture(i);
  if (!p) return null;
  const f = i.figures[0], film = i.kind === 'video', e = h('figure', {class: film ? 'f-pic f-film' : 'f-pic'}, p, !film && f?.caption && h('figcaption', {}, f.caption));
  if (!film && f?.width && f?.height) e.style.setProperty('--ratio', Math.max(1.25, Math.min(3.2, f.width / f.height)).toFixed(3));
  p.addEventListener('click', () => ctx.show(i));
  p.addEventListener('error', () => { broken.add(i.key); const r = e.closest('.f-row'); e.closest('.f-tile')?.classList.add('f-nopic'); e.remove(); if (r?.isConnected) { r.fit.key += '-' + i.key; settle(document.querySelector('#page')) } });
  return e;
}
/* One thin line across the page, wide on a desktop, narrow on a phone. */
function house(tag, c, text) {
  const e = h(tag, {class: 'f-house ' + c}, text);
  e.fit = {voice: 'house', title: e, parts: pieces(text), text: null, key: text};
  if (page.W && kept.has(text)) put(e, kept.get(text));
  return e;
}

/* ---------- measuring words ---------- */
// A line may break after a space, and in long names after a hyphen or slash.
const pieces = t => (t || 'Untitled').trim().split(/\s+/).flatMap((x, i) => (x.length > 12 ? x.split(/(?<=[-/_])(?=.)/) : [x]).map((s, j) => ({s, sp: j === 0 && i > 0})));
const STEPS = 13, words = new Map(), splits = new Map();
const stops = v => { const [a, b] = RANGE[v]; return Array.from({length: STEPS}, (_, i) => a + (b - a) * i / (STEPS - 1)) };
/* Every word once per voice, at several widths, at 100 px. */
function measure(list) {
  const todo = [], probe = h('div', {class: 'f-probe', 'aria-hidden': 'true'});
  for (const {voice, parts} of list) for (const s of [...parts.map(p => p.s), '\u00a0']) {
    const k = voice + '|' + s;
    if (words.has(k)) continue;
    words.set(k, []);
    const box = h('div', {class: voice === 'house' ? 'f-house' : 'f-' + voice}), inner = h('div', {class: voice === 'house' ? null : 'f-title'});
    for (const x of stops(voice)) { const e = h('span', {vars: {w: x + '%'}}, s); inner.append(e); todo.push([k, e]) }
    box.append(inner); probe.append(box);
  }
  if (!todo.length) return;
  document.body.append(probe);
  for (const [k, e] of todo) words.get(k).push(e.getBoundingClientRect().width / 100);
  probe.remove();
}
function lineAt(v, parts, a, b, k) {
  let x = 0;
  for (let i = a; i < b; i++) x += words.get(v + '|' + parts[i].s)[k] + (i > a && parts[i].sp ? words.get(v + '|\u00a0')[k] : 0);
  return x;
}
/* The width value that makes this line `target` em long. */
function solve(v, parts, a, b, target) {
  const st = stops(v);
  let prev = lineAt(v, parts, a, b, 0);
  if (target <= prev) return st[0] - (prev - target) / prev * 100;
  for (let k = 1; k < STEPS; k++) {
    const cur = lineAt(v, parts, a, b, k);
    if (target <= cur) return st[k - 1] + (st[k] - st[k - 1]) * (target - prev) / (cur - prev);
    prev = cur;
  }
  return st[STEPS - 1] + (target - prev) / prev * 100;
}
/* The most even split into n lines, so that neighbouring lines get similar widths. */
function split(v, parts, n) {
  const id = v + n + '|' + parts.map(p => p.s).join(' ');
  if (splits.has(id)) return splits.get(id);
  const N = parts.length, L = (a, b) => lineAt(v, parts, a, b, 5), avg = L(0, N) / n;
  const cost = Array.from({length: n + 1}, () => Array(N + 1).fill(Infinity)), from = cost.map(r => r.slice());
  cost[0][0] = 0;
  for (let l = 1; l <= n; l++) for (let j = l; j <= N; j++) for (let i = l - 1; i < j; i++) {
    const c = cost[l - 1][i] + (L(i, j) - avg) ** 2;
    if (c < cost[l][j]) { cost[l][j] = c; from[l][j] = i }
  }
  const cuts = [N];
  for (let l = n, j = N; l > 0; l--) { j = from[l][j]; cuts.unshift(j) }
  splits.set(id, cuts);
  return cuts;
}
/* Chooses size, number of lines and widths. With `height`: fill this height, but stay under `most` times the size. */
function fit(v, parts, W, px, lead, height, most) {
  const [lo, hi, easy] = RANGE[v];
  let best = null;
  for (let n = 1; n <= Math.min(parts.length, 9); n++) {
    const cuts = split(v, parts, n);
    for (let f = -9; f <= (height ? 24 : 12); f++) {
      const s = px * 1.03 ** f, ws = [];
      if (height && (n * s * lead > height || s > px * most)) break;
      let cost = height ? ((height - n * s * lead) / height * 6) ** 2 : (Math.log(s / px) * 5) ** 2;
      for (let l = 0; l < n; l++) {
        const x = solve(v, parts, cuts[l], cuts[l + 1], W / s);
        ws.push(x);
        cost += ((x - easy) / (x < easy ? 22 : 45)) ** 2 / n;   // squeezing reads worse than stretching
        if (x < lo) cost += 4 + (lo - x) ** 2;
        if (x > hi) cost += 2.5 + (x - hi) / 12;
      }
      cost += ((Math.max(...ws) - Math.min(...ws)) / 45) ** 2;
      if (!best || cost < best.cost) best = {cost, s, n, cuts, w: ws, lead};
    }
  }
  return best && final(v, parts, W, best);
}
/* Nothing passes the right edge: if a line is too long even at the narrowest width, the size gives way. */
function final(v, parts, W, r) {
  const [lo, hi] = RANGE[v], longest = Math.max(...r.w.map((_, l) => lineAt(v, parts, r.cuts[l], r.cuts[l + 1], 0))), s = Math.min(r.s, W / longest);
  const ws = r.w.map((x, l) => s < r.s ? solve(v, parts, r.cuts[l], r.cuts[l + 1], W / s) : x);
  return {s, n: r.n, lead: r.lead, W, open: ws.map(x => x > hi), w: ws.map(x => Math.max(lo, Math.min(hi, x))),
    lines: ws.map((_, l) => parts.slice(r.cuts[l], r.cuts[l + 1]).map((p, i) => (i && p.sp ? ' ' : '') + p.s).join('') + (l < r.n - 1 && parts[r.cuts[l + 1]].sp ? ' ' : ''))};
}

/* ---------- placing ---------- */
const page = {vw: 0, W: 0}, kept = new Map();
/* Puts a kept or new result on an element. This reads nothing from the page. */
function put(e, r) {
  const f = e.fit;
  f.now = r;
  f.title.classList.add('f-set');
  f.title.style.setProperty('--size', r.s.toFixed(2) + 'px');
  f.title.style.setProperty('--lead', r.lead);
  f.title.replaceChildren(...r.lines.map((x, l) => h('span', {class: 'f-ln', vars: {w: r.w[l].toFixed(2) + '%', ...(r.ls && {ls: r.ls[l]})}}, x)));
  if (r.show && f.text) show(e, r.show);
  if (r.short) e.classList.add('f-short');
}
const show = (e, n) => { e.fit.show = n; e.fit.text.style.setProperty('--lines', n) };
/* The last pixel of each line goes into letter spacing. */
function trueUp(list) {
  const jobs = [], r = document.createRange();
  for (const e of list) [...e.fit.title.children].forEach((ln, l) => { r.selectNodeContents(ln); jobs.push([e.fit.now, ln, l, e.fit.now.W - r.getBoundingClientRect().width]) });
  for (const [x, ln, l, d] of jobs) {
    const cap = x.s * .05, v = x.open[l] && d >= 0 ? '0px' : Math.max(-cap, Math.min(cap, d / ln.textContent.trim().length)).toFixed(3) + 'px';
    (x.ls ||= [])[l] = v; ln.style.setProperty('--ls', v);
  }
}
function columns(r) {
  const f = r.fit, c = f.cols = page.vw < 700 ? 1 : page.vw < 1100 ? Math.min(f.n, 2) : f.n;
  r.style.setProperty('--cols', c);
  r.classList.toggle('f-one', c === 1); r.classList.toggle('f-big', c === 2 && f.rank === 2);
  [...r.children].forEach((t, i) => t.classList.toggle('f-edge', i % c === 0));
}
function recall(r) {
  const k = kept.get(r.fit.key);
  if (k) [...r.children].forEach((t, i) => put(t, k[i]));
  return r.fit.done = !!k;
}
function sizeFor(rank, cols, W) {
  if (rank === 1) return Math.max(46, Math.min(116, W * .07));
  if (cols === 1) return !rank ? 27 : rank <= 3 ? 38 : rank <= 6 ? 33 : 29;
  if (rank && rank <= 3) return Math.max(34, Math.min(60, W * .083));
  if (rank && rank <= 6) return Math.max(29, Math.min(44, W * .092));
  return rank ? Math.max(25, Math.min(34, W * .098)) : Math.max(23, Math.min(29, W * .082));
}
function setHouse(e, W) {
  const p = e.fit.parts, px = e.classList.contains('f-mast') ? Math.min(72, W * .17) : Math.min(40, W * .115), at = k => lineAt('house', p, 0, p.length, k);
  W += .07 * Math.max(px, W / at(STEPS - 1));   // the stems stand on the margins, not the space around them
  const n = W / at(0) < px ? 2 : 1, cuts = split('house', p, n), s = n === 1 ? Math.max(px, W / at(STEPS - 1)) : px;
  put(e, final('house', p, W, {s, n, cuts, lead: 1, w: Array.from({length: n}, (_, l) => solve('house', p, cuts[l], cuts[l + 1], W / s))}));
}
function setRow(r, widths) {
  const {cols} = r.fit, list = [...r.children];
  list.forEach((t, k) => {
    const f = t.fit;
    f.W = widths[k]; f.px = sizeFor(f.rank, cols, f.W); f.lead = f.voice === 'video' || f.rank === 1 ? 1.02 : 1.08;
    put(t, fit(f.voice, f.parts, f.W, f.px, f.lead));
    if (f.text) show(t, f.rank === 1 ? (page.vw < 700 ? 7 : 14) : f.rank && f.rank <= 3 ? 5 : f.rank ? 4 : 3);
  });
  if (cols === 1) {
    const f = list[0].fit, pic = f.rank === 1 && page.vw >= 700 && page.vw < 1100 && list[0].querySelector('.f-pic');
    if (pic && f.text) show(list[0], Math.max(6, Math.floor((pic.clientHeight - 100) / parseFloat(getComputedStyle(f.text).lineHeight))));
    return;
  }
  /* Tiles of a row end level: a shorter one gets a larger headline, then more text. Twice, because a tile can still raise the row. */
  for (const t of [...list, ...list]) {
    const f = t.fit, foot = t.querySelector('.f-foot'), most = f.text ? 1.3 : 1.6;
    const gap = () => foot.getBoundingClientRect().top - foot.previousElementSibling.getBoundingClientRect().bottom;
    const grow = g => { const now = f.now.n * f.now.s * f.now.lead, x = fit(f.voice, f.parts, f.W, f.px, f.lead, now + g - 2, most); if (x && x.n * x.s * x.lead > now) { put(t, x); return true } };
    let g = gap();
    if (g > 110 && grow(g)) g = gap();
    if (f.text && g > 20) {
      const lh = parseFloat(getComputedStyle(f.text).lineHeight), shown = Math.round(f.text.clientHeight / lh), add = Math.min(Math.floor(g / lh), Math.round(f.text.scrollHeight / lh) - shown);
      if (add > 0) { show(t, shown + add); g = gap() }
    }
    if (g > 26 && grow(g)) g = gap();
    f.short = g > 45;
  }
  // What is still much too short ends early, like a short column. Better than a hole in the middle.
  for (const t of list) if (t.fit.short) t.classList.add('f-short');
}

/* ---------- after each drawing ---------- */
let fonts = null, ready = false, scroll = 0;
addEventListener('scroll', () => { scroll = scrollY }, {passive: true});
function settle(root) {
  if (!ready) {
    fonts ||= Promise.all(['200 20px "NR Serif"', '500 20px "NR Italic"', '400 20px "NR Sans"', '400 20px "NR Text"'].map(f => document.fonts.load(f)))
      .then(l => { ready = l.every(x => x.length); if (ready && document.body.classList.contains('view-fit')) settle(document.querySelector('#page')) }, () => {});
    return;
  }
  const all = [...root.querySelectorAll('.f-row')], lines = [...root.querySelectorAll('.f-house')];
  if (!all.length && !lines.length) return;
  const at = scroll, vw = document.documentElement.clientWidth, W = (all[0] || lines[0].parentNode).clientWidth;
  if (vw !== page.vw || W !== page.W || kept.size > 300) { Object.assign(page, {vw, W}); kept.clear(); all.forEach(r => { columns(r); r.fit.done = false }) }
  const todo = all.filter(r => !r.fit.done && !recall(r)), heads = lines.filter(e => !kept.has(e.fit.key));
  if (!todo.length && !heads.length) return;
  measure([...heads.map(e => e.fit), ...todo.flatMap(r => [...r.children].map(t => t.fit))]);
  const widths = todo.map(r => [...r.children].map(t => t.clientWidth));
  heads.forEach(e => setHouse(e, W));
  todo.forEach((r, k) => setRow(r, widths[k]));
  trueUp([...heads, ...todo.flatMap(r => [...r.children])]);
  heads.forEach(e => kept.set(e.fit.key, e.fit.now));
  for (const r of todo) { kept.set(r.fit.key, [...r.children].map(t => ({...t.fit.now, show: t.fit.show, short: t.fit.short}))); r.fit.done = true }
  if (scrollY < at) scrollTo(0, at);   // the page was shorter for a moment
}
