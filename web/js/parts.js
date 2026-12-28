/* Building blocks for views. All outside text goes in as text, never as HTML. */
/* Requirements: R-ARC-5, R-CORE-6, R-CORE-8, R-FIG-3, R-READ-1 */
import {S, act, copy, fullText, message, named, pictureOf, wantFigures} from './store.js';
import * as w from './words.js';

export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') e.addEventListener('click', v);
    else if (k === 'vars') for (const [a, b] of Object.entries(v)) e.style.setProperty('--' + a, b);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter(c => c != null && c !== false));
  return e;
}
export const cls = (...a) => a.filter(Boolean).join(' ') || null;
const safe = u => /^https?:\/\//.test(u || '') ? u : null;
export const ext = (label, url, c, on) => h('a', {href: safe(url), target: '_blank', rel: 'noopener noreferrer', class: c, on}, label);
export const btn = (label, on, c, more) => h('button', {type: 'button', class: c, on, ...more}, label);
const key = k => h('kbd', {}, k);

/* The actions of an item. style: 'text' for quiet links, 'button' for buttons with their keys. */
export function actions(i, ctx, style = 'text') {
  const s = S(i.key), b = style === 'button', c = on => cls(b && 'b', on && 'on'), k = x => b && key(x);
  const flip = (name, on, label, shortcut) => btn([label, k(shortcut)], () => ctx.act(name, i), c(on), {'aria-pressed': String(!!on)});
  return h('div', {class: b ? 'btns' : 'acts'},
    i.url ? ext(['Open', k('o')], i.url, b ? 'b main' : null, () => act.open(i)) : btn(['Read', k('o')], () => ctx.read(i), b ? 'b main' : null),
    i.discussion && ext([w.discussion(i), k('h')], i.discussion.url, c()),
    flip('star', s.star, s.star ? 'Starred' : 'Star', 's'),
    i.full_url && flip('queue', s.queued, s.queued ? 'In NotebookLM' : 'NotebookLM', 'n'),
    ctx.asking !== i.key && btn([i.talked ? 'Investigate further' : 'Investigate', k('a')], () => ctx.ask(i), b ? 'b' : null, {title: named('Large, with Claude at the side')}),
    b && ctx.poster && btn([i.poster ? 'Poster' : 'Make a poster', k('p')], () => ctx.poster(i), 'b', {title: named('A large poster that teaches the topic, made by Claude from the whole source')}),
    flip('done', s.done, 'Done', 'e'),
    b && btn(['Hide', k('x')], () => ctx.act('hide', i), 'b'),
    b && ctx.dive && btn('Deep dive', () => ctx.dive(i), 'b', {title: 'Open a room about this topic'}));
}
export function picture(i, c) {
  if (!i.picture) return null;
  const f = i.figures[0], p = h('img', {src: pictureOf(i), alt: f?.caption || '', loading: 'lazy', decoding: 'async', class: cls('fig', i.kind === 'video' && 'film', c), width: f?.width, height: f?.height});
  p.addEventListener('error', () => p.remove());
  return p;
}
/* All figures with captions. A click shows one in full size. */
function gallery(i, ctx) {
  wantFigures(i);
  if (!i.figures.length) return i.figures_known || i.kind === 'video' ? null : h('p', {class: 'meta'}, 'Looking for figures…');
  return h('div', {class: 'figs'}, i.figures.map(f => {
    const p = h('img', {src: pictureOf(i, f.position), alt: '', loading: 'lazy', width: f.width, height: f.height}), e = h('figure', {}, h('button', {type: 'button', 'aria-label': 'Show in full size', on: () => zoom(i, f)}, p), (f.caption || ctx.point) && h('figcaption', {}, f.caption, ctx.point && btn(named('Show Claude'), () => ctx.point(i, f), 'link')));
    p.addEventListener('error', () => e.remove());
    return e;
  }));
}
function zoom(i, f) {
  const d = h('dialog', {id: 'zoom', 'aria-label': 'Figure'}, h('div', {class: 'top'}, h('button', {type: 'button', class: 'link', on: () => d.close()}, 'Close')), h('img', {src: pictureOf(i, f.position), alt: ''}), f.caption && h('p', {}, f.caption));
  d.addEventListener('close', () => { const t = d.querySelector('#toast'); if (t) document.body.append(t); d.remove() });
  document.body.append(d); d.showModal();
}
/* Text of a source or of Claude as headings, lists and paragraphs. A text that comes in one piece is cut after every few sentences, so that it can be read. */
export function readable(text) {
  const out = [];
  let parts = text.split(/\n{2,}/);
  if (parts.length === 1 && text.length > 700) { parts = ['']; for (const s of text.split(/(?<=[.!?][”"’)]?)\s+(?=[\p{Lu}“"‘(])/u)) { if (parts.at(-1).length > 420) parts.push(''); parts.push((parts.pop() + ' ' + s).trim()) } }
  for (const p of parts.map(x => x.trim()).filter(Boolean)) {
    if (p.startsWith('## ')) out.push(h('h4', {}, p.slice(3)));
    else if (/^- /.test(p)) { const l = p.split(/\n(?=- )/).map(x => h('li', {}, x.slice(2))); out.at(-1)?.tagName === 'UL' ? out.at(-1).append(...l) : out.push(h('ul', {}, l)) }
    else out.push(h('p', {}, p));
  }
  return out;
}
const texts = new Map(), loading = new Set();
/* big: the large window. It loads the full text by itself. */
export function detail(i, ctx, big) {
  if (big && (i.more_text || /^(article|substack|hn)$/.test(i.kind)) && !texts.has(i.key) && !loading.has(i.key)) { loading.add(i.key); fullText(i).then(t => { texts.set(i.key, t); const e = document.querySelector('#story .det>.txt'); if (e?.closest('.det').dataset.id === i.key) { e.replaceChildren(...readable(t)); e.nextElementSibling?.matches('.link') && e.nextElementSibling.remove() } }, () => {}) }
  const text = h('div', {class: 'txt'}, readable(texts.get(i.key) || i.body || 'The source sends only the title.'));
  return h('div', {class: 'det', 'data-id': i.key},
    h('p', {class: 'meta'}, w.KIND[i.kind] + ' · ' + w.meta(i)), h('h2', {}, i.title), i.author && h('p', {class: 'by'}, i.author),
    actions(i, ctx, 'button'), gallery(i, ctx), i.model && h('p', {class: 'meta facts'}, w.facts(i)),
    h('h3', {}, w.textLabel(i)), text,
    i.more_text && !texts.has(i.key) && btn('Show the full text', async e => { const b = e.currentTarget; try { texts.set(i.key, await fullText(i)); text.replaceChildren(...readable(texts.get(i.key))); b.remove() } catch { message('The text could not be loaded.') } }, 'link'),
    h('h3', {}, i.room ? 'Why it is in this room' : 'Why it was picked'),
    i.room ? h('p', {}, [i.room.why, i.room.facts.length > 0 && i.room.facts.join(', ') + '.'].filter(Boolean).join(' ') || 'Chosen by its numbers.') : h('table', {class: 'pts'}, h('tbody', {}, i.reasons.map(r => h('tr', {}, h('td', {}, w.reason(r)), h('td', {class: r.points < 0 ? 'neg' : null}, (r.points > 0 ? '+' : r.points < 0 ? '−' : '') + Math.abs(r.points)))),
      h('tr', {}, h('td', {}, 'Total, out of 10'), h('td', {}, String(i.score))))),
    i.links.length > 0 && [h('h3', {}, i.sources.length > 1 ? `One item, seen in ${i.sources.length} places` : 'Links'),
      h('div', {class: 'acts'}, i.links.map(l => ext(l.name, l.url)), i.url && btn('Copy link', async () => { if (await copy(i.url)) message('Link copied.') }))]);
}
export const itemBox = (tag, i, ctx, c, ...kids) => h(tag, {class: cls(c, ctx.current === i.key && 'cur', S(i.key).done && 'done', S(i.key).star && 'starred', S(i.key).queued && 'queued'), 'data-id': i.key}, ...kids);
