/* The shell: header, pages, keys. It finds the views by itself: a file in /views is a view. */
/* @relation(R-ARC-8, R-ASK-9, R-CORE-10, R-POST-4, R-POST-5, R-POST-7, scope=file) */
import * as st from './store.js';
import {store, S, act, named} from './store.js';
import {btn, detail, h, readable, skeleton} from './parts.js';
import * as w from './words.js';
import {drawPins, picking, remarksPage, startRemark, togglePins} from './remarks.js';
import {sourcesPage} from './sources.js';
import {interestsPage} from './interests.js';
import {topicsPage} from './topics.js';
import {ideasPage, openIdea} from './ideas.js';
import {buttons, byKey, canSend, collector, kindOf, run as runAction, send} from './items.js';
import {prefill, roomPage, roomsPage, setUpRooms} from './rooms.js';
import {chatKey, chatKeys, chatOpen, chatWidth, dockChat, isDocked, setUpChat, talkInRoom, toggleChat, undockChat} from './chat.js';
import {giveClaude, onOpenIdea, onStageNews, prepareQuestion, showsOf} from './ask.js';
import {fillExhibits, look, onStage, placeOf} from './stage.js';
import {setUpBack} from './back.js';
import {postersPage} from './posters.js';

const $ = s => document.querySelector(s), body = document.body;
/* The pages (R-CORE-10): what is new each day, what stays, and behind "More" what is kept and what sets the newsroom up. The number keys follow this order. */
const GROUPS = [['Every day', [['today', 'Today'], ['hot', 'Hot topics'], ['all', 'Everything']]], ['Stays', [['rooms', 'Deep dives'], ['star', 'Saved']]], ['Kept', [['ideas', 'Ideas']]], ['Set-up', [['interests', 'Interests'], ['sources', 'Sources'], ['remarks', 'Remarks'], ['posters', 'Posters']]]];
const PAGES = GROUPS.flatMap(g => g[1]);
let moreOpen = false;
let views = [], view, page = 'today', current = null, open = false, limit = 30, roomId = null;
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch {} };
const narrow = () => matchMedia('(max-width:1000px)').matches;
const side = () => view.detail === 'side' && !narrow();
export const where = () => ({page, view: view.id, view_version: view.version});

/* What a view gets. A view needs nothing else. */
const ctx = () => ({current, asking: $('#story.with-chat') ? current : null, point: $('#story') ? (i, f) => { if (!isDocked()) { dockChat($('#story'), i); fillStory() } mine = {id: 'mine', kind: 'figure', n: f.position, title: 'Figure ' + (f.position + 1), whole: true, of: i.key}; put('mine') } : null, title: '', summary: '', notice: null, end: null, sections: [],
  show: i => { const again = current === i.key && open; current = i.key; open = view.detail === 'side' && narrow() ? !again : true; render(); if (view.detail === 'dialog') story(i) },
  read: i => { act.open(i); current = i.key; open = true; render(); if (!side() && view.detail === 'dialog') story(i) },
  select: i => { current = i.key; open = false; render() },
  act: (name, i) => run(name, i),
  ask: (i, question) => { current = i.key; open = true; render(); story(); dockChat($('#story'), i); fillStory(); if (question) st.askWhenReady(i.key, question) },
  poster: i => { current = i.key; open = true; render(); story(); poster(i) },
  openInline: i => view.detail === 'side' && narrow() && open && current === i.key ? detail(i, ctx()) : null,
  collect: () => { sending = true; go('star') },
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
function list() { return {rooms: () => inRoom() && store.room ? [...new Set([...store.room.parts.flatMap(p => p.items), ...(view.detail === 'none' ? [] : store.room.fresh)])].map(st.item).filter(visible) : [], today: () => st.away() ? [] : st.todayItems(), all: st.everything, star: st.saved}[page]?.() || [] }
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
  c.summary = [h('span', {class: 'count'}, `${w.n(l.length, 'pick')} from ${w.n(store.items.size, 'item')}. ${left ? left + ' not read yet.' : 'All read.'}`), store.caught !== 'gap' && amount()];
  c.sections = sections();
  c.end = left ? end(null, 'That is the whole list for today.' + (c.sections.length ? ' The sections below are extra.' : ''), h('div', {class: 'btns'}, five(), btn('Mark the whole list as read', act.finish, 'b'))) : end('You are up to date', 'The next list comes tomorrow morning.', five(), ' ', !c.sections.length && btn('Browse everything', () => go('all'), 'b'));
  return view.today(l, c);
}
/* How many picks a day: set where they are seen. */
function amount() {
  const n = store.preference?.picks; if (!n) return null;
  const to = d => () => st.setAmount(Math.max(5, Math.min(40, (d > 0 ? Math.floor(n / 5) : Math.ceil(n / 5)) * 5 + d)));
  return h('span', {class: 'amount', role: 'group', 'aria-label': 'How many picks a day'}, btn('−', to(-5), null, {id: 'fewer', 'aria-label': 'Fewer a day', title: 'Fewer a day, from tomorrow', disabled: n <= 5}), h('b', {}, `${n} a day`), btn('+', to(5), null, {id: 'more-picks', 'aria-label': 'More a day', title: 'More a day, from now on', disabled: n >= 40}));
}
const five = () => store.caught !== 'gap' && btn('5 more today', st.moreToday, 'b', {id: 'five-more', title: 'Only today. The number for each day stays'});
function everything() {
  const f = st.filter, all = st.everything(), vis = all.slice(0, limit), reset = () => { limit = 30; st.changed() };
  const flip = (set, v, label) => btn(label, () => { set.has(v) ? set.delete(v) : set.add(v); reset() }, null, {'aria-pressed': String(set.has(v))});
  const q = h('input', {type: 'search', id: 'q', placeholder: 'Search titles and full texts', 'aria-label': 'Search', value: f.text});
  q.addEventListener('input', () => { limit = 30; st.search(q.value) });
  const done = h('input', {type: 'checkbox'}); done.checked = f.done; done.addEventListener('change', () => { f.done = done.checked; reset() });
  const sort = h('select', {'aria-label': 'Order'}, h('option', {value: 'best'}, 'Best first'), h('option', {value: 'new'}, 'Newest first')); sort.value = f.sort; sort.addEventListener('change', () => { f.sort = sort.value; reset() });
  const kinds = [...new Set([...Object.keys(w.KIND), ...store.order.map(i => i.kind)])].filter(k => store.order.some(i => i.kind === k) || f.kind.has(k)), up = s => s[0].toUpperCase() + s.slice(1);
  return [intro('Everything', `${w.n(all.length, 'item')}${f.done ? '' : ' not read yet'}, from the last 30 days.`),
    h('div', {class: 'filters'}, q, h('div', {class: 'grp', role: 'group', 'aria-label': 'Kind'}, kinds.map(k => flip(f.kind, k, w.KIND[k]))), h('div', {class: 'grp', role: 'group', 'aria-label': 'Topic'}, store.topics.map(t => flip(f.topic, t, up(t)))), sort, h('label', {}, done, ' Show what I have read')),
    vis.length ? view.items(vis, ctx()) : end('Nothing matches', 'Remove a filter, or show what you have read.', btn('Clear filters', () => { f.kind.clear(); f.topic.clear(); f.done = true; st.search('') }, 'b')),
    all.length > vis.length ? end(null, null, btn(`Show ${Math.min(30, all.length - vis.length)} more`, () => { limit += 30; render() }, 'b')) : vis.length > 0 && end(null, null, btn(`Mark these ${vis.length} as read`, () => st.change(vis.map(i => i.key), {done: true}, w.n(vis.length, 'item') + ' marked as read.'), 'b'))];
}
/* What the reader keeps. One list: what is not read yet, then what is read. From here it goes to NotebookLM. */
let sending = false; const unticked = new Set();
function savedPage() {
  const l = list(), fresh = l.filter(i => !S(i.key).done), read = l.filter(i => S(i.key).done), part = (t, l) => l.length > 0 && [h('h2', {class: 'h'}, `${t} (${l.length})`), view.items(l, ctx())];
  return [intro('Saved', 'What you saved for later. It stays here until you remove it, also when the source no longer lists it.'),
    !l.length ? end('Nothing is saved yet', 'Press “Save for later” below an article, a paper or a video. Then it waits here for you.', btn('Go to Today', () => go('today'), 'b'))
      : [toNotebook(l), view.detail === 'none' ? view.items(l, ctx()) : [part('Not read yet', fresh), part('Read', read)]]];
}
function toNotebook(l) {
  const a = collector(); if (!a) return null;
  const able = l.filter(canSend), on = able.filter(i => !unticked.has(i.key) && !(S(i.key).sent && !unticked.has('+' + i.key))), flip = i => { const s = S(i.key).sent, k = (s ? '+' : '') + i.key; unticked.has(k) ? unticked.delete(k) : unticked.add(k); render() };
  return h('div', {class: 'to-notebook'}, btn(`Send to ${a.label}`, () => { sending = !sending; render() }, 'b', {id: 'to-notebook', title: `${a.hint}, key ${a.key}`, 'aria-expanded': String(sending), 'aria-controls': 'send'}),
    sending && h('section', {id: 'send', 'aria-label': `Send to ${a.label}`}, h('p', {class: 'meta'}, `Tick what you want. The links are copied, then ${a.label} opens and you paste them. Papers go in with their full text.`),
      h('ul', {}, able.map((i, n) => { const x = h('input', {type: 'checkbox', id: 'send-' + n}); x.checked = on.includes(i); x.addEventListener('change', () => flip(i)); return h('li', {}, h('label', {}, x, h('span', {}, i.title, h('span', {class: 'meta'}, ' ' + (w.KIND[i.kind] || 'Item') + (S(i.key).sent ? ', ' + a.label_on : ''))))) })),
      able.length < l.length && h('p', {class: 'meta'}, `${w.n(l.length - able.length, 'item')} without a public address cannot be sent.`),
      on.some(i => i.kind === 'video' && Date.now() - new Date(i.published) < 4 * 864e5) && h('p', {class: 'meta'}, `A video here is less than 72 hours old. ${a.label} may not accept it yet.`),
      btn(on.length ? `Copy ${w.n(on.length, 'link')} and open ${a.label}` : 'Nothing is ticked', () => send(on, true), 'b main', {id: 'send-now', disabled: !on.length}),
      store.batches.length > 0 && [h('h3', {}, 'Copied before'), store.batches.map(b => h('p', {class: 'notice'}, `${w.n(b.n, 'link')} at ${b.at}`, btn('Copy again', async () => { if (await st.copy(b.text)) st.message('Copied again.') }, 'link')))]));
}

/* ---------- drawing ---------- */
function notice() {
  if (store.outdated) return h('p', {class: 'notice'}, h('b', {}, 'This page is older than the server.'), ' Reload it.', btn('Reload', () => location.reload(), 'link'));
  if (store.offline && store.loaded) return h('p', {class: 'notice'}, h('b', {}, 'The server does not answer.'), ' You see the last loaded list. Changes are kept here and sent later.', btn('Try again', st.load, 'link'));
  const bad = store.sources ? store.sources.sources.filter(s => s.enabled && s.last_error) : [];
  return bad.length > 0 && page === 'today' && h('p', {class: 'notice'}, h('b', {}, (bad.length > 3 ? `${bad.length} sources` : bad.map(s => s.name).join(', ')) + ' did not answer.'), ' The page uses their stored items.', btn('Details', () => go('sources'), 'link'));
}
function render() {
  if (!view) return;
  const a = document.activeElement, focus = a && {id: a.id, key: a.closest('[data-id]')?.dataset.id, story: !!a.closest('#story'), n: a.closest('[data-id]') ? [...a.closest('[data-id]').querySelectorAll('a,button')].indexOf(a) : -1, sel: a.selectionStart};
  const vis = shown();
  if (!vis.some(i => i.key === current) && !$('#story')) { current = (vis.find(i => !S(i.key).done) || vis[0] || {}).key || null; open = false }
  body.className = cls('view-' + view.id, picking() && 'choosing', moreOpen && 'more-open', (store.busy || store.fetching) && 'fetching'); document.title = (inRoom() && store.room?.name || PAGES.find(p => p[0] === page)[1]) + ' · Newsroom';
  const pick = h('select', {id: 'view', 'aria-label': 'View'}, views.map(v => h('option', {value: v.id}, v.name))); pick.value = view.id; pick.addEventListener('change', () => setView(pick.value));
  const unread = st.saved().filter(i => !S(i.key).done).length, tab = ([id, label]) => h('li', {}, btn(id === 'star' && unread ? [label, h('span', {class: 'number', title: 'Not read yet'}, String(unread))] : label, () => id === 'rooms' && inRoom() ? enter(null) : go(id), null, {id: 'nav-' + id, 'aria-current': page !== id ? null : id === 'rooms' && inRoom() ? 'true' : 'page'})), inMore = GROUPS.slice(2).some(g => g[1].some(p => p[0] === page));
  $('#head').replaceChildren(h('div', {class: 'wrap'}, h('div', {class: 'brand'}, 'Newsroom'),
    h('nav', {id: 'pages', 'aria-label': 'Pages'}, GROUPS.slice(0, 2).map(([name, l]) => h('ul', {'aria-label': name}, l.map(tab)))),
    h('div', {class: 'tools'}, store.offline && h('span', {}, 'Server not reachable'),
      btn('Remark', startRemark, 'link', {id: 'remark-button'}), btn(store.busy || store.fetching ? 'Updating…' : 'Refresh', st.refresh, 'link', {id: 'refresh-button', title: store.updated ? 'Updated ' + w.when(store.updated) : null}),
      btn('More', () => showMore(!moreOpen), cls('more-button', inMore && 'here'), {id: 'more-button', 'aria-expanded': String(moreOpen), 'aria-controls': 'more'}), morePanel(pick))));
  const main = !store.loaded ? [store.offline ? intro('The newsroom does not answer', 'The server or the Tailscale connection may be off. What you saved is safe.') : skeleton(9), store.offline && end(null, null, btn('Try again', st.load, 'b main'))]
    : {today, all: everything, star: savedPage, hot: () => topicsPage(intro), rooms: () => inRoom() ? roomPage(view, ctx(), visible) : roomsPage(intro), remarks: () => remarksPage(intro, end), interests: () => interestsPage(intro), sources: () => sourcesPage(intro), ideas: () => ideasPage(intro, end), posters: () => postersPage(intro, key => { const i = st.item(key); if (i) { current = key; open = true; render(); story(i) } })}[page]();
  const onSide = side() && vis.length > 0, i = st.item(current), y = $('.stick')?.scrollTop, same = $('.stick')?.dataset.key === current;
  const thePage = $('#page'), before = [...thePage.childNodes];
  thePage.append(h('div', {class: cls('cols', onSide && 'side')}, h('div', {}, notice(), ...[main].flat(9).filter(Boolean)),
    onSide && h('aside', {'aria-label': 'Details'}, h('div', {class: 'stick', 'data-key': current}, i ? detail(i, ctx()) : null))));
  fillExhibits(thePage.lastChild, before); before.forEach(e => e.remove());      // exhibits go on running
  if (same && y) $('.stick').scrollTop = y;
  $('#foot').replaceChildren(`Newsroom ${store.version || ''}. `, btn('What changed', changes, 'link'), ' ', btn('Keys', help, 'link keys', {id: 'keys-button'}), store.updated ? ` Updated ${w.when(store.updated)}.` : '');
  chatKeys(st.item(current));
  view.after?.($('#page'), ctx());      // the view may measure now, for example to fit headlines
  if ($('#story')) fillStory();
  drawPins(where());
  if (focus?.id && focus.id !== 'story') { const e = document.getElementById(focus.id); e?.focus({preventScroll: true}); if (focus.id === 'q') e.setSelectionRange(focus.sel, focus.sel) }
  else if (focus?.key && focus.n >= 0) (focus.story ? $('#story') : $('#page'))?.querySelectorAll(`[data-id="${CSS.escape(focus.key)}"]`)[0]?.querySelectorAll('a,button')[focus.n]?.focus({preventScroll: true});
}
const cls = (...a) => a.filter(Boolean).join(' ');
const keysOn = () => remember('keys') !== 'off';
/* Behind "More": the other pages and what the reader can set. A disclosure, not a menu: the Tab key goes through it. */
function morePanel(pick) {
  const bad = store.sources ? store.sources.sources.filter(s => s.enabled && s.last_error).length : 0;
  const go2 = id => () => { go(id); const t = $('#page h1') || $('#page'); t.tabIndex = -1; t.focus({preventScroll: true}) };
  const check = (id, label, on, set) => { const x = h('input', {type: 'checkbox', id}); x.checked = on; x.addEventListener('change', () => set(x.checked)); return h('label', {class: 'set'}, label, x) };
  return h('div', {id: 'more', class: 'panel', hidden: !moreOpen}, h('nav', {'aria-label': 'More pages'}, GROUPS.slice(2).map(([name, l]) => [h('h2', {}, name), h('ul', {}, l.map(([id, label]) => h('li', {}, btn([label, id === 'sources' && bad > 0 && h('span', {class: 'neg'}, bad + ' did not answer')], go2(id), 'link', {id: 'nav-' + id, 'aria-current': page === id ? 'page' : null}))))])),
    h('label', {class: 'set'}, 'View', pick), check('set-posters', 'Posters when I open an item', st.autoPoster(), on => st.autoPoster(on)), check('set-keys', 'Keyboard shortcuts', keysOn(), on => { remember('keys', on ? 'on' : 'off'); render() }));
}
function showMore(on, back) { if (on === moreOpen) return; moreOpen = on; render(); if (back) $('#more-button').focus() }
$('#head').addEventListener('keydown', e => { if (e.key === 'Escape' && moreOpen) { e.preventDefault(); e.stopPropagation(); showMore(false, true) } });
$('#head').addEventListener('focusout', e => { if (moreOpen && e.relatedTarget && !e.relatedTarget.closest('#more,#more-button')) setTimeout(() => showMore(false)) });
addEventListener('click', e => { if (moreOpen && !e.target.closest('#more,#more-button')) showMore(false) });

/* The large window of one item. It grows out of its tile. When the chat is open, it moves to the side and talks about this item. */
function story(about = st.item(current)) {
  if ($('#story')?.open === false) closeStory();      // closed, but its event has not arrived yet
  if (!$('#story')) {
    const from = $('#page').querySelector(`[data-id="${CSS.escape(current)}"]`)?.getBoundingClientRect(), d = h('dialog', {id: 'story', 'aria-label': 'Item'}, h('div', {class: 'story-main'}), h('p', {class: 'said', role: 'status'}));
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && closeMore(true)) { e.preventDefault(); e.stopPropagation() } });
    d.addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('.more-up')) closeMore() });
    d.addEventListener('click', e => { if (e.target.isConnected && !e.target.closest('.more-up')) closeMore() });
    d.addEventListener('close', () => { if (!d.isConnected) return; onIt = mine = null; undockChat(); rescueToast(); d.remove(); render() }); body.append(d); d.showModal(); fillStory();
    if (about && (chatOpen() || kindOf(about).chat && store.ai_on)) { dockChat(d, about, true); fillStory() }      // the way an item opens: with its poster and the chat, and the keyboard stays free
    const to = d.getBoundingClientRect();
    if (from?.width && !matchMedia('(prefers-reduced-motion:reduce)').matches) d.animate([{transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px,${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width},${from.height / to.height})`, opacity: .3}, {transform: 'none', opacity: 1}], {duration: 200, easing: 'ease-out'});
  } else fillStory();
}
function fillStory() {
  const d = $('#story'), i = st.item(current); if (!i) return d.close();
  sameFocus(d, () => {
    const m = d.querySelector('.story-main');
    if (d.dataset.of !== i.key) {      // what is shown is chosen once, when the item opens (R-POST-7)
      d.dataset.of = i.key; moreOnPoster = away = false; showNew(i);
      if (!onIt || onIt === 'poster') onIt = i.poster ? 'poster' : null;
      clearTimeout(soon); const read = st.loadPoster(i.key); soon = setTimeout(async () => { await read; if ($('#story') && current === i.key) st.posterAlone(i) }, 1200);      // not for items that are only passed
    }
    const y = m.dataset.key === i.key ? m.scrollTop : 0; m.dataset.key = i.key;
    m.replaceChildren(h('div', {class: 'top'}), h('div', {class: 'poster-line'}), detail(i, ctx(), true), h('div', {class: 'stage-foot'})); m.scrollTop = y;
    drawStage(true);
  });
}
/* Buttons of the window are drawn again when something is new. The keyboard stays on the same one. */
function sameFocus(d, draw) {
  const a = document.activeElement, f = d.contains(a) && a.dataset.f; draw();
  if (f && !a.isConnected) d.querySelector(`[data-f="${f}"]`)?.focus({preventScroll: true});
}
/* The stage (R-ASK-10) takes the place of the item while something is shown. It is drawn again only when it changes, so that a simulation keeps running. */
let soon = 0, onIt = null, mine = null, drawnStage = '';
/* Posters (R-POST). One rule: what is on the screen changes only when the reader does something. Anything else changes words in a line whose place is reserved. */
let away = false, moreOnPoster = false;      // open: what to take away, more actions
const MAKING = 'Making the poster, about 1 minute';
const hasPoster = i => st.mayPoster(i) || (st.posters.get(i.key)?.state || 'none') !== 'none';
const showNew = i => { const p = st.posters.get(i.key); if (p) delete p.shown };
const makeIt = i => { st.heldBack.delete(i.key); st.makePoster(i.key) };
/* How far the poster is, for an item that has none to show. */
function posterState(i) {
  const p = st.posters.get(i.key), why = st.heldBack.get(i.key), make = btn('Make a poster', () => makeIt(i), 'link', {'data-f': 'make'});
  if (!p) return null;
  if (p.state === 'failed') return [h('span', {class: 'why', title: p.error}, p.error), btn('Try again', () => makeIt(i), 'link', {'data-f': 'make'})];
  if (p.state === 'working' || !p.unwanted && !why && st.autoPoster() && st.mayPoster(i)) return h('span', {class: 'meta'}, MAKING);
  return [why && h('span', {class: 'why', title: why}, why), make];
}
/* The line above the text of an item. Its height is always the same. */
function posterLine(i) {
  if (!hasPoster(i)) return h('div', {class: 'poster-line', hidden: true});
  const p = st.posters.get(i.key), open = away && p?.digest;
  return h('div', {class: 'poster-line'}, h('div', {class: 'row'}, h('span', {}, p?.digest && btn('What to take away', () => { away = !away; fillStage() }, 'link', {'data-f': 'away', 'aria-expanded': String(!!open), 'aria-controls': 'takeaway'})),
    h('span', {class: 'state'}, p?.html ? btn('Show the poster', () => put('poster'), 'b', {'data-f': 'show'}) : posterState(i))),
    open && h('section', {id: 'takeaway', class: 'takeaway', 'aria-label': 'What to take away'}, h('div', {class: 'txt'}, readable(p.digest)), h('p', {class: 'meta'}, named('Written by Claude from the source.'))));
}
/* The poster as a thing on the stage. p.shown: what the reader still sees, while a new one waits. */
function posterOf(i) {
  if (!hasPoster(i)) return null;
  const p = st.posters.get(i.key), s = p?.shown || p, made = !!p?.html, state = !made && posterState(i);
  return {id: 'poster', kind: 'made', title: 'Poster', whole: made, live: false, html: s?.html, pdf: p?.pdf, step: made ? s.made_at : [p?.state, p?.error, st.heldBack.get(i.key)].join(),
    foot: made && (look => posterFoot(i, p, look)), footMark: made && [p.state, p.error, p.quick, p.can_go_back, !!p.shown, footMark(i)].join(),
    wait: !made && h('div', {class: 'stage-wait'}, state && h('p', {class: 'state'}, state), p?.state === 'working' && h('p', {class: 'meta'}, 'You can read the original meanwhile.'))};
}
/* The line at the bottom of an open item, the same under the poster and under the text: what the reader can do, how the poster is doing, and More. */
const room = () => Math.max(2, Math.floor(((isDocked() && !narrow() ? innerWidth - Math.max(480, chatWidth()) : innerWidth) - 330) / 118));
const footMark = i => [moreOnPoster, room(), isDocked(), i.talked, JSON.stringify(S(i.key))].join();
function posterFoot(i, p, look) {
  const made = !!p?.html, busy = made && p.state === 'working', b = (label, f, on, c = 'link', more) => btn(label, on, c, {'data-f': f, ...more}), anew = () => st.makePoster(i.key), whole = made && (p.quick || p.shown?.quick), able = buttons(i, ctx(), 'open'), first = able.filter(x => !x.behind).slice(0, room()), all = able.filter(x => !first.includes(x));
  for (const x of all) { x.className = 'link'; x.addEventListener('click', () => closeMore()) }
  const slot = !made ? null : p.shown ? b(whole ? 'Show the full poster' : 'Show the new version', 'slot', () => { showNew(i); placeOf(i.key, 0); fillStage(); $('#story .stage')?.focus({preventScroll: true}) }, 'b main')
    : busy ? h('span', {class: 'meta'}, p.quick ? 'Making the full poster, about 5 minutes' : 'Making the new version, about 5 minutes')
    : p.error ? [h('span', {class: 'why', title: p.error}, p.error), p.quick && b('Try again', 'slot', anew)] : p.quick ? b('Make the full poster', 'slot', anew, 'b') : null;
  const act = f => () => { closeMore(); f() }, more = !made ? [] : [i.discussion && b('Discussion beside the chat', 'talk', act(() => source(i, 'discussion'))), b(named('Show Claude what I see'), 'look', act(look)), !busy && p.can_go_back && b('Undo the last change', 'undo', act(() => st.posterBack(i.key))),
    !busy && !p.quick && b('Make it anew', 'anew', act(() => { if (confirm('Make this poster anew? It takes some minutes. The present one stays until then.')) anew() })), !busy && b('Delete the poster', 'delete', act(() => { if (confirm('Delete this poster?')) { put(null); st.deletePoster(i.key) } }))];
  return h('div', {class: 'stage-foot poster-foot' + (made && p.shown ? ' waits' : '')}, b(named('Talk with Claude'), 'ask', () => talkAbout(i, () => prepareQuestion(chatKey(), '')), 'b'), first, h('div', {class: 'slot' + (slot ? '' : ' empty')}, slot),
    h('div', {class: 'more-up'}, b('More', 'more', () => { moreOnPoster = !moreOnPoster; fillStage() }, 'b', {'aria-expanded': String(moreOnPoster), 'aria-controls': 'poster-more'}), moreOnPoster && h('div', {id: 'poster-more', class: 'panel'}, all, all.length > 0 && more.some(Boolean) && h('hr'), more)));
}
function closeMore(back) { if (!moreOnPoster) return false; moreOnPoster = false; fillStage(); if (back) $('#story [data-f=more]')?.focus(); return true }
st.onPoster((key, old, p) => {
  const d = $('#story'); if (!d || current !== key) return;
  if (old && (old.state !== p.state || old.error !== p.error)) d.querySelector('.said').textContent = p.state === 'working' ? 'Making the poster.' : p.error || (p.html ? 'The poster is ready.' : '');
  fillStage();
});
/* From a place on the poster to the same place in the original (R-POST-5). Only addresses of the item itself. */
function source(i, to) {
  const [, kind, x] = /^(page|figure|text):(.*)$/s.exec(to) || [, to, ''], pdf = st.posters.get(i.key)?.pdf, open = u => { window.open(u, '_blank', 'noopener'); if (!to) act.open(i) };
  if (kind === 'figure' && i.figures?.some(f => f.position === +x)) { mine = {id: 'mine', kind: 'figure', n: +x, title: 'Figure', whole: true, of: i.key}; return put('mine') }
  if (kind === 'discussion' && i.discussion) { mine = {id: 'mine', kind: 'discussion', n: null, title: 'Discussion', whole: true, of: i.key}; return put('mine') }
  if (kind === 'page' && pdf && +x > 0) return open(pdf + '#page=' + +x);
  if (i.url) open(kind === 'text' && x.trim() ? i.url.split('#')[0] + '#:~:text=' + encodeURIComponent(x.trim()).replace(/-/g, '%2D') : i.url);
}
async function poster(i) { clearTimeout(soon); await st.loadPoster(i.key); if ($('#story') && current === i.key) { if (['none', 'failed'].includes(st.posters.get(i.key)?.state)) await st.makePoster(i.key); put('poster') } }
function put(id) {
  if (id === 'poster' && onIt !== id && st.item(current)) showNew(st.item(current));
  onIt = id; moreOnPoster = false; fillStage();
  const d = $('#story'); if (d && !d.contains(document.activeElement) || document.activeElement === d) d.querySelector('.chat-tabs .on')?.focus({preventScroll: true});
}
function fillStage() { const d = $('#story'); if (d) sameFocus(d, drawStage) }
function drawStage(anew) {
  const d = $('#story'), i = st.item(current); if (!d || !i) return;
  const line = posterLine(i), there = d.querySelector('.poster-line'); if (there.outerHTML !== line.outerHTML) there.replaceWith(line);
  const key = isDocked() ? chatKey() : i.key, p = posterOf(i), all = [...(p ? [p] : []), ...(mine?.of === i.key ? [mine] : []), ...showsOf(key)], s = all.find(x => x.id === onIt); if (!s) onIt = null;
  d.classList.toggle('wide', onIt === 'poster');
  const newest = [...new Map(all.map(x => [x.kind === 'made' || x.kind === 'discussion' ? x.title + (x.n || '') : x.id, x])).values()], mark = JSON.stringify([key, onIt, s?.whole, s?.live, s?.step, s?.footMark, !s && footMark(i), newest.map(x => [x.id, x.title])]);
  if (anew !== true && mark === drawnStage && (!s || d.querySelector('.stage'))) return;
  const old = d.querySelector('.stage'), id = JSON.stringify([onIt === 'poster' ? i.key : key, onIt, s?.whole, s?.live && !s.whole, s?.step]); drawnStage = mark;
  const tab = (label, to) => btn(label, () => put(to), to === onIt ? 'on' : null, {'aria-pressed': String(to === onIt), title: label, 'data-f': 'tab-' + to}), tabs = newest.map(x => tab(x.title, x.id));
  const top = h('div', {class: 'top'}, newest.length > 0 && h('div', {class: 'chat-tabs', role: 'group', 'aria-label': 'On the stage'}, p && tabs.shift(), tab('Original text', null), tabs), btn('Close', () => d.close(), 'link', {'data-f': 'close'}));
  d.querySelector('.story-main').hidden = !!s;
  if (!s) { old?.remove(); d.querySelector('.story-main .stage-foot').replaceWith(posterFoot(i)); d.querySelector('.story-main .top').replaceWith(top); return }
  d.querySelector('.story-main .stage-foot').replaceChildren();
  if (old?.dataset.shown === id) { old.querySelector('.top').replaceWith(top); if (s.foot) old.querySelector('.poster-foot').replaceWith(s.foot(look)); return }
  const to = onIt === 'poster' ? {give: x => talkAbout(i, () => giveClaude(chatKey(), x)), ask: t => talkAbout(i, () => prepareQuestion(chatKey(), t)), repair: t => talkAbout(i, () => st.askItem(chatKey(), t.replace('on the stage', 'beside us'))), source: x => source(i, x)} : {give: x => giveClaude(key, x), ask: t => prepareQuestion(key, t), repair: t => st.askItem(key, t)}, box = h('div', {class: 'stage', tabindex: '-1', 'aria-label': s.title, role: 'region'}, top, onStage(s, onIt === 'poster' ? i.key : key, i, to)); box.dataset.shown = id;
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
const pass = h('button', {type: 'button', id: 'pass', hidden: true}, named('Show Claude'));
pass.addEventListener('pointerdown', e => e.preventDefault());
pass.addEventListener('click', () => { const t = String(getSelection()).trim(), i = st.item(current), talk = !!getSelection().anchorNode?.parentElement?.closest('.stage-talk'); pass.hidden = true; getSelection().removeAllRanges(); if (!t || !i) return; if (!isDocked()) { dockChat($('#story'), i); fillStory() } giveClaude(chatKey(), {label: 'a passage from ' + (talk ? 'the discussion on Hacker News' : '“' + i.title + '”'), text: t.slice(0, 4000)}) });
document.addEventListener('selectionchange', () => {
  const g = getSelection(), m = [...document.querySelectorAll('#story .story-main, #story .stage-talk')].find(x => x.contains(g.anchorNode)), r = m && !g.isCollapsed && m.contains(g.focusNode) && String(g).trim().length > 2 && g.getRangeAt(0).getBoundingClientRect(); pass.hidden = !r; pass.textContent = named('Show Claude');
  if (r) { if (pass.parentElement !== $('#story')) $('#story').append(pass); pass.style.setProperty('left', Math.max(8, Math.min(innerWidth - 130, r.right - 60)) + 'px'); pass.style.setProperty('top', Math.max(8, Math.min(innerHeight - 50, r.bottom + 8)) + 'px') }
});
const rescueToast = () => { const t = $('#toast'); if (t.closest('dialog')) body.append(t) };
function closeStory() { const d = $('#story'); if (d) { onIt = mine = null; undockChat(); rescueToast(); d.remove() } }

let timer;
st.onMessage((text, undo) => { const t = $('#toast'), d = [...document.querySelectorAll('dialog[open]')].pop(); (d || body).append(t); t.replaceChildren(text, undo ? btn('Undo', st.undo) : ''); t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true }, undo ? 6000 : 4000) });

let todayAt = 0;      // how far the reader had scrolled Today, for the way back
function go(p) { closeStory(); moreOpen = false; if (page === 'today' && p !== 'today') todayAt = scrollY; page = p; if (p !== 'rooms' || roomId !== null) { roomId = null; st.openRoom(null) } open = false; limit = 30; current = null; $('#toast').hidden = true; render(); scrollTo(0, 0); if (p === 'posters') { st.loadPosters() } if (p === 'sources') st.loadSources(); if (p === 'ideas') st.loadIdeas(); if (p === 'hot') st.loadTopics(); if (p === 'rooms') st.loadRooms(); if (p === 'interests') st.loadInterests(); if (p === 'remarks') st.loadRemarks() }
function enter(id) { closeStory(); moreOpen = false; page = 'rooms'; roomId = id; current = null; open = false; st.openRoom(id); if (id === null) st.loadRooms(); render(); scrollTo(0, 0) }
async function setView(id) {
  const v = views.find(x => x.id === id) || views[0];
  if (v.css && !document.querySelector(`link[href="${v.css}"]`)) await new Promise(ok => { const l = h('link', {rel: 'stylesheet', href: v.css}); l.onload = l.onerror = ok; document.head.append(l) });
  closeStory(); moreOpen = false; view = v; open = false; remember('view', v.id); render(); find();
}
const find = () => current && $('#page').querySelector(`[data-id="${CSS.escape(current)}"]`)?.scrollIntoView({block: 'nearest'});
function move(d) { const l = shown(); if (!l.length) return; current = l[Math.max(0, Math.min(l.length - 1, l.findIndex(i => i.key === current) + d))].key; if (view.detail === 'side' && narrow()) open = true; render(); find() }

const KEYS = [['j / k', 'next / previous item'], ['Enter or o', 'open the source, counts as read'], ['d', 'show the item large'], ['a', 'the same, and write to the chat'], ['p', 'poster: learn the topic of the item'], ['u', 'undo'], ['t', 'open or close the chat'], ['r', 'write a remark: click a place'], ['m', 'show or hide the marks of remarks'], ['v', 'next view'], ['/', 'search everything'], ['1 to 9, 0', 'change the page']];
function help() { box('Keys', h('dl', {}, [...KEYS.slice(0, 5), ...Object.values(store.actions).filter(a => a.key && a.key !== 'o').map(a => [a.key, named((a.hint || a.label).replace(/ ?\(\{\w+\}\)/, ''))]), ...KEYS.slice(5)].flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))) }
async function changes() { box('What changed', h('p', {class: 'pre'}, await (await fetch('/changes.txt')).text())) }
function box(title, content) { const d = h('dialog', {}, h('h2', {}, title), content, btn('Close', () => d.close(), 'b')); d.addEventListener('close', () => { rescueToast(); d.remove() }); body.append(d); d.showModal() }
addEventListener('keydown', async e => {
  if (e.ctrlKey || e.metaKey || e.altKey || picking() || document.querySelector('dialog[open]:not(#story)')) return;
  const a = document.activeElement, k = e.key;
  if (!keysOn() && k !== 'Escape') return;      // WCAG 2.1.4: single keys can be switched off
  if (a && (['SELECT', 'TEXTAREA'].includes(a.tagName) || a.tagName === 'INPUT' && a.type !== 'checkbox')) { if (k === 'Escape') a.blur(); return }
  if (k === 'Enter' && /^(A|BUTTON)$/.test(a?.tagName)) return;
  const i = st.item(current) && page !== 'remarks' && page !== 'sources' && page !== 'hot' && page !== 'interests' && st.item(current);
  const any = {j: () => move(1), k: () => move(-1), '/': () => { go('all'); $('#q').focus() }, '?': help, u: st.undo, r: startRemark, t: () => $('#story:not(.with-chat)') ? ctx().ask(st.item(current)) : toggleChat(), m: togglePins, v: () => setView(views[(views.indexOf(view) + 1) % views.length].id)};
  const one = {d: () => { open = true; render(); if (!side()) view.detail === 'dialog' ? story(i) : find() }, a: () => ctx().ask(i), p: () => ctx().poster(i), Enter: () => runAction('open', i, ctx())};
  const id = i && !any[k] && !one[k] && byKey(i, k), f = /^[0-9]$/.test(k) ? () => go(PAGES[(+k || 10) - 1][0]) : any[k] || (i && one[k]) || (id && (() => { runAction(id, i, ctx()); if (['done', 'hidden'].includes(store.actions[id].mark)) find() }));
  if (f) { e.preventDefault(); f() }
});
let was = narrow(); addEventListener('resize', () => { if (narrow() !== was) { was = narrow(); render() } else { view?.after?.($('#page'), ctx()); drawPins(where()) } });

/* A click on the background closes what is open. The press must begin there too, so that selecting text does not close it. */
let pressed = null;
addEventListener('pointerdown', e => { pressed = e.target });
addEventListener('click', e => { const d = e.target; if (d.tagName === 'DIALOG' && pressed === d) { const b = d.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) d.close() } });
setUpRooms({go: enter, talk: talkInRoom, redraw: render});
setUpChat({undocked: () => { if ($('#story')) fillStory() }, sized: () => fillStage(), day: () => store.day, room: () => { const r = inRoom() && store.room; return r && r.parts.length ? {key: r.key, title: r.name, questions: r.questions} : null }, item: () => st.item(current), open: i => { current = i.key; open = true; render(); if (side()) find(); else if (view.detail !== 'none') { story(); if (chatOpen() && !isDocked()) { dockChat($('#story'), i); fillStory() } } else if (!shown().some(x => x.key === i.key)) { const f = st.filter; f.kind.clear(); f.topic.clear(); f.done = true; st.search(''); page = 'all'; limit = Math.max(30, st.everything().findIndex(x => x.key === i.key) + 1); current = i.key; render() } }});
st.onChange(render);
/* What the back gesture closes, the last one first. The chat counts only where it covers the page. */
setUpBack(() => [page !== 'today' && (() => { go('today'); scrollTo(0, todayAt) }), inRoom() && (() => enter(null)), $('#story')?.open && (() => $('#story')?.close()), chatOpen() && !isDocked() && matchMedia('(max-width:640px)').matches && (() => toggleChat(false)),
  moreOpen && (() => showMore(false)), ...[...document.querySelectorAll('dialog[open]:not(#story)')].map(d => () => d.close()), picking() && startRemark].filter(Boolean));
views = (await Promise.all((await (await fetch('/views.json')).json()).map(async f => (await import(f)).view))).sort((a, b) => a.order - b.order);
await setView(remember('view') || 'newspaper');
await st.load();
st.loadRemarks(); st.loadSources(); st.loadPreference(); st.live();
setInterval(() => { if (store.fetching || store.loaded && !store.items.size) st.load() }, 8000);
