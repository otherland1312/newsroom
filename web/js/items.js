/* What the reader can do with an item. The server sends it from the files in backend/newsroom/items (R-ARC-9). */
/* @relation(R-ARC-9, R-CORE-9, scope=file) */
import {S, act, change, copy, isSaved, message, named, store} from './store.js';
import {btn, ext, h} from './parts.js';

export const kindOf = i => store.kinds[i.kind] || {...store.kinds.article, name: i.kind};
/* The parts of an item that an action can name. */
const fields = i => ({url: i.url, full: i.full_url, pdf: /\.pdf$|arxiv\.org\/pdf\//.test(i.full_url || '') ? i.full_url : '', discussion: i.discussion?.url, comments: i.discussion?.comments, title: i.title, author: i.author,
  arxiv: /^arxiv:/.test(i.key) ? i.key.slice(6) : '', model: i.kind === 'model' ? /huggingface\.co\/([\w.-]+\/[\w.-]+)/.exec(i.url || '')?.[1] : ''});
const fill = (t, f, part = x => x) => (t || '').replace(/\{(\w+)\}/g, (_, k) => t === `{${k}}` ? f[k] ?? '' : part(String(f[k] ?? '')));
const can = (a, f) => a.needs.every(k => f[k] != null && f[k] !== '');
const isOn = (a, i) => a.do === 'mark' && (a.mark === 'star' ? isSaved(i) : !!S(i.key)[a.mark]);
/* run: what the page adds, {collect(), ask(i, question), room(i), read(i)} */
export function run(id, i, page) {
  const a = store.actions[id], f = fields(i);
  if (!can(a, f)) return id === 'open' ? page.read(i) : message(a.missing || 'This is not possible with this item.');
  if (a.do === 'link') { window.open(fill(a.url, f, encodeURI), '_blank', 'noopener'); if (a.done) act.open(i) }
  if (a.do === 'copy') copy(fill(a.text, f)).then(ok => ok && a.said && message(a.said));
  if (a.do === 'mark') a.mark === 'hidden' ? page.act('hide', i) : a.mark === 'done' ? page.act('done', i) : act[a.mark](i);
  if (a.do === 'collect') page.collect();
  if (a.do === 'ask') page.ask(i, a.question);
  if (a.do === 'room') page.dive(i);
}
export const byKey = (i, k) => [...new Set([...kindOf(i).actions, ...kindOf(i).tile])].find(id => store.actions[id]?.key === k) || Object.keys(store.actions).find(id => store.actions[id].key === k);
/* The buttons of an item. where: tile for quiet links in a list, open for real buttons. */
export function buttons(i, page, where) {
  const f = fields(i), big = where !== 'tile', c = (...x) => x.filter(Boolean).join(' ') || null;
  return kindOf(i)[big ? 'actions' : 'tile'].map(id => [id, store.actions[id]]).filter(([id, a]) => can(a, f) || id === 'open').map(([id, a]) => Object.assign(one(id, a), {behind: !!a.behind}));
  function one(id, a) {
    const on = isOn(a, i), toggles = a.do === 'mark' && a.mark !== 'hidden', text = fill(on && a.label_on || a.label, f), more = {title: [a.hint, a.key && big && `key ${a.key}`].filter(Boolean).join(', ') || null, 'data-f': 'a-' + id}, main = a.main && big;
    if (id === 'open' && !can(a, f)) return btn('Read', () => page.read(i), c(big && 'b', main && 'main'), more);
    if (a.do === 'link') { const e = ext(text, fill(a.url, f, encodeURI), c(big && 'b', main && 'main'), () => a.done && act.open(i)); for (const [k, v] of Object.entries(more)) if (v) e.setAttribute(k, v); return e }
    return btn(text, () => run(id, i, page), c(big && 'b', on && 'on'), {...more, ...(toggles && {'aria-pressed': String(on)})});
  }
}

/* ---------- the action that collects, for the page Saved ---------- */
export const collector = () => Object.values(store.actions).find(a => a.do === 'collect');
export const canSend = i => !!collector() && can(collector(), fields(i));
export async function send(list, go) {
  const a = collector(), l = list.filter(i => can(a, fields(i)));
  if (!l.length) return message(list.length ? a.missing : 'Nothing is ticked.');
  const text = l.map(i => fill(a.item, fields(i))).join('\n');
  if (!await copy(text)) return;
  store.batches.unshift({n: l.length, text, at: new Date().toTimeString().slice(0, 5)});
  change(l.map(i => i.key), {sent: true}, `${l.length} ${l.length > 1 ? 'links' : 'link'} copied. ${a.said || ''}` + (l.length < list.length ? ' Items without a public address were left out.' : ''));
  if (go) window.open(a.site, '_blank', 'noopener');
}
/* Which kind can do what, for the page of the sources. */
export const table = () => h('table', {class: 'kinds-table'}, h('thead', {}, h('tr', {}, ['Kind', 'Opens with', 'What you can do'].map(t => h('th', {}, t)))), h('tbody', {}, Object.values(store.kinds).map(k => h('tr', {}, h('td', {}, k.name), h('td', {}, [k.poster && 'poster', !k.poster && 'text', k.chat && 'chat'].filter(Boolean).join(' and ')),
  h('td', {}, k.actions.map(a => named(store.actions[a].label.replace(/ ?\(\{\w+\}\)/, ''))).join(', '))))));
