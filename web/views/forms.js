/* View: every kind of item in the form it has in print. A paper is a first page, a model a table, an essay is signed, a discussion is as large as its comment count. */
/* @relation(R-CORE-7, R-ARC-2, R-ARC-3, R-ARC-4, R-ARC-5, scope=file) */
import {actions, btn, h, itemBox, picture} from '../js/parts.js';
import {S} from '../js/store.js';
import * as w from '../js/words.js';

export const view = {id: 'forms', name: 'B: Own forms', order: 5, version: '1', css: '/css/forms.css', detail: 'dialog',
  sections: [['AI news', ['news'], 6], ['Papers', ['hf', 'arxiv'], 6], ['Models', ['model'], 5], ['Articles and essays', ['article', 'substack', 'newsletter'], 6], ['Videos', ['video'], 3], ['Discussions', ['hn'], 5]],
  today: (items, ctx) => [cover(items, ctx), ctx.notice,
    items.length > 0 && h('div', {class: 'f-grid'}, tile(items[0], ctx, 12, true), rows(items.slice(1), ctx)),
    ctx.end,
    ctx.sections.map(s => { const five = s.kinds.length === 1 && FIVE.has(s.kinds[0]);
      return h('section', {class: 'f-section'}, h('h2', {}, s.name, btn('See all', () => ctx.seeAll(s.kinds), 'link')),
        h('div', {class: 'f-grid' + (five ? ' f-five' : ''), vars: {n: Math.max(3, s.items.length)}}, rows(s.items, ctx, five ? 5 : 3))) })],
  items: (items, ctx) => h('div', {class: 'f-grid'}, rows(items, ctx)),
  after: root => fit(root)};

const FIVE = new Set(['model', 'hn']);
const FORM = {news: 'article', article: 'article', hf: 'paper', arxiv: 'paper', substack: 'essay', newsletter: 'essay', video: 'video', model: 'model', hn: 'talk'};
const LABEL = {hf: 'Paper, Hugging Face', arxiv: 'Paper, arXiv'}, SHORT = {hf: 'Paper', arxiv: 'Paper', hn: 'Discussion'};
const formOf = i => FORM[i.kind] || 'article';

/* ---------- the cover: the name and the contents of the day ---------- */
let unfolded = false;
function cover(items, ctx) {
  const toc = h('details', {class: 'f-toc', open: unfolded || innerWidth > 700}, h('summary', {}, 'In this edition'),
    h('ol', {}, items.map(i => h('li', {class: S(i.key).done ? 'f-read' : null}, btn([h('span', {class: 'f-k'}, SHORT[i.kind] || w.KIND[i.kind]), h('span', {class: 'f-n'}, i.title), h('span', {'aria-label': S(i.key).done ? 'read' : null}, S(i.key).done ? '✓' : '')], () => jump(i, ctx), null, {title: i.title})))));
  toc.addEventListener('toggle', () => { if (innerWidth <= 700) unfolded = toc.open });
  return h('div', {class: 'f-cover'}, h('div', {class: 'f-name'}, h('h1', {}, 'The Newsroom'), h('p', {}, h('span', {}, ctx.title), h('span', {}, ctx.summary))), items.length > 0 && toc);
}
function jump(i, ctx) {
  ctx.select(i);
  const t = document.querySelector(`#page .f-tile[data-id="${CSS.escape(i.key)}"]`);
  t?.scrollIntoView({block: 'start'}); t?.querySelector('.t')?.focus({preventScroll: true});
}

/* ---------- parts ---------- */
const clean = s => (s || '').replace(/~/g, ' ').replace(/(\w)--(\w)/g, '$1–$2').replace(/\s+/g, ' ').replace(/ ([,;.)])(?=[\s.,;:)]|$)/g, '$1').replace(/\( /g, '(').replace(/ …$/, '…').trim();
const publication = i => (i.sources[0] || '').replace(/\s*\([^)]*\)\s*$/, '');
const src = (...p) => p.some(Boolean) && h('p', {class: 'f-src'}, p.filter(Boolean).join(', '));
const head = i => h('p', {class: 'f-head'}, h('b', {}, LABEL[i.kind] || w.KIND[i.kind]), h('time', {datetime: i.published.slice(0, 10)}, w.day(i.published)));
function title(i, ctx) {
  /* Short compounds stay on one line. A model name breaks only after a hyphen. */
  const text = i.kind === 'model' ? i.title.split(/(?<=-)/).flatMap((p, k) => [k > 0 && h('wbr'), p.replace(/-/g, '‑')]) : i.title.replace(/\S+/g, x => x.length < 17 ? x.replace(/-/g, '‑') : x);
  return h('h3', {}, btn(h('span', {class: 'f-clamp'}, h('span', {class: 'f-m'}, text)), () => ctx.show(i), 't', {title: i.title}));
}
/* Yellow marks the words that made the newsroom pick the item. */
function why(i) {
  const words = [...i.topics].sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return h('p', {class: 'why'}, 'Why: ', (w.why(i) || 'its score.').split(new RegExp('(' + [...words, 'Number \\d+ of Hugging Face’s trending models'].join('|') + ')')).map((t, k) => k % 2 ? h('mark', {}, t) : t));
}
/* Pictures are kept between two drawings, so that they do not blink. */
const figures = new Map(), broken = new Set();
function figure(i, caption) {
  if (!i.picture || broken.has(i.key)) return null;
  const f = i.figures[0], id = [i.key, f?.width, f?.height, f?.caption].join('|');
  if (figures.has(id)) return figures.get(id);
  const p = picture(i), text = f?.caption || caption, ratio = f?.width && f?.height ? f.width / f.height : 1.6;
  const e = h('figure', {}, h('div', {class: 'f-plate', vars: {ratio: i.kind === 'video' ? 1.778 : Math.min(3.2, Math.max(1.2, ratio)).toFixed(3)}}, p), text && h('figcaption', {}, text));
  p.addEventListener('error', () => { broken.add(i.key); figures.delete(id); e.closest('.f-tile')?.classList.remove('f-pic'); e.remove(); again() });
  if (figures.size > 300) figures.clear();
  figures.set(id, e);
  return e;
}
/* A text that fills the room of its tile. What was measured before is used at once. */
const full = new WeakMap(), last = new Map();
function fill(i, text, min, c = '') {
  if (!text) return null;
  const was = last.get(i.key), p = h('p', {}, was?.text ?? text), e = h('div', {class: 'f-fill ' + c, 'data-min': min}, p);
  if (was?.min) e.style.setProperty('--min', was.min);
  full.set(p, text);
  return e;
}

/* ---------- the form of each kind: [picture, ...words] ---------- */
const forms = {
  article: (i, ctx) => [figure(i, 'Picture: ' + publication(i)), title(i, ctx), src(i.author !== publication(i) && i.author, publication(i), w.length(i)), fill(i, clean(i.body), 4)],
  paper(i, ctx) {
    const t = clean(i.body);
    return [figure(i), title(i, ctx), src(i.author || i.sources.join(' and ')), t && h('p', {class: 'f-abs'}, 'Abstract'), fill(i, t, 5)];
  },
  essay(i, ctx) {
    const pub = publication(i), by = i.author || pub;
    return [figure(i), h('p', {class: 'f-sign'}, by), src(by !== pub && pub, w.length(i)), title(i, ctx), fill(i, clean(i.body), 4)];
  },
  video(i, ctx) {
    const [intro, chapters] = film(clean(i.body)), few = chapters.length <= 4;   // the longer part takes the spare room
    return [figure(i), title(i, ctx), src(i.author || i.sources[0]), fill(i, intro, chapters.length ? 3 : 5, chapters.length && !few ? 'f-still' : ''),
      chapters.length > 0 && h('div', {class: 'f-chap' + (few && intro ? ' f-still' : ''), 'data-min': 4}, h('ol', {'aria-label': 'Chapters'}, chapters.map(c => h('li', {}, c.map(x => h('span', {}, x))))))];
  },
  model(i, ctx) {
    const m = i.model, row = (k, v) => v && h('div', {}, h('dt', {}, k), h('dd', {}, v)), num = v => v && v.toLocaleString('en-GB');
    return [figure(i, 'From the model card'), title(i, ctx), src(i.author, i.sources[0]), m && h('dl', {}, row('Task', m.task?.replaceAll('-', ' ')), row('Licence', m.licence), row('Likes', num(m.votes)), row('Downloads, 30 days', num(m.downloads))), fill(i, clean(i.body), 4)];
  },
  talk(i, ctx) {
    let host = ''; try { host = new URL(i.url).hostname.replace(/^www\./, '') } catch {}
    const c = i.discussion?.comments || 0, points = i.reasons.find(r => r.code === 'readers')?.hn;
    return [figure(i, host && 'From ' + host), title(i, ctx), src(host), fill(i, clean(i.body), 3), i.discussion && h('p', {class: 'f-count'}, h('strong', {}, c.toLocaleString('en-GB')), h('span', {}, (c === 1 ? 'comment' : 'comments') + (points ? `, ${points.toLocaleString('en-GB')} points` : ''))), c > 0 && squares(i, c)];
  }};
function film(raw) {
  const cut = raw.search(/\b(Timestamps:?|Chapters:?)\s+\d+:\d\d/), chapters = [];
  const intro = (cut < 0 ? raw : raw.slice(0, cut)).replace(/(^|[.!?] |\/\S* )[^.!?]*?: https?:\/\/\S+/g, '$1').replace(/^(?:[^:]{0,60}: )?https?:\/\/\S+\s*/, '').trim();
  if (cut >= 0) {
    const parts = raw.slice(cut).replace(/ References\b.*$/i, '').split(/\s(?=\d{1,2}:\d\d(?::\d\d)?\s)/).slice(1);
    if (parts.at(-1)?.endsWith('…')) parts.pop();       // cut off in the middle
    for (const p of parts) { const m = /^(\S+)\s+(.*)$/.exec(p); if (m) chapters.push([m[1].replace(/^00:/, '').replace(/^0(\d:)/, '$1'), m[2]]) }
  }
  return chapters.length > 1 ? [intro, chapters] : [intro, []];
}
/* One square for each comment. Kept between two drawings, like the pictures. */
const fields = new Map();
function squares(i, n) {
  const id = i.key + n;
  if (!fields.has(id)) fields.set(id, h('div', {class: 'f-field', 'data-n': n, role: 'img', 'aria-label': `One square for each of ${n} comments`}));
  return fields.get(id);
}

function tile(i, ctx, span, lead) {
  const form = formOf(i), [pic, ...words] = forms[form](i, ctx), was = last.get(i.key), foot = [why(i), actions(i, ctx)];
  const stamp = form === 'paper' && h('span', {class: 'f-stamp', 'aria-hidden': 'true'}, `${i.key.startsWith('arxiv:') ? 'arXiv:' + i.key.slice(6) : i.sources[0]}\u2002 ${w.day(i.published)} ${i.published.slice(0, 4)}`);
  let parts;
  if (lead) parts = [h('div', {class: 'f-open'}, pic, h('div', {class: 'f-words'}, words, foot))];
  else if (form === 'article' || form === 'video') parts = [pic, words, foot];                    // the picture opens the tile
  else if (form === 'essay') parts = [words.slice(0, 2), pic, words.slice(2), foot];              // after the signature
  else if (form === 'model') parts = [words.slice(0, 3), h('div', {class: 'f-rest'}, pic, words[3]), foot];
  else parts = [words.slice(0, 2), pic, words.slice(2), foot];                                    // after title and authors
  const e = itemBox('article', i, ctx, `f-tile f-${form}` + (lead ? ' f-lead' : '') + (pic ? ' f-pic' : '') + (was?.step || ''), stamp, head(i), parts);
  if (!e.querySelector('.f-fill,.f-chap,.f-field')) e.classList.add('f-bare');
  e.style.setProperty('--span', span);
  return e;
}

/* Rows of three. The widths follow the needs of the kinds and always make 12 columns. */
const NEED = {article: 5, essay: 4, video: 4, paper: 4, model: 3, talk: 3};
function widths(row) {
  if (row.length < 3) return row.map(() => 12 / row.length);
  if (row.length > 3) return row.map(() => 3);            // only in a row of five, where the style sheet decides
  const l = row.map(i => NEED[formOf(i)]);
  for (let d = 12 - l.reduce((a, b) => a + b); d; d -= Math.sign(d)) l[l.indexOf(d > 0 ? Math.min(...l) : Math.max(...l))] += Math.sign(d);
  return l;
}
function rows(items, ctx, size = 3) {
  const out = [];
  for (let a = 0; a < items.length;) {
    const rest = items.length - a, n = size === 3 && rest === 4 ? 2 : Math.min(size, rest), row = items.slice(a, a + n), l = widths(row);
    row.forEach((i, k) => out.push(tile(i, ctx, l[k])));
    a += n;
  }
  if (out.length % 2) out.at(-1).classList.add('f-wide');   // for two columns
  return out;
}

/* ---------- fitting: a text takes the lines that its row leaves, and ends at a word ----------
   Runs after every drawing, before the browser paints. Line counts and cuts are remembered, so a repeated run only reads a few heights. */
const CELL = 13, needs = new Map(), cuts = new Map();
let page = null, fonts = 0;
const again = () => { if (page?.isConnected && document.body.classList.contains('view-forms')) fit(page) };
const cut = (t, n) => t.slice(0, n).join(' ').replace(/[\s.,;:…(]+$/, '') + '…';
function fit(root) {
  page = root;
  if (needs.size > 3000) { needs.clear(); cuts.clear() }
  const wide = innerWidth > 700, table = innerWidth >= 1100, tiles = [...root.querySelectorAll('.f-tile')];
  const texts = tiles.flatMap(t => [...t.querySelectorAll('.f-fill')].map(e => ({t, e, p: e.firstChild, key: t.dataset.id, step: '', free: !t.matches('.f-lead:not(.f-pic)')})));
  const chapters = [...root.querySelectorAll('.f-chap')], fs = [...root.querySelectorAll('.f-field')];
  for (const t of tiles) t.classList.remove('f-roomy', 'f-more');
  const fw = fs.map(f => f.clientWidth);
  fs.forEach((f, k) => f.style.setProperty('--fh', Math.ceil(f.dataset.n / Math.max(1, Math.floor(fw[k] / CELL))) * CELL + 'px'));
  for (const c of chapters) c.style.setProperty('--min', Math.min(c.firstChild.children.length, c.dataset.min) * 28 + 'px');
  const measure = l => {
    for (const x of l) { x.lh = parseFloat(getComputedStyle(x.p).lineHeight); x.id = [fonts, x.key, x.e.clientWidth, x.step, x.lh].join('|') }
    const fresh = l.filter(x => !needs.has(x.id));
    for (const x of fresh) x.p.textContent = full.get(x.p);
    for (const x of fresh) needs.set(x.id, Math.round(x.p.scrollHeight / x.lh));
    for (const x of l) { x.need = needs.get(x.id); x.min = Math.min(+x.e.dataset.min + (wide ? 0 : 1), x.need) * x.lh + 'px'; x.e.style.setProperty('--min', x.min) }
  };
  measure(texts);
  if (wide) for (const step of [' f-roomy', ' f-more']) {
    const spare = texts.filter(x => x.free && !x.t.matches('.f-lead') && !(table && x.t.closest('.f-five')) && x.e.clientHeight - x.need * x.lh > 60);
    for (const x of spare) { x.step += step; x.t.classList.add(step.trim()) }
    measure(spare);
  }
  for (const x of texts) x.lines = Math.floor((x.e.clientHeight + 1) / x.lh);
  const room = chapters.map(c => c.clientHeight), fh = fs.map(f => f.clientHeight);
  for (const x of texts) {
    const text = full.get(x.p), id = x.id + '|' + x.lines;
    if (!x.free || x.need <= x.lines) x.text = text;
    else if (!cuts.has(id)) {
      const words = text.split(' '), max = x.lines * x.lh + 2;
      let lo = 1, hi = words.length;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; x.p.textContent = cut(words, m); if (x.p.scrollHeight <= max) lo = m; else hi = m - 1 }
      cuts.set(id, cut(words, lo));
    }
    x.text ??= cuts.get(id);
    if (x.p.textContent !== x.text) x.p.textContent = x.text;
    last.set(x.key, {min: x.min, step: x.step, text: x.text});
  }
  chapters.forEach((c, k) => [...c.firstChild.children].forEach((li, n) => { li.hidden = (n + 1) * 28 > room[k] + 1 }));
  fs.forEach((f, k) => draw(f, fw[k], fh[k]));
}
/* In a row of discussions all squares have one size, so that they compare. A single one may fill its tile. */
function draw(f, W, H) {
  const n = +f.dataset.n, id = W + 'x' + H + !!f.closest('.f-five');
  if (!W || f.dataset.drawn === id) return;
  let c = CELL;
  if (!f.closest('.f-five')) while (c < 20 && Math.ceil(n / Math.floor(W / (c + .25))) * (c + .25) <= H) c += .25;
  const cols = Math.floor(W / c), lines = Math.ceil(n / cols), s = Math.round(c * .72), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  let d = ''; for (let k = 0; k < n; k++) d += `M${k % cols * c} ${(lines - 1 - Math.floor(k / cols)) * c}h${s}v${s}h-${s}z`;
  svg.setAttribute('width', cols * c); svg.setAttribute('height', lines * c - 3); p.setAttribute('d', d); svg.append(p);
  f.replaceChildren(svg); f.dataset.drawn = id;
}
/* Line counts change once, when the fonts of this view have arrived. */
document.fonts?.addEventListener('loadingdone', () => { fonts++; again() });
/* Paper has its own width: print gets the whole text, and the print rule cuts it. */
addEventListener('beforeprint', () => { if (page) for (const p of page.querySelectorAll('.f-fill p')) p.textContent = full.get(p) });
addEventListener('afterprint', again);
