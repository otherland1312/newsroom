/* Data and actions. All views share this file. It draws nothing. */
/* @relation(R-CORE-6, R-CORE-9, R-INT-5, R-INT-7, R-HOST-10, R-POST-7, R-QUA-2, scope=file) */
import {nameKinds} from './words.js';
export const API = '/api/v1';
const client = crypto.randomUUID();
const EMPTY = {kinds: {}, actions: {}, signs: {}, poster_seconds: {}, posterPage: null, day: '', items: [], today: [], catch_up: [], away_days: 0, topics: [], updated: null, fetching: false, version: ''};
export const store = {...EMPTY, items: new Map(), order: [], state: {}, remarks: [], sources: null, room: null, rooms: null, roomItems: new Map(), keptItems: new Map(), loaded: false, offline: false, busy: false, caught: '', undo: [], batches: [], outdated: false};
/* Texts are written with the name of the usual model. Another one is called by its own name. */
export const named = text => text.replaceAll('Claude', () => store.ai || 'Claude');
const listeners = new Set();
export const onChange = f => listeners.add(f);
export const changed = () => listeners.forEach(f => f());
let say = () => {};
export const onMessage = f => { say = f };
export const message = (text, undo) => say(text, undo);

async function call(method, path, body) {
  const r = await fetch(API + path, {method, headers: body === undefined ? {} : {'Content-Type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
  if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).detail || 'Error ' + r.status); e.status = r.status; throw e }
  return r.status === 204 ? null : r.json();
}

export const S = key => store.state[key] || {};
export const item = key => store.roomItems.get(key) || store.items.get(key) || store.keptItems.get(key);
const visible = i => i && !S(i.key).hidden;

export async function load() {
  const before = changes;
  try {
    const d = await call('GET', '/newsroom');
    if (d.api !== 1) store.outdated = true;
    if (store.caught && !d.away_days) { d.away_days = store.away_days; d.catch_up = store.catch_up }
    const {items, state, kept, ...rest} = d;
    nameKinds(rest.kinds);
    store.keptItems = new Map(kept.map(i => [i.key, i]));
    Object.assign(store, rest, {items: new Map(items.map(i => [i.key, i])), order: items, loaded: true, offline: false});
    if (!waiting.size && !sending && before === changes) store.state = {...store.room?.state_of, ...state};
    store.at = Date.now();
  } catch { store.offline = true }
  changed();
}

/* Changes are sent in order. What could not be sent stays here and is tried again. */
const waiting = new Map();
let sending = false, changes = 0;      // an answer that the server gave before a change must not undo it
async function flush() {
  if (sending || !waiting.size) return;
  sending = true;
  const batch = Object.fromEntries(waiting);
  waiting.clear();
  try { await call('PATCH', '/state', {client, changes: batch}); if (store.offline) { store.offline = false; changed() } }
  catch (e) {
    for (const [k, v] of Object.entries(batch)) waiting.set(k, {...v, ...waiting.get(k)});
    if (e.status) { waiting.clear(); message('Not saved: ' + e.message); sending = false; return load() }
    if (!store.offline) { store.offline = true; message('Not saved yet: the server does not answer. The page tries again.'); changed() }
    setTimeout(flush, 5000);
  }
  sending = false;
  if (waiting.size && !store.offline) flush();
}
addEventListener('beforeunload', e => { if (waiting.size) e.preventDefault() });

function put(fields) {
  changes++;
  for (const [k, f] of Object.entries(fields)) {
    store.state[k] = {...S(k), ...f};
    waiting.set(k, {...waiting.get(k), ...f});
  }
  flush();
}
export function change(keys, fields, text) {
  store.undo.push(Object.fromEntries(keys.map(k => [k, Object.fromEntries(Object.keys(fields).map(f => [f, !!S(k)[f]]))])));
  if (store.undo.length > 50) store.undo.shift();
  put(Object.fromEntries(keys.map(k => [k, fields])));
  if (text) message(text, true);
  changed();
}
export function undo() {
  if (!store.undo.length) return message('Nothing to undo.');
  put(store.undo.pop());
  message('Undone.');
  changed();
}

/* ---------- lists ---------- */
export const away = () => store.away_days > 0 && !store.caught;
export const todayItems = () => (store.caught === 'gap' ? store.catch_up : store.today).map(item).filter(visible);
const everywhere = () => { const l = new Map([...store.items, ...store.keptItems, ...store.roomItems]); return [...l.values()] };
/* queued: a page before 0.24 had a second list, for NotebookLM. What was on it is saved. */
export const isSaved = i => !!(S(i.key).star || S(i.key).queued);
export const saved = () => everywhere().filter(i => isSaved(i) && visible(i)).sort((a, b) => !!S(a.key).done - !!S(b.key).done);      // what is not read yet comes first
export const taught = mark => everywhere().filter(i => S(i.key)[mark]);
export const extras = (kinds, n) => { const used = new Set(todayItems().map(i => i.key));
  return store.order.filter(i => kinds.includes(i.kind) && !i.blocked && !used.has(i.key) && !S(i.key).done && visible(i)).slice(0, n) };
export const filter = {kind: new Set(), topic: new Set(), text: '', done: false, sort: 'best', found: null};
export function everything() {
  const f = filter, pos = f.found && new Map(f.found.map((k, n) => [k, n]));
  const l = store.order.filter(i => visible(i) && (f.done || !S(i.key).done) && (!f.kind.size || f.kind.has(i.kind)) && (!f.topic.size || i.topics.some(t => f.topic.has(t))) && (!pos || pos.has(i.key)));
  if (pos && f.sort === 'best') l.sort((a, b) => pos.get(a.key) - pos.get(b.key));
  if (f.sort === 'new') l.sort((a, b) => b.published.localeCompare(a.published) || b.score - a.score);
  return l;
}
let searching = 0;
export function search(text) {
  filter.text = text;
  clearTimeout(searching);
  if (!text.trim()) { filter.found = null; return changed() }
  searching = setTimeout(async () => { try { const r = await call('GET', '/search?q=' + encodeURIComponent(text)); if (filter.text === text) { filter.found = r.keys; changed() } } catch { message('The search does not answer.') } }, 200);
}

/* ---------- actions, the same in every view ---------- */
export const act = {
  open: i => { if (!S(i.key).done) change([i.key], {done: true}) },
  star: i => { const on = !isSaved(i); change([i.key], {star: on, queued: false}, on ? 'Saved. You find it at the top under Saved, until you remove it.' : 'Removed from Saved.') },
  more: i => { const on = !S(i.key).more;
    if (on && !i.like?.length) return message('Nothing to learn from this one: it has no known topic, and anybody can post in its source.');
    change([i.key], {more: on}, on ? `From tomorrow you see more about: ${i.like.join(', ')}.` : 'Taken back.') },
  done: i => change([i.key], {done: !S(i.key).done}),
  hide: i => change([i.key], {hidden: true, star: false, queued: false, more: false}, 'Not shown again.' + (i.like?.length ? ` From tomorrow you see less about: ${i.like.join(', ')}.` : '')),
  finish: () => change(todayItems().map(i => i.key), {done: true}, 'All read for today.'),
};
/* Ask at once, also when the talk is not loaded yet. */
export async function askWhenReady(key, question) { if (talks.get(key)?.connected === undefined) await loadTalk(key); if (talks.get(key)?.connected && !talks.get(key).live) askItem(key, question) }
export async function catchUp(how) { store.caught = how; changed(); try { await call('POST', '/visit', {}) } catch { store.offline = true; changed() } }
export async function refresh() {
  if (store.busy) return;
  store.busy = true; changed();
  try { const r = await call('POST', '/refresh', {}); message(r.done ? 'Updated. Today’s list stays as it is, new items are in Everything.' : 'An update is already running.') } catch { store.offline = true }
  store.busy = false;
  await load();
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const a = document.createElement('textarea'); a.value = text; a.className = 'offscreen'; document.body.append(a); a.select();
  let ok = false; try { ok = document.execCommand('copy') } catch {} a.remove();
  if (!ok) message('The browser blocked the clipboard.');
  return ok;
}
export const fullText = async i => (await call('GET', '/items/text?nice=true&key=' + encodeURIComponent(i.key))).body;
export const pictureOf = (i, n = 0) => `${API}/picture?key=${encodeURIComponent(i.key)}&n=${n}`;
/* Figures of an item that nobody has looked at yet. Asked once, when the reader opens the item. */
const asked = new Set();
export async function wantFigures(i) {
  if (i.figures_known || asked.has(i.key)) return;
  asked.add(i.key);
  try { await call('POST', '/figures?key=' + encodeURIComponent(i.key), {}) } catch {}   // the event "items" brings them
}

/* ---------- posters ---------- */
export const posters = new Map();
/* Tells what is new about a poster: (key, before, now). The page itself is not drawn again, so that the reader is not disturbed. */
let tell = () => {};
export const onPoster = f => { tell = f };
export async function loadPoster(key) {
  const old = posters.get(key); let p;
  try { p = await call('GET', '/poster?key=' + encodeURIComponent(key)) } catch { return }
  const same = ({step, shown, ...x}) => JSON.stringify(x), over = old?.html && old.state === 'working' && p.state === 'ready';
  if (old && same(old) === same(p)) { old.step = p.step; return }
  /* A full poster or a new version waits until the reader asks for it (R-POST-8). A change from the chat shows at once. */
  if (over && p.html && p.html !== old.html) p.shown = old.shown || {html: old.html, made_at: old.made_at, quick: old.quick};
  else if (old?.shown && old.html === p.html) p.shown = old.shown;
  posters.set(key, p); if (item(key)) item(key).poster = !!p.html;
  if (over && document.querySelector('#story')?.dataset.of !== key) message(p.error || `The poster “${p.title}” is ready.`);
  tell(key, old, p);
}
/* Opening an item starts its quick poster (R-POST-7). Not for mail, which is private, and not for videos, of which only the description can be read. */
export const mayPoster = i => (store.kinds[i.kind] || store.kinds.article)?.poster;
export const autoPoster = on => { try { if (on === undefined) return localStorage.getItem('autoposter') !== 'off'; localStorage.setItem('autoposter', on ? 'on' : 'off'); changed() } catch { return true } };
/* What the page shows about the poster of an item: what is there, and what happens now (R-POST-10). The signs change in their place, the page is not drawn again. */
const signSeen = new Set();
export const onSign = f => signSeen.add(f);
let pageSoon = 0;
function newSign(key, s) {
  if (s) store.signs[key] = s; else delete store.signs[key];
  signSeen.forEach(f => f(key));
  if (store.posterPage && !pageSoon) pageSoon = setTimeout(() => { pageSoon = 0; loadPosters() }, 700);
}
export async function loadPosters() { try { store.posterPage = await call('GET', '/posters'); Object.assign(store.signs, store.posterPage.signs); changed() } catch { store.offline = true; changed() } }
export async function changePosters(x) { store.preference = await call('PATCH', '/preference', x); await loadPosters() }
export async function makePosters(which, full) { await call('POST', '/posters', {which, full}); setTimeout(loadPosters, 400) }
export async function stopPosters() { await call('POST', '/posters/stop', {}); message('Stopped. The one that is being made is finished.'); await loadPosters() }
export const heldBack = new Map();      // why the poster of an item did not start by itself
export async function posterAlone(i) {
  const p = posters.get(i.key); if (p?.state !== 'none' || p.unwanted || !autoPoster() || !mayPoster(i)) return;
  try { await call('POST', '/poster?key=' + encodeURIComponent(i.key), {alone: true}) } catch (e) { heldBack.set(i.key, e.message || ''); tell(i.key, p, p) }
  await loadPoster(i.key);
}
/* wish: what should be different from the poster that is there */
export async function makePoster(key, wish = '') { try { await call('POST', '/poster?key=' + encodeURIComponent(key), {wish}) } catch (e) { message(e.status ? e.message : 'The server does not answer.') } await loadPoster(key) }
export async function posterBack(key) { try { await call('POST', '/poster/back?key=' + encodeURIComponent(key), {}) } catch (e) { message(e.status ? e.message : 'The server does not answer.') } await loadPoster(key) }
export async function deletePoster(key) { try { await call('DELETE', '/poster?key=' + encodeURIComponent(key)) } catch { message('Not deleted: the server does not answer.') } await loadPoster(key) }

/* ---------- ideas ---------- */
export async function loadIdeas() { try { store.ideas = await call('GET', '/ideas'); changed() } catch { store.offline = true; changed() } }
export async function addIdea(i) { const r = await call('POST', '/ideas', i); await loadIdeas(); return r }
export async function changeIdea(id, i) { await call('PATCH', '/ideas/' + id, i); await loadIdeas() }
export async function deleteIdea(id) { await call('DELETE', '/ideas/' + id); await loadIdeas() }

/* ---------- interests ---------- */
store.redraw = () => changed();
export async function loadInterests() { try { [store.interests, store.preference] = await Promise.all([call('GET', '/interests'), call('GET', '/preference')]); changed() } catch { store.offline = true; changed() } }
export const previewWords = words => call('POST', '/interests/preview', {words});
export async function addInterest(i) { await call('POST', '/interests', i); await Promise.all([loadInterests(), load()]) }
export async function changeInterest(id, i) { await call('PATCH', '/interests/' + id, i); await Promise.all([loadInterests(), load()]) }
export async function deleteInterest(id) { await call('DELETE', '/interests/' + id); await Promise.all([loadInterests(), load()]) }
export async function changePreference(p) { store.preference = await call('PATCH', '/preference', p); await load() }
/* How many a day. The number on the page changes at once. */
export async function loadPreference() { try { store.preference = await call('GET', '/preference'); changed() } catch {} }
export async function setAmount(n) {
  const old = store.preference, had = store.today.length; store.preference = {...old, picks: n}; changed();
  try { await changePreference({picks: n}) } catch { store.preference = old; changed(); return message('Not saved: the server does not answer.') }
  const came = store.today.length - had;
  message(n < had ? `${n} a day from tomorrow. Today’s list stays as it is.` : came > 0 ? `${n} a day. ${came} more ${came > 1 ? 'stand' : 'stands'} at the end of the list.` : `${n} a day.` + (n > store.today.length ? ' Today there are no more good ones.' : ''));
}
export async function moreToday() {
  try { const {added} = await call('POST', '/today/more', {}); await load(); message(added ? `${added} more for today.` : 'There are no more good ones today. The rest is in Everything.') } catch { message('The server does not answer.') }
}
export async function rebuildToday() { await call('POST', '/today/rebuild', {}); await load() }

/* ---------- deep dive rooms ---------- */
export async function loadRooms() { try { store.rooms = await call('GET', '/rooms'); changed() } catch { store.offline = true; changed() } }
let wantedRoom = null;
export async function openRoom(id) {
  if (wantedRoom !== id) { store.room = null; store.roomItems = new Map() }
  wantedRoom = id;
  if (id === null) return;
  const before = changes;
  try {
    const r = await call('GET', '/rooms/' + id);
    if (wantedRoom !== id) return;
    store.room = r; store.roomItems = new Map(r.items.map(i => [i.key, i]));
    if (!waiting.size && !sending && before === changes) store.state = {...store.state, ...r.state_of};
  } catch (e) { if (e.status === 404) { wantedRoom = null; store.room = null; message('This room does not exist any more.') } else store.offline = true }
  changed();
}
export const newRoom = (name, goal) => call('POST', '/rooms', {name, goal});
export const exhibitHtml = async (room, id) => (await call('GET', `/rooms/${room}/exhibits/${id}`)).html;
export async function drawAgain(room, id, fault = '') { await call('POST', `/rooms/${room}/exhibits/${id}/again`, {fault}); await openRoom(room) }
export async function moreForRoom(id, text) { await call('POST', `/rooms/${id}/more`, {text}); await openRoom(id) }
export async function closeRoom(id) { await call('DELETE', '/rooms/' + id); wantedRoom = null; store.room = null; store.roomItems = new Map(); await loadRooms() }

/* ---------- hot topics ---------- */
export async function loadTopics() { try { store.hot = await call('GET', '/topics'); changed() } catch { store.offline = true; changed() } }

/* ---------- summaries and questions ---------- */
export const talks = new Map();
const talkListeners = new Set();
export const onTalk = f => talkListeners.add(f);
const talked = key => talkListeners.forEach(f => f(key));
export const byMark = m => [...store.roomItems.values()].find(i => i.mark?.startsWith(m)) || store.order.find(i => i.mark?.startsWith(m));
export async function loadTalk(key) {
  const now = talks.get(key);
  if (now?.live) return;
  try { talks.set(key, await call('GET', '/ask?key=' + encodeURIComponent(key))) } catch (e) { talks.set(key, {messages: [], read: [], error: 'The conversation could not be loaded.'}) }
  talked(key);
}
/* Sends a question, or asks for a summary when text is empty. The answer grows while it arrives. */
export async function askItem(key, text, shown = []) {
  const t = talks.get(key);
  if (!t || t.live) return;
  t.error = '';
  t.live = {shown, question: text || (shown.length ? 'Look at this.' : '') || (key.startsWith('news:') ? 'What should I read first today?' : key.startsWith('topics:') ? 'What is the general drift today?' : key.startsWith('room:') ? 'Give me an overview of this topic.' : 'Summarise this for me.'), state: 'Sending', parts: []};
  talked(key);
  let ok = false;
  try {
    const r = await fetch(API + '/ask?key=' + encodeURIComponent(key), {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text, selected: /^(news|room):/.test(key) ? store.selected || '' : '', shown: shown.map(x => ({label: x.label, text: x.text || '', picture: x.picture || ''}))})});
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || 'Error ' + r.status);
    const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let buf = '';;) {
      const {value, done} = await read.read();
      if (done) break;
      buf += value;
      const all = buf.split('\n\n'); buf = all.pop();
      for (const x of all) {
        const e = JSON.parse(x.slice(6)), p = t.live.parts;
        if (e.event === 'state') t.live.state = e.text;
        if (e.event === 'read') t.read = e.read;
        if (e.event === 'part') p.push({text: '', quotes: []});
        if (e.event === 'text') { t.live.state = ''; p.at(-1).text += e.text }
        if (e.event === 'quote') p.at(-1).quotes.push(e.quote);
        if (e.event === 'error') throw new Error(e.text);
        if (e.event === 'done') ok = true;
      }
      talked(key);
    }
    if (!ok) throw new Error('The connection was lost. The answer is still being written and appears here when it is ready.');
  } catch (e) { t.error = e instanceof TypeError ? 'The server does not answer.' : e.message; t.unsent = ok ? '' : text; t.unshown = ok ? [] : shown }
  const {error, unsent, unshown} = t;
  t.live = null;
  await loadTalk(key);
  Object.assign(talks.get(key), {error: error || talks.get(key).error, unsent, unshown});
  talked(key);
}
export async function forgetTalk(key) { await call('DELETE', '/ask?key=' + encodeURIComponent(key)); await loadTalk(key) }

/* ---------- remarks and sources ---------- */
export async function loadRemarks() { try { store.remarks = await call('GET', '/remarks'); changed() } catch {} }
export async function saveRemark(r, id) { const x = await call(id ? 'PATCH' : 'POST', '/remarks' + (id ? '/' + id : ''), r); await loadRemarks(); return x }
export async function deleteRemark(id) { await call('DELETE', '/remarks/' + id); await loadRemarks() }
export const remarksText = async () => (await fetch(API + '/remarks/open.md')).text();
export async function loadSources() { try { store.sources = await call('GET', '/sources'); changed() } catch { store.offline = true; changed() } }
export async function addSource(s) { const r = await call('POST', '/sources', s); await Promise.all([loadSources(), load()]); return r }
export async function changeSource(id, s) { await call('PATCH', '/sources/' + encodeURIComponent(id), s); await Promise.all([loadSources(), load()]) }
export async function chooseSender(address, decision) { await call('PUT', '/inbox/' + encodeURIComponent(address), {decision}); await loadSources(); setTimeout(() => { load(); loadSources() }, 4000) }

/* ---------- other devices ---------- */
export function live() {
  const e = new EventSource(API + '/events');
  let lost = false;
  e.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.client === client) return;
    if (d.table === 'item_state' && !waiting.has(d.key)) { store.state[d.key] = d.state; changed() }
    if (d.table === 'room') { if (store.rooms) loadRooms(); if (wantedRoom === d.id) openRoom(d.id) }
    if (d.table === 'items') { load(); if (store.interests) loadInterests() }
    if (d.table === 'topics' && store.hot) loadTopics();
    if (d.table === 'remark') loadRemarks();
    if (d.table === 'idea' && store.ideas) loadIdeas();
    if (d.table === 'poster') { if (item(d.key)) item(d.key).poster = !!d.sign?.have; newSign(d.key, d.sign); if (posters.has(d.key)) loadPoster(d.key) }
    if (d.table === 'message' && talks.has(d.key)) loadTalk(d.key);
  };
  e.onerror = () => { lost = true };
  e.onopen = () => { if (lost || store.offline) { lost = false; load(); if (wantedRoom !== null) openRoom(wantedRoom); for (const [k, p] of posters) if (p.state === 'working') loadPoster(k); flush() } };
  addEventListener('focus', () => { if (Date.now() - (store.at || 0) > 3e5) load() });
}
