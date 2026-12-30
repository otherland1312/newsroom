/* The page for sources and newsletters. */
/* @relation(R-BOX-2, R-CORE-5, R-QUA-8, scope=file) */
import {store, addSource, changeSource, chooseSender, message} from './store.js';
import {table} from './items.js';
import {btn, ext, h, skeleton} from './parts.js';
import * as w from './words.js';

const TIER = [[1, 'Top'], [2, 'Followed'], [3, 'Open']];
let typed = '', busy = false;
export function sourcesPage(intro) {
  const d = store.sources;
  if (!d) return [intro('Sources'), skeleton(6, 'lines')];
  const url = h('input', {type: 'text', id: 'new-source', placeholder: 'Address of a blog, Substack or YouTube channel', 'aria-label': 'Address of a new source', value: typed, inputmode: 'url'});
  url.addEventListener('input', () => { typed = url.value });
  const add = async () => { if (!url.value.trim() || busy) return; busy = true; message('Looking for the feed…'); try { const r = await addSource({url: url.value}); typed = ''; message(`Added: ${r.name}, ${w.n(r.items, 'item')}.`) } catch (e) { message(e.message) } busy = false };
  url.addEventListener('keydown', e => { if (e.key === 'Enter') add() });
  const tier = s => { const x = h('select', {'aria-label': `Rank of ${s.name}`}, TIER.map(([v, l]) => h('option', {value: v}, l))); x.value = s.tier; x.addEventListener('change', () => changeSource(s.id, {tier: +x.value})); return x };
  const box = d.inbox, name = x => [x.name, h('div', {class: 'meta'}, x.address)];
  return [intro('Sources', 'Top sources get 3 points, followed ones 2, open lists 1.'),
    d.disk_low && h('p', {class: 'notice'}, h('b', {}, `Only ${(d.disk_free / 1e9).toFixed(1)} GB free on the disk of the server.`)),
    h('div', {class: 'addrow'}, url, btn('Add', add, 'b main')),
    h('h2', {class: 'h'}, 'Newsletters in your inbox'),
    !box.connected ? h('p', {class: 'meta'}, 'The inbox is not connected yet. The password is entered once on the server, never on this page.')
      : box.senders.length ? h('table', {class: 'table'}, h('tbody', {}, h('tr', {}, ['Sender', 'Last subject', '14 days', 'Choice'].map(x => h('th', {}, x))),
        box.senders.map(x => h('tr', {class: x.decision === 'ignore' ? 'off' : null}, h('td', {}, name(x)), h('td', {}, x.last_subject), h('td', {}, w.n(x.mails, 'mail') + (x.matches ? ', fits your topics' : '')),
          h('td', {}, h('div', {class: 'acts'}, btn(x.decision === 'follow' ? 'Following' : 'Follow', () => chooseSender(x.address, x.decision === 'follow' ? 'new' : 'follow'), x.decision === 'follow' ? 'on' : null), btn(x.decision === 'ignore' ? 'Ignored' : 'Ignore', () => chooseSender(x.address, x.decision === 'ignore' ? 'new' : 'ignore'), x.decision === 'ignore' ? 'on' : null)))))))
        : h('p', {class: 'meta'}, 'No newsletters found in the last 14 days.'),
    h('h2', {class: 'h'}, 'All sources'),
    h('table', {class: 'table'}, h('tbody', {}, h('tr', {}, ['Source', 'Kind', 'Last answer', 'Rank', ''].map(x => h('th', {}, x))),
      d.sources.map(s => h('tr', {class: s.enabled ? null : 'off'}, h('td', {}, s.site ? ext(s.name, s.site) : s.name), h('td', {}, w.KIND[s.kind]),
        h('td', {class: s.last_error && s.enabled ? 'neg' : null}, !s.enabled ? 'Off' : s.last_error ? `No answer (${s.last_error})` + (s.last_ok ? ', last good ' + w.when(s.last_ok) : '') : s.last_ok ? w.when(s.last_ok) + ', ' + w.n(s.last_count, 'item') : 'Not yet'),
        h('td', {}, tier(s)), h('td', {}, btn(s.enabled ? 'Turn off' : 'Turn on', () => changeSource(s.id, {enabled: !s.enabled}), 'link')))))),
    h('h2', {class: 'h'}, 'Kinds of items, and what you can do with them'), h('p', {class: 'meta'}, 'Set in the files in backend/newsroom/items on the server.'), table()];
}
