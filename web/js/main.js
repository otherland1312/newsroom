/* The shell: header, pages, keys. It finds the views by itself: a file in /views is a view. */
import * as st from './store.js';
import {store, S, act} from './store.js';
import {btn, detail, h, readable} from './parts.js';
import * as w from './words.js';
import {drawPins, picking, remarksPage, startRemark, togglePins} from './remarks.js';
import {sourcesPage} from './sources.js';
import {interestsPage} from './interests.js';
import {topicsPage} from './topics.js';
import {ideasPage, openIdea} from './ideas.js';
import {prefill, roomPage, roomsPage, setUpRooms} from './rooms.js';
import {chatKey, chatKeys, chatOpen, dockChat, isDocked, setUpChat, talkInRoom, toggleChat, undockChat} from './chat.js';
import {giveClaude, onOpenIdea, onStageNews, prepareQuestion, showsOf} from './ask.js';
import {onStage, placeOf} from './stage.js';
import {setUpBack} from './back.js';

const $ = s => document.querySelector(s), body = document.body;
const PAGES = [['today', 'Today'], ['hot', 'Hot topics'], ['rooms', 'Deep dive'], ['all', 'Everything'], ['star', 'Starred'], ['notebook', 'NotebookLM'], ['remarks', 'Remarks'], ['interests', 'Interests'], ['sources', 'Sources'], ['ideas', 'Ideas']];
let views = [], view, page = 'today', current = null, open = false, limit = 30, roomId = null;
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch {} };
const narrow = () => matchMedia('(max-width:1000px)').matches;
const side = () => view.detail === 'side' && !narrow();
export const where = () => ({page, view: view.id, view_version: view.version});

/* What a view gets. A view needs nothing else. */
const ctx = () => ({current, takeaway, asking: $('#story.with-chat') ? current : null, point: $('#story') ? (i, f) => { if (!isDocked()) { dockChat($('#story'), i); fillStory() } mine = {id: 'mine', kind: 'figure', n: f.position, title: 'Figure ' + (f.position + 1), whole: true, of: i.key}; put('mine') } : null, title: '', summary: '', notice: null, end: null, sections: [],
  show: i => { const again = current === i.key && open; current = i.key; open = view.detail === 'side' && narrow() ? !again : true; render(); if (view.detail === 'dialog') story(i) },
  read: i => { act.open(i); current = i.key; open = true; render(); if (!side() && view.detail === 'dialog') story(i) },
  select: i => { current = i.key; open = false; render() },
  act: (name, i) => run(name, i),
  ask: i => { current = i.key; open = true; render(); story(); dockChat($('#story'), i); fillStory() },
  poster: i => { current = i.key; open = true; render(); story(); poster(i) },
  openInline: i => view.detail === 'side' && narrow() && open && current === i.key ? detail(i, ctx()) : null,
  dive: i => { closeStory(); go('rooms'); prefill(i.title) },
  seeAll: kinds => { st.filter.kind = new Set(kinds); st.filter.topic.clear(); st.search(''); go('all') }});

function run(name, i) {
  const l = shown(), at = l.findIndex(x => x.key === i.key), next = l[at + 1];
  if (name === 'hide') { closeStory(); current = (next || l[at - 1] || {}).key || null; open = false }
  if (name === 'done' && !S(i.key).done && next && !$('#story')) { current = next.key; if (narrow()) open = false }
  act[name](i);
}

function sections() { return (view.sections || []).map(([name, kinds, n]) => ({name, kinds, items: st.extras(kinds, n)})).filter(s => s.items.length) }
const inRoom = () => page === 'rooms' && roomId !== null, visible = i => i && !S(i.key).hidden;
function list() { return {rooms: () => inRoom() && store.room ? [...new Set([...store.room.parts.flatMap(p => p.items), ...(view.detail === 'none' ? [] : store.room.fresh)])].map(st.item).filter(visible) : [], today: () => st.away() ? [] : st.todayItems(), all: st.everything, star: st.starred, notebook: st.queue}[page]?.() || [] }
function shown() {
  if (page === 'all') return list().slice(0, limit);
  return page === 'today' && !st.away() ? [...list(), ...sections().flatMap(s => s.items)] : list();
}

/* ---------- pages ---------- */
const intro = (t, p) => h('div', {class: 'intro'}, h('h1', {}, t), p && h('p', {}, p));
const end = (t, p, ...more) => h('div', {class: 'end'}, t && h('h2', {}, t), p && h('p', {}, p), more);
function today() {
  if (!store.items.size) return [intro('Nothing to show yet', store.fetching || store.busy ? 'The first fetch is running. This takes less than a minute.' : 'No source has answered yet.'), end(null, null, btn('Try again', st.refresh, 'b main'))];
  if (st.away()) return [intro('Welcome back', `Your last visit was ${store.away_days} days ago.`),
    end(w.n(store.catch_up.length, 'item') + ' to catch up', 'The best of those days, chosen by the same rules but without points for being new. The rest stays in Everything and does not count as unread.',
      h('div', {class: 'btns'}, btn(`Show the best ${store.catch_up.length}`, () => st.catchUp('gap'), 'b main'), btn('Only today', () => st.catchUp('today'), 'b')))];
  const l = list(), left = l.filter(i => !S(i.key).done).length, c = ctx();
  c.title = store.caught === 'gap' ? `The last ${store.away_days} days` : w.longDay(store.day);
  c.summary = `${w.n(l.length, 'pick')} from ${w.n(store.items.size, 'item')}. ${left ? left + ' left.' : 'All done.'}`;
  c.sections = sections();
  c.end = left ? end(null, 'That is the whole list for today.' + (c.sections.length ? ' The sections below are extra.' : ''), btn('Finish: mark the list as done', act.finish, 'b')) : end('You are up to date', 'The next list comes tomorrow morning.', !c.sections.length && btn('Browse everything', () => go('all'), 'b'));
  return view.today(l, c);
}
function everything() {
  const f = st.filter, all = st.everything(), vis = all.slice(0, limit), reset = () => { limit = 30; st.changed() };
  const flip = (set, v, label) => btn(label, () => { set.has(v) ? set.delete(v) : set.add(v); reset() }, null, {'aria-pressed': String(set.has(v))});
  const q = h('input', {type: 'search', id: 'q', placeholder: 'Search titles and full texts', 'aria-label': 'Search', value: f.text});
  q.addEventListener('input', () => { limit = 30; st.search(q.value) });
  const done = h('input', {type: 'checkbox'}); done.checked = f.done; done.addEventListener('change', () => { f.done = done.checked; reset() });
  const sort = h('select', {'aria-label': 'Order'}, h('option', {value: 'best'}, 'Best first'), h('option', {value: 'new'}, 'Newest first')); sort.value = f.sort; sort.addEventListener('change', () => { f.sort = sort.value; reset() });
  const kinds = Object.keys(w.KIND).filter(k => store.order.some(i => i.kind === k) || f.kind.has(k)), up = s => s[0].toUpperCase() + s.slice(1);
  return [intro('Everything', `${w.n(all.length, 'item')}${f.done ? '' : ' not done'}, from the last 30 days.`),
    h('div', {class: 'filters'}, q, h('div', {class: 'grp', role: 'group', 'aria-label': 'Kind'}, kinds.map(k => flip(f.kind, k, w.KIND[k]))), h('div', {class: 'grp', role: 'group', 'aria-label': 'Topic'}, store.topics.map(t => flip(f.topic, t, up(t)))), sort, h('label', {}, done, ' Show done items')),
    vis.length ? view.items(vis, ctx()) : end('Nothing matches', 'Remove a filter or show done items.', btn('Clear filters', () => { f.kind.clear(); f.topic.clear(); f.done = true; st.search('') }, 'b')),
    all.length > vis.length ? end(null, null, btn(`Show ${Math.min(30, all.length - vis.length)} more`, () => { limit += 30; render() }, 'b')) : vis.length > 0 && end(null, null, btn(`Mark these ${vis.length} as done`, () => st.change(vis.map(i => i.key), {done: true}, w.n(vis.length, 'item') + ' marked done.'), 'b'))];
}
function star() { const l = list(); return [intro('Starred', 'Kept until you remove the star, even when the source no longer lists them.'), l.length ? view.items(l, ctx()) : end('No stars yet', 'Star what you want to keep. After three stars, items like them get one extra point.')] }
function notebook() {
  const l = list(), v = l.filter(i => i.kind === 'video'), o = l.filter(i => i.kind !== 'video');
  return [intro('NotebookLM list', 'Papers go in as PDF links, so that NotebookLM reads the full text, not only the abstract.'),
    v.some(i => Date.now() - new Date(i.published) < 4 * 864e5) && h('p', {class: 'notice'}, 'A video here is less than 72 hours old. NotebookLM may not accept it yet.'),
    l.length ? [h('div', {class: 'btns'}, btn(`Copy ${w.n(l.length, 'link')} and open NotebookLM`, () => st.send(l, true), 'b main'), v.length > 0 && o.length > 0 && [btn(`Only the ${w.n(o.length, 'web link')}`, () => st.send(o), 'b'), btn(`Only the ${w.n(v.length, 'video')}`, () => st.send(v), 'b')], btn('Clear list', () => st.change(l.map(i => i.key), {queued: false}, 'List cleared.'), 'b')), view.items(l, ctx())]
      : end('The list is empty', 'Press n, or choose “NotebookLM”, on any paper, article or video.'),
    store.batches.length > 0 && [h('h2', {class: 'h'}, 'Copied before'), store.batches.map(b => h('p', {class: 'notice'}, `${w.n(b.n, 'link')} at ${b.at}`, btn('Copy again', async () => { if (await st.copy(b.text)) st.message('Copied again.') }, 'link')))]];
}

/* ---------- drawing ---------- */
function notice() {
  if (store.outdated) return h('p', {class: 'notice'}, h('b', {}, 'This page is older than the server.'), ' Reload it.', btn('Reload', () => location.reload(), 'link'));
  if (store.offline && store.loaded) return h('p', {class: 'notice'}, h('b', {}, 'The server does not answer.'), ' You see the last loaded list. Changes are kept here and sent later.', btn('Try again', st.load, 'link'));
  const bad = store.sources ? store.sources.sources.filter(s => s.enabled && s.last_error) : [];
  return bad.length > 0 && page !== 'sources' && h('p', {class: 'notice'}, h('b', {}, (bad.length > 3 ? `${bad.length} sources` : bad.map(s => s.name).join(', ')) + ' did not answer.'), ' The page uses their stored items.', btn('Details', () => go('sources'), 'link'));
}
function render() {
  if (!view) return;
  const a = document.activeElement, focus = a && {id: a.id, key: a.closest('[data-id]')?.dataset.id, story: !!a.closest('#story'), n: a.closest('[data-id]') ? [...a.closest('[data-id]').querySelectorAll('a,button')].indexOf(a) : -1, sel: a.selectionStart};
  const vis = shown();
  if (!vis.some(i => i.key === current) && !$('#story')) { current = (vis.find(i => !S(i.key).done) || vis[0] || {}).key || null; open = false }
  body.className = cls('view-' + view.id, picking() && 'choosing');
  const pick = h('select', {id: 'view', 'aria-label': 'View'}, views.map(v => h('option', {value: v.id}, v.name))); pick.value = view.id; pick.addEventListener('change', () => setView(pick.value));
  $('#head').replaceChildren(h('div', {class: 'wrap'}, h('div', {class: 'brand'}, 'Newsroom'),
    h('nav', {'aria-label': 'Pages'}, PAGES.map(([id, label]) => btn(label, () => go(id), null, {'aria-current': page === id ? 'page' : null}))),
    h('div', {class: 'tools'}, store.offline && h('span', {}, 'Server not reachable'), pick,
      btn('Remark', startRemark, 'link', {id: 'remark-button'}), btn(store.busy || store.fetching ? 'Updating…' : 'Refresh', st.refresh, 'link', {title: store.updated ? 'Updated ' + w.when(store.updated) : null}))));
  const main = !store.loaded ? [intro(store.offline ? 'The newsroom does not answer' : 'Loading', store.offline ? 'The server or the Tailscale connection may be off. Your stars are safe.' : null), store.offline && end(null, null, btn('Try again', st.load, 'b main'))]
    : {today, all: everything, star, notebook, hot: () => topicsPage(intro), rooms: () => inRoom() ? roomPage(view, ctx(), visible) : roomsPage(intro), remarks: () => remarksPage(intro, end), interests: () => interestsPage(intro), sources: () => sourcesPage(intro), ideas: () => ideasPage(intro, end)}[page]();
  const onSide = side() && vis.length > 0, i = st.item(current), y = $('.stick')?.scrollTop, same = $('.stick')?.dataset.key === current;
  $('#page').replaceChildren(h('div', {class: cls('cols', onSide && 'side')}, h('div', {}, notice(), ...[main].flat(9).filter(Boolean)),
    onSide && h('aside', {'aria-label': 'Details'}, h('div', {class: 'stick', 'data-key': current}, i ? detail(i, ctx()) : null))));
  if (same && y) $('.stick').scrollTop = y;
  $('#foot').replaceChildren(`Newsroom ${store.version || ''}. `, btn('What changed', changes, 'link'), ' ', btn('Keys', help, 'link keys'), store.updated ? ` Updated ${w.when(store.updated)}.` : '');
  const q = st.queue(), kinds = Object.entries(Object.groupBy(q, x => w.KIND[x.kind])).map(([k, l]) => `${l.length} ${k}`).join(', ');
  $('#bar').hidden = !q.length || !(['today', 'all', 'star'].includes(page) || inRoom());
  $('#bar').replaceChildren(h('div', {class: 'wrap'}, h('span', {class: 'count'}, 'NotebookLM list: ' + kinds), btn([`Copy ${w.n(q.length, 'link')} and open NotebookLM`, h('kbd', {}, 'b')], () => st.send(q, true), 'b main'), btn('Show list', () => go('notebook'), 'b')));
  chatKeys(st.item(current));
  view.after?.($('#page'), ctx());      // the view may measure now, for example to fit headlines
  if ($('#story')) fillStory();
  drawPins(where());
  if (focus?.id && focus.id !== 'story') { const e = document.getElementById(focus.id); e?.focus({preventScroll: true}); if (focus.id === 'q') e.setSelectionRange(focus.sel, focus.sel) }
  else if (focus?.key && focus.n >= 0) (focus.story ? $('#story') : $('#page'))?.querySelectorAll(`[data-id="${CSS.escape(focus.key)}"]`)[0]?.querySelectorAll('a,button')[focus.n]?.focus({preventScroll: true});
}
const cls = (...a) => a.filter(Boolean).join(' ');

/* The large window of one item. It grows out of its tile. When the chat is open, it moves to the side and talks about this item. */
function story(about) {
  if ($('#story')?.open === false) closeStory();      // closed, but its event has not arrived yet
  if (!$('#story')) {
    const from = $('#page').querySelector(`[data-id="${CSS.escape(current)}"]`)?.getBoundingClientRect(), d = h('dialog', {id: 'story', 'aria-label': 'Item'}, h('div', {class: 'story-main'}));
    d.addEventListener('close', () => { if (!d.isConnected) return; onIt = mine = null; undockChat(); rescueToast(); d.remove(); render() }); body.append(d); d.showModal(); fillStory();
    if (about && chatOpen()) { dockChat(d, about); fillStory() }
    const to = d.getBoundingClientRect();
    if (from?.width && !matchMedia('(prefers-reduced-motion:reduce)').matches) d.animate([{transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width},${from.height / to.height})`, opacity: .3}, {transform: 'none', opacity: 1}], {duration: 200, easing: 'ease-out'});
  } else fillStory();
}
function fillStory() {
  const d = $('#story'), i = st.item(current), m = d.querySelector('.story-main'); if (!i) return d.close();
  if (d.dataset.of !== i.key) { d.dataset.of = i.key; if (onIt === 'poster') onIt = null; waits = i.key; clearTimeout(soon); st.loadPoster(i.key); soon = setTimeout(() => { if ($('#story') && current === i.key) st.posterAlone(i) }, 3000) }
  const y = m.dataset.key === i.key ? m.scrollTop : 0; m.dataset.key = i.key;
  m.replaceChildren(h('div', {class: 'top'}), detail(i, ctx(), true)); m.scrollTop = y;
  fillStage(true);
}
/* The stage (R-ASK-10) takes the place of the item while something is shown. It is drawn again only when it changes, so that a simulation keeps running. */
let waits = null, soon = 0;      // waits: this item takes its poster when it is ready
let onIt = null, mine = null, drawnStage = '';
/* Above the item: what to take away, and how far the poster is (R-POST-7). */
function takeaway(i) {
  const p = st.posters.get(i.key), on = st.autoPoster(), why = st.heldBack.get(i.key), flip = btn(on ? 'Do not start posters by themselves' : 'Start posters by themselves', () => st.autoPoster(!on), 'link');
  if (!p || i.kind === 'newsletter' && p.state === 'none') return null;
  const state = p.html ? [btn(['The poster is ready. ', h('b', {}, 'Show it')], () => put('poster'), 'b')] : p.state === 'working' ? [h('span', {class: 'meta working'}, 'The poster is being made: ', h('span', {class: 'poster-step'}, p.step), '…'), flip] : p.state === 'failed' ? [h('span', {class: 'meta'}, p.error), btn('Try again', () => st.makePoster(i.key), 'link')] : why ? [h('span', {class: 'meta'}, why), btn('Make it now', () => { st.heldBack.delete(i.key); st.makePoster(i.key) }, 'link')] : !on ? [flip] : [];
  if (!p.digest && !state.length) return null;
  return h('section', {class: 'takeaway', 'aria-label': 'What to take away'}, p.digest && [h('h3', {}, 'What to take away'), h('div', {class: 'txt'}, readable(p.digest)), h('p', {class: 'meta'}, 'Written by Claude from the source.')], h('p', {class: 'poster-line', role: 'status'}, state));
}
st.onPosterStep((key, step) => { if (key === current) for (const e of document.querySelectorAll('#story .poster-step')) e.textContent = step });
/* The poster of an item (R-POST), as a thing on the stage. */
let kept = null;      // the quick poster that the reader is reading, while the full one waits (R-POST-8)
function posterOf(i) {
  let p = st.posters.get(i.key); const later = kept?.key === i.key && kept.quick && p && p.html && !p.quick && onIt === 'poster' && placeOf(i.key) > 300;
  if (later) p = {...p, html: kept.html, made_at: kept.made_at};
  else kept = p?.html ? {key: i.key, quick: p.quick, html: p.html, made_at: p.made_at} : null;
  if (!p || p.state === 'none') return null;
  const made = !!p.html, busy = p.state === 'working';      // while a poster is made anew the present one stays
  return {id: 'poster', kind: 'made', title: 'Poster', whole: made, live: false, html: p.html, pdf: p.pdf, step: made ? [p.made_at, busy, p.can_go_back, p.error, later].join() : p.state + p.error,
    more: made && [later && btn('The full poster is ready. Show it', () => { kept = null; placeOf(i.key, 0); fillStage() }, 'b main'), btn('Ask Claude or change it', () => talkAbout(i, () => prepareQuestion(chatKey(), '')), 'b'), i.url && btn('Open the original', () => source(i, ''), 'link'), i.discussion && btn('Discussion', () => source(i, 'discussion'), 'link'), h('span', {class: 'meta', role: 'status'}, busy ? [p.quick && 'This is the first version. ', h('span', {class: 'poster-step'}, p.step), '…'] : p.error),
      !busy && p.can_go_back && btn('Undo the last change', () => st.posterBack(i.key), 'link'), !busy && (p.quick ? btn('Make the full poster', () => st.makePoster(i.key), 'link') : null), !busy && !p.quick && btn('Make it anew', () => { if (confirm('Make this poster anew? It takes some minutes. The present one stays until then.')) st.makePoster(i.key) }, 'link'), !busy && btn('Delete it', () => { if (confirm('Delete this poster?')) { put(null); st.deletePoster(i.key) } }, 'link')],
    wait: !made && h('div', {class: 'stage-wait', role: 'status'}, busy ? [h('p', {class: 'working'}, h('span', {class: 'poster-step'}, p.step), '…'), h('p', {class: 'meta'}, 'A second Claude reads the whole source and makes a poster that teaches the topic. This takes some minutes. You can close this and read on, a message tells you when it is ready.')] : [h('p', {class: 'neg'}, p.error), btn('Try again', () => st.makePoster(i.key), 'b main')])};
}
/* From a place on the poster to the same place in the original (R-POST-5). Only addresses of the item itself. */
function source(i, to) {
  const [, kind, x] = /^(page|figure|text):(.*)$/s.exec(to) || [, to, ''], pdf = st.posters.get(i.key)?.pdf, open = u => { window.open(u, '_blank', 'noopener'); if (!to) act.open(i) };
  if (kind === 'figure' && i.figures?.some(f => f.position === +x)) { mine = {id: 'mine', kind: 'figure', n: +x, title: 'Figure', whole: true, of: i.key}; return put('mine') }
  if (kind === 'discussion' && i.discussion) { mine = {id: 'mine', kind: 'discussion', n: null, title: 'Discussion', whole: true, of: i.key}; return put('mine') }
  if (kind === 'page' && pdf && +x > 0) return open(pdf + '#page=' + +x);
  if (i.url) open(kind === 'text' && x.trim() ? i.url.split('#')[0] + '#:~:text=' + encodeURIComponent(x.trim()).replace(/-/g, '%2D') : i.url);
}
async function poster(i) { await st.loadPoster(i.key); if (['none', 'failed'].includes(st.posters.get(i.key)?.state)) await st.makePoster(i.key); if ($('#story') && current === i.key && posterOf(i)) put('poster') }
const put = id => { waits = null; onIt = id; fillStage() };
/* The poster takes the place of the item when it is ready, but not while the reader is in the middle of the text or writes something. */
function fillStage(anew) {
  const p = st.posters.get(current), m = $('#story .story-main');
  if (waits === current && m && p?.html) { waits = null; if (!onIt && m.scrollTop < 200 && !String(getSelection()).trim() && !$('#story textarea')?.value) onIt = 'poster' }
  drawStage(anew);
}
function drawStage(anew) {
  const d = $('#story'), i = st.item(current); if (!d || !i) return;
  const key = isDocked() ? chatKey() : i.key, p = posterOf(i), all = [...(p ? [p] : []), ...(mine?.of === i.key ? [mine] : []), ...showsOf(key)], s = all.find(x => x.id === onIt); if (!s) onIt = null;
  d.classList.toggle('wide', onIt === 'poster');
  const newest = [...new Map(all.map(x => [x.kind === 'made' || x.kind === 'discussion' ? x.title + (x.n || '') : x.id, x])).values()], mark = JSON.stringify([key, onIt, s?.whole, s?.live, s?.step, newest.map(x => [x.id, x.title])]);
  if (!anew && mark === drawnStage && (!s || d.querySelector('.stage'))) return;
  const old = d.querySelector('.stage'), id = JSON.stringify([key, onIt, s?.whole, s?.live && !s.whole, s?.step]); drawnStage = mark;
  const top = h('div', {class: 'top'}, newest.length > 0 && h('div', {class: 'chat-tabs', role: 'group', 'aria-label': 'On the stage'}, btn('The item', () => put(null), onIt ? null : 'on', {'aria-pressed': String(!onIt)}), newest.map(x => btn(x.title, () => put(x.id), x.id === onIt ? 'on' : null, {'aria-pressed': String(x.id === onIt), title: x.title}))), btn('Close', () => d.close(), 'link'));
  d.querySelector('.story-main').hidden = !!s;
  if (!s) { old?.remove(); d.querySelector('.story-main .top').replaceWith(top); return }
  if (old?.dataset.shown === id) return old.querySelector('.top').replaceWith(top);
  const to = onIt === 'poster' ? {give: x => talkAbout(i, () => giveClaude(chatKey(), x)), ask: t => talkAbout(i, () => prepareQuestion(chatKey(), t)), repair: t => talkAbout(i, () => st.askItem(chatKey(), t.replace('on the stage', 'beside us'))), source: x => source(i, x)} : {give: x => giveClaude(key, x), ask: t => prepareQuestion(key, t), repair: t => st.askItem(key, t)}, box = h('div', {class: 'stage'}, top, onStage(s, onIt === 'poster' ? i.key : key, i, to)); box.dataset.shown = id;
  old ? old.replaceWith(box) : d.querySelector('.story-main').after(box);
}
function talkAbout(i, then) { if (!isDocked()) { dockChat($('#story'), i); fillStory() } then() }
onOpenIdea(id => { closeStory(); if (matchMedia('(max-width:640px)').matches) toggleChat(false); openIdea(id); go('ideas') });
const seen = new Set();
onStageNews({open: (key, id) => {
  if (!key.startsWith('news:') && !key.startsWith('room:') && st.item(key)) current = key;
  current ||= shown()[0]?.key || st.todayItems()[0]?.key; if (!st.item(current)) return;
  render(); story(); if (!isDocked()) { dockChat($('#story')); fillStory() } put(id);
}, news: key => {
  if (!$('#story')) return;
  const n = showsOf(key).filter(x => x.live).at(-1), id = n && key + ' ' + n.id;
  if (n && isDocked() && chatKey() === key && !seen.has(id)) { seen.add(id); return put(n.id) }
  fillStage();
}});
/* A passage of the item: select it, and show it to Claude. */
const pass = h('button', {type: 'button', id: 'pass', hidden: true}, 'Show Claude');
pass.addEventListener('pointerdown', e => e.preventDefault());
pass.addEventListener('click', () => { const t = String(getSelection()).trim(), i = st.item(current), talk = !!getSelection().anchorNode?.parentElement?.closest('.stage-talk'); pass.hidden = true; getSelection().removeAllRanges(); if (!t || !i) return; if (!isDocked()) { dockChat($('#story'), i); fillStory() } giveClaude(chatKey(), {label: 'a passage from ' + (talk ? 'the discussion on Hacker News' : '“' + i.title + '”'), text: t.slice(0, 4000)}) });
document.addEventListener('selectionchange', () => {
  const g = getSelection(), m = [...document.querySelectorAll('#story .story-main, #story .stage-talk')].find(x => x.contains(g.anchorNode)), r = m && !g.isCollapsed && m.contains(g.focusNode) && String(g).trim().length > 2 && g.getRangeAt(0).getBoundingClientRect(); pass.hidden = !r;
  if (r) { if (pass.parentElement !== $('#story')) $('#story').append(pass); pass.style.setProperty('left', Math.max(8, Math.min(innerWidth - 130, r.right - 60)) + 'px'); pass.style.setProperty('top', Math.max(8, Math.min(innerHeight - 50, r.bottom + 8)) + 'px') }
});
const rescueToast = () => { const t = $('#toast'); if (t.closest('dialog')) body.append(t) };
function closeStory() { const d = $('#story'); if (d) { onIt = mine = null; undockChat(); rescueToast(); d.remove() } }

let timer;
st.onMessage((text, undo) => { const t = $('#toast'), d = [...document.querySelectorAll('dialog[open]')].pop(); (d || body).append(t); t.replaceChildren(text, undo ? btn('Undo', st.undo) : ''); t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true }, undo ? 6000 : 4000) });

let todayAt = 0;      // how far the reader had scrolled Today, for the way back
function go(p) { closeStory(); if (page === 'today' && p !== 'today') todayAt = scrollY; page = p; if (p !== 'rooms' || roomId !== null) { roomId = null; st.openRoom(null) } open = false; limit = 30; current = null; $('#toast').hidden = true; render(); scrollTo(0, 0); if (p === 'sources') st.loadSources(); if (p === 'ideas') st.loadIdeas(); if (p === 'hot') st.loadTopics(); if (p === 'rooms') st.loadRooms(); if (p === 'interests') st.loadInterests(); if (p === 'remarks') st.loadRemarks() }
function enter(id) { closeStory(); page = 'rooms'; roomId = id; current = null; open = false; st.openRoom(id); if (id === null) st.loadRooms(); render(); scrollTo(0, 0) }
async function setView(id) {
  const v = views.find(x => x.id === id) || views[0];
  if (v.css && !document.querySelector(`link[href="${v.css}"]`)) await new Promise(ok => { const l = h('link', {rel: 'stylesheet', href: v.css}); l.onload = l.onerror = ok; document.head.append(l) });
  closeStory(); view = v; open = false; remember('view', v.id); render(); find();
}
const find = () => current && $('#page').querySelector(`[data-id="${CSS.escape(current)}"]`)?.scrollIntoView({block: 'nearest'});
function move(d) { const l = shown(); if (!l.length) return; current = l[Math.max(0, Math.min(l.length - 1, l.findIndex(i => i.key === current) + d))].key; if (view.detail === 'side' && narrow()) open = true; render(); find() }

const KEYS = [['j / k', 'next / previous item'], ['Enter or o', 'open the source, counts as done'], ['d', 'show the details'], ['h', 'open the Hacker News discussion'], ['a', 'investigate: the item large, with Claude at the side'], ['p', 'poster: learn the topic of the item'], ['e', 'done'], ['s', 'star'], ['n', 'add to the NotebookLM list'], ['b', 'copy the list and open NotebookLM'], ['c', 'copy one link'], ['x', 'hide'], ['u', 'undo'], ['t', 'open or close the chat'], ['r', 'write a remark: click a place'], ['m', 'show or hide the marks of remarks'], ['v', 'next view'], ['/', 'search everything'], ['1 to 9, 0', 'change the page']];
function help() { box('Keys', h('dl', {}, KEYS.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))) }
async function changes() { box('What changed', h('p', {class: 'pre'}, await (await fetch('/changes.txt')).text())) }
function box(title, content) { const d = h('dialog', {}, h('h2', {}, title), content, btn('Close', () => d.close(), 'b')); d.addEventListener('close', () => { rescueToast(); d.remove() }); body.append(d); d.showModal() }
addEventListener('keydown', async e => {
  if (e.ctrlKey || e.metaKey || e.altKey || picking() || document.querySelector('dialog[open]:not(#story)')) return;
  const a = document.activeElement, k = e.key;
  if (a && (['SELECT', 'TEXTAREA'].includes(a.tagName) || a.tagName === 'INPUT' && a.type !== 'checkbox')) { if (k === 'Escape') a.blur(); return }
  if (k === 'Enter' && /^(A|BUTTON)$/.test(a?.tagName)) return;
  const i = st.item(current) && page !== 'remarks' && page !== 'sources' && page !== 'hot' && page !== 'interests' && st.item(current);
  const any = {j: () => move(1), k: () => move(-1), '/': () => { go('all'); $('#q').focus() }, '?': help, u: st.undo, b: () => st.send(st.queue(), true), r: startRemark, t: () => $('#story:not(.with-chat)') ? ctx().ask(st.item(current)) : toggleChat(), m: togglePins, v: () => setView(views[(views.indexOf(view) + 1) % views.length].id)};
  const one = {o: () => { if (i.url) { window.open(i.url, '_blank', 'noopener'); act.open(i) } else ctx().read(i) }, d: () => { open = true; render(); if (!side()) view.detail === 'dialog' ? story(i) : find() }, h: () => i.discussion ? window.open(i.discussion.url, '_blank', 'noopener') : st.message('No Hacker News discussion known for this item.'),
    e: () => { run('done', i); find() }, a: () => ctx().ask(i), p: () => ctx().poster(i), s: () => act.star(i), n: () => i.full_url ? act.queue(i) : st.message('This mail has no public address. NotebookLM cannot load it.'), x: () => { run('hide', i); find() }, c: async () => { if (i.url && await st.copy(i.url)) st.message('Link copied.') }};
  one.Enter = one.o;
  const f = /^[0-9]$/.test(k) ? () => go(PAGES[(+k || 10) - 1][0]) : any[k] || (i && one[k]);
  if (f) { e.preventDefault(); f() }
});
let was = narrow(); addEventListener('resize', () => { if (narrow() !== was) { was = narrow(); render() } else { view?.after?.($('#page'), ctx()); drawPins(where()) } });

/* A click on the background closes what is open. The press must begin there too, so that selecting text does not close it. */
let pressed = null;
addEventListener('pointerdown', e => { pressed = e.target });
addEventListener('click', e => { const d = e.target; if (d.tagName === 'DIALOG' && pressed === d) { const b = d.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) d.close() } });
setUpRooms({go: enter, talk: talkInRoom});
setUpChat({undocked: () => { if ($('#story')) fillStory() }, day: () => store.day, room: () => { const r = inRoom() && store.room; return r && r.parts.length ? {key: r.key, title: r.name, questions: r.questions} : null }, item: () => st.item(current), open: i => { current = i.key; open = true; render(); if (side()) find(); else if (view.detail !== 'none') { story(); if (chatOpen()) { dockChat($('#story')); fillStory() } } else if (!shown().some(x => x.key === i.key)) { const f = st.filter; f.kind.clear(); f.topic.clear(); f.done = true; st.search(''); page = 'all'; limit = Math.max(30, st.everything().findIndex(x => x.key === i.key) + 1); current = i.key; render() } }});
st.onChange(render);
/* What the back gesture closes, the last one first. The chat counts only where it covers the page. */
setUpBack(() => [page !== 'today' && (() => { go('today'); scrollTo(0, todayAt) }), inRoom() && (() => enter(null)), $('#story')?.open && (() => $('#story')?.close()), chatOpen() && !isDocked() && matchMedia('(max-width:640px)').matches && (() => toggleChat(false)),
  ...[...document.querySelectorAll('dialog[open]:not(#story)')].map(d => () => d.close()), picking() && startRemark].filter(Boolean));
views = (await Promise.all((await (await fetch('/views.json')).json()).map(async f => (await import(f)).view))).sort((a, b) => a.order - b.order);
await setView(remember('view') || 'newspaper');
await st.load();
st.loadRemarks(); st.loadSources(); st.live();
setInterval(() => { if (store.fetching || store.loaded && !store.items.size) st.load() }, 8000);
