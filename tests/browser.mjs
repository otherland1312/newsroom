/* The same test for every view, in a real browser. node tests/browser.mjs <page address> <debug address> <picture folder> [view ...]
   The page must run on a test database: this test changes data. */
import {opener} from './tab.mjs';
const [U, B, OUT, ...only] = process.argv.slice(2), API = U + '/api/v1', sl = ms => new Promise(r => setTimeout(r, ms));
const api = async (p, o) => (await fetch(API + p, o)).json(), J = {'Content-Type': 'application/json'};
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'pass' : 'FAIL', n, v ? '' : JSON.stringify(x)) };

const tab = opener(U, B, OUT);
const a = await tab(), other = await tab();
const data = await api('/newsroom'), views = JSON.parse(await a.ev("JSON.stringify([...document.querySelectorAll('#view option')].map(o=>o.value))"));
for (const t of [a, other]) await t.ev("localStorage.setItem('autoposter','off')");      // the walk opens many items. The start by itself has its own check in page.mjs
ok('views found by themselves', views.length >= 3, views);
const reset = async () => { const s = (await api('/newsroom')).state; await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: Object.fromEntries(Object.keys(s).map(k => [k, {star: false, done: false, hidden: false, more: false, queued: false, sent: false}]))})}); for (const r of await api('/remarks')) await fetch(API + '/remarks/' + r.id, {method: 'DELETE'}) };
const st = async k => (await api('/newsroom')).state[k] || {};
const pick = v => a.ev(`(()=>{const s=document.querySelector('#view');s.value='${v}';s.dispatchEvent(new Event('change'))})()`);
let sameToday;
for (const v of only.length ? only : views) {
  const T = n => v + ': ' + n;
  await reset(); await sl(200); await a.key('1'); await pick(v); ok(T('shown'), await a.until(`document.body.classList.contains('view-${v}')`)); await sl(500);
  const cur = () => a.ev("(document.querySelector('#page .cur,#page aside .det,#page .single .det')||document.querySelector('#page [data-id]')).dataset.id");
  const goTo = async key => { const l = data.today.length; for (let n = 0; n < l; n++) await a.key('k'); for (let n = 0; n < l && await cur() !== key; n++) await a.key('j') };
  const seen = []; for (let n = 0; n < data.today.length; n++) { seen.push(await cur()); if (n < data.today.length - 1) await a.key('j') }
  /* @relation(R-ARC-4, scope=line) */
  ok(T('same items for the day, same order'), JSON.stringify(seen) === JSON.stringify(data.today), seen);
  for (let n = 0; n < data.today.length; n++) await a.key('k');
  const k = await cur();
  await a.key('s'); await sl(150);
  /* @relation(R-CORE-6, R-ARC-5, scope=line) */
  ok(T('save, and the page says where it is'), (await st(k)).star && /find it at the top under Saved/.test(await a.ev("document.querySelector('#toast').innerText")) && await a.ev("document.querySelector('#nav-star .number')?.textContent==='1'"));
  /* @relation(R-HOST-10, scope=line) */
  ok(T('other device sees it'), await other.until("document.querySelector('#page .starred')"));
  { const x = data.items.find(i => data.today.includes(i.key) && i.like.length && i.key !== k); await goTo(x.key); await a.key('l'); await sl(150);
  /* @relation(R-INT-7, scope=line) */
  ok(T('more like this, and the page says what it learns'), (await st(x.key)).more && (await a.ev("document.querySelector('#toast').innerText")).includes('you see more about: ' + x.like.join(', ')), await a.ev("document.querySelector('#toast').innerText")); await a.key('u'); await sl(150); ok(T('undo'), !(await st(x.key)).more && (await st(k)).star); await goTo(k);
    if (['list', 'single'].includes(v)) ok(T('an open item: few buttons, the rest behind More'), await a.ev("(()=>{const d=document.querySelector('.det .rest'),n=[...d.querySelectorAll('.btns>*')].map(b=>b.textContent).join();return !d.open&&/^Deep dive,More like this,Not for me/.test(n)&&!!document.querySelector('.det .btns>[data-f=a-star]')})()")) }
  await a.key('e'); await sl(150); ok(T('done'), (await st(k)).done);
  await a.key('x'); await sl(150); ok(T('hide'), Object.values((await api('/newsroom')).state).some(s => s.hidden)); await a.key('u');
  const i = data.items.find(i => i.discussion && data.today.includes(i.key));
  if (i) { await a.ev('__o.length=0'); await goTo(i.key); await a.key('h');
  /* @relation(R-CORE-8, scope=line) */
  ok(T('discussion'), (await a.ev('__o[0]')) === i.discussion.url, await a.ev('__o')) }
  /* a slow answer from before a change does not undo the change on the page */
  await goTo(data.today[1]); await a.ev("window.__f=window.fetch;window.fetch=async(u,o)=>{const r=await window.__f(u,o);if(/newsroom$/.test(String(u)))await new Promise(x=>setTimeout(x,700));return r}");
  await fetch(API + '/preference', {method: 'PATCH', headers: J, body: JSON.stringify({avoid: (await api('/preference')).avoid})}); await sl(300); await a.key('s'); await sl(700);
  ok(T('a slow answer does not undo a star'), await a.ev(`[...document.querySelectorAll('#page [data-id]')].some(e=>e.dataset.id===${JSON.stringify(data.today[1])}&&(e.classList.contains('starred')||[...e.querySelectorAll('[aria-pressed=true]')].some(b=>/Saved/.test(b.textContent))))`)); await a.ev('window.fetch=window.__f'); await a.key('u'); await sl(150);
  await goTo(data.today[1]); if (!(await st(data.today[1])).star) await a.key('s'); await a.key('5'); await sl(150); ok(T('Saved explains itself and has its parts'), await a.ev("/until you remove it/.test(document.querySelector('.intro').innerText)") && (v === 'single' || /Not read yet \(\d+\)/.test(await a.ev("document.querySelector('#page').innerText"))), await a.ev("document.querySelector('#page').innerText.slice(0,300)")); await a.key('1'); await a.key('n'); await sl(100); ok(T('the key n opens the list for NotebookLM under Saved'), await a.ev("!!document.querySelector('#send')&&document.title.startsWith('Saved')")); await a.shot(v + '-saved');
  await a.ev("document.querySelector('#send-now').click()"); await sl(150);
  /* @relation(R-CORE-9, scope=line) */
  ok(T('copy for NotebookLM'), /^https:/.test(await a.ev('window.__c')) && (await a.ev('__o.at(-1)')).includes('notebooklm'));
  await a.key('1'); await sl(150);
  /* a remark: click a title, nothing opens, the place is saved */
  await a.ev('scrollTo(0,0)'); await a.ev('__o.length=0'); const before = JSON.stringify((await api('/newsroom')).state);
  await a.key('r');
  /* @relation(R-REM-1, scope=line) */
  ok(T('note for a remark leaves the menu free'), await a.ev("document.querySelector('#hint').getBoundingClientRect().top>document.querySelector('#head').getBoundingClientRect().bottom&&document.elementFromPoint(200,20).closest('#head')!==null"));
  if (v === views[0]) await a.shot('remark-note');
  await a.ev("document.querySelector('#hint button').click()"); ok(T('remark can be cancelled'), await a.ev("!document.querySelector('#hint')&&!document.querySelector('#remark-form')"));
  await a.key('r'); const p = JSON.parse(await a.ev("(()=>{const e=document.querySelector('#page [data-id] .t,#page .det h2'),b=e.getBoundingClientRect();return JSON.stringify({x:b.left+b.width/4,y:b.top+b.height/2,t:e.innerText,k:e.closest('[data-id]').dataset.id})})()"));
  await a.click(p.x, p.y);
  /* @relation(R-REM-1, R-REM-3, scope=line) */
  ok(T('remark form opens, item stays closed'), await a.ev("!!document.querySelector('#remark-form')&&!document.querySelector('#story')&&!__o.length"));
  await a.c('Input.insertText', {text: 'too big'}); await a.shot(v + '-remark'); await a.ev("[...document.querySelectorAll('#remark-form button')].find(b=>b.textContent==='Save').click()"); await sl(300);
  const [r] = await api('/remarks');
  /* @relation(R-REM-2, scope=line) */
  ok(T('remark has its place'), r && r.text === 'too big' && r.item_key === p.k && r.place.view === v && r.place.page === 'today' && r.place.text === p.t.trim().slice(0, 160) && r.place.width === 1440 && Math.abs(r.place.x - 25) <= 1, r);
  /* @relation(R-REM-3, scope=line) */
  ok(T('remark changed no item'), JSON.stringify((await api('/newsroom')).state) === before);
  await a.key('m'); await sl(100); const pin = JSON.parse(await a.ev("(()=>{const b=document.querySelector('.pin')?.getBoundingClientRect();return JSON.stringify(b?{x:b.left+b.width/2,y:b.top+b.height/2}:null)})()"));
  /* @relation(R-REM-6, scope=line) */
  ok(T('mark is at the clicked place'), pin && Math.abs(pin.x - p.x) < 12 && Math.abs(pin.y - p.y) < 12, {pin, p}); await a.key('m');
  /* figures */
  const g = data.items.find(i => data.today.includes(i.key) && i.figures.length > 1);
  if (g) { await a.ev('scrollTo(0,0)'); await goTo(g.key); if (v !== 'single') await a.key('d');
    /* @relation(R-FIG-3, scope=line) */
    ok(T('opened item shows all figures'), await a.until(`[...document.querySelectorAll('.det')].some(d=>d.dataset.id===${JSON.stringify(g.key)}&&d.querySelectorAll('.figs figure').length===${g.figures.length})`)); await sl(500); await a.shot(v + '-figures');
    await a.ev("document.querySelector('.det .figs button').click()"); ok(T('figure opens in full size'), await a.until("document.querySelector('#zoom img')?.naturalWidth>300")); await a.key('Escape'); await a.ev("document.querySelector('#zoom')?.close();document.querySelector('#story')?.close()"); await sl(100) }
  if (v === 'forms') { await a.ev("document.querySelectorAll('.f-toc button')[3].click()"); await sl(100); ok(T('contents line selects the item'), await cur() === data.today[3] || await cur() === await a.ev("document.activeElement.closest('[data-id]')?.dataset.id"), await cur()) }
  /* hot topics */
  await a.key('2');
  /* @relation(R-TOP-1, scope=line) */
  ok(T('hot topics show stories'), await a.until("document.querySelectorAll('.hot-group').length===3&&document.querySelectorAll('.hot-story').length>=5", 6000), await a.ev("document.querySelector('#page').innerText.slice(0,300)"));
  await a.ev("document.querySelector('.hot-t').focus();document.querySelector('.hot-t').click()"); ok(T('story opens its headlines'), await a.ev("document.querySelectorAll('.hot-heads a[href^=http]').length>=3&&document.activeElement.classList.contains('hot-t')"));
  ok(T('hot topics fit the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.shot(v + '-hot'); await a.ev("document.querySelector('.hot-trends').scrollIntoView()"); await a.shot(v + '-hot2');
  await fetch(API + '/ask?key=topics:' + data.day, {method: 'DELETE'}); await a.ev("[...document.querySelectorAll('.ask button')].find(b=>b.textContent==='Write an overview')?.click()");
  /* @relation(R-TOP-4, scope=line) */
  ok(T('overview arrives'), await a.until("document.querySelector('.question')?.innerText==='What is the general drift today?'&&/Cost/.test(document.querySelector('.talk').innerText)", 8000), await a.ev("document.querySelector('.ask')?.innerText")); await a.key('1'); await sl(100);
  /* interests */
  await a.key('7'); ok(T('interests are listed'), await a.until("document.querySelectorAll('.interest').length>=7&&/3D worlds/.test([...document.querySelectorAll('.interest input')].map(x=>x.value).join())", 5000));
  await a.ev("document.querySelector('#int-0-n').focus()"); await a.c('Input.insertText', {text: 'Test voxel ' + v}); await a.ev("document.querySelector('#int-0-w').focus()"); await a.c('Input.insertText', {text: 'voxel, zzzz*'});
  ok(T('preview shows what words find'), await a.until("/Would match \\d+ title/.test(document.querySelector('.interest.fresh .hits').innerText)", 4000), await a.ev("document.querySelector('.interest.fresh').innerText")); await a.shot(v + '-interests');
  await a.ev("document.querySelector('.interest.fresh .b.main').click()");
  /* @relation(R-INT-1, scope=line) */
  ok(T('interest is added'), await a.until(`[...document.querySelectorAll('.interest:not(.fresh) input')].some(x=>x.value==='Test voxel ${v}')&&document.querySelector('#int-0-n').value===''`, 5000));
  { const l = await (await fetch(API + '/interests')).json(), t = l.find(x => x.name === 'Test voxel ' + v); await a.ev(`document.querySelector('#int-${t.id}-w').value='voxel';document.querySelector('#int-${t.id}-w').dispatchEvent(new Event('input'))`); await a.ev(`document.querySelector('#int-${t.id}-w').closest('.interest').querySelector('.b.main').click()`); await sl(400);
    ok(T('interest is changed'), (await (await fetch(API + '/interests')).json()).find(x => x.id === t.id)?.words.join() === 'voxel'); await fetch(API + '/interests/' + t.id, {method: 'DELETE'}); }
  await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100); await a.ev("document.querySelector('#more-picks').click()"); await a.until("/20 a day/.test(document.querySelector('.amount').innerText)&&!document.querySelector('#toast').hidden", 3000); await sl(300);
  /* @relation(R-INT-5, scope=line) */
  ok(T('the number a day is set above the list'), (await api('/preference')).picks === 20 && (await api('/newsroom')).today.slice(0, data.today.length).join() === data.today.join());
  { const n = (await api('/newsroom')).today.length; await a.ev("document.querySelector('#fewer').click()"); ok(T('fewer: from tomorrow, and the page says so'), await a.until("/15 a day from tomorrow/.test(document.querySelector('#toast').innerText)", 3000) && (await api('/newsroom')).today.length === n); await sl(200);
    await a.ev("document.querySelector('#five-more').click()"); ok(T('five more today'), await a.until("/more for today|no more good ones/.test(document.querySelector('#toast').innerText)", 3000) && (await api('/preference')).picks === 15); await sl(200); await a.key('7'); await a.until("document.querySelector('#avoid')", 3000) }
  { const old = (await api('/preference')).avoid; await a.ev("(()=>{const t=document.querySelector('#avoid');t.value='terrain, rivers';t.dispatchEvent(new Event('input'));document.querySelector('.avoid:not(.taught) .b.main').click()})()");
    /* @relation(R-INT-6, scope=line) */
    ok(T('left out items are shown'), await a.until("/left out now/.test(document.querySelector('.avoid:not(.taught) summary')?.innerText)&&/Rivers that carve/.test(document.querySelector('.avoid:not(.taught)').textContent)", 3000), await a.ev("document.querySelector('.avoid:not(.taught)').innerText")); await a.ev("document.querySelector('.avoid:not(.taught) details').open=true;document.querySelector('.avoid:not(.taught)').scrollIntoView()"); await a.shot(v + '-leave-out');
    await fetch(API + '/preference', {method: 'PATCH', headers: J, body: JSON.stringify({avoid: old})}) }
  ok(T('interests fit the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100);
  /* deep dive */
  await a.key('4'); ok(T('rooms are listed'), await a.until("/Agents that work/.test(document.querySelector('.rooms')?.innerText)&&!document.querySelector('#room-name')")); await a.ev("document.querySelector('#new-room').click()"); ok(T('the form for a new one opens'), await a.ev("document.activeElement.id==='room-name'"));
  await a.ev("document.querySelector('.room-card .t').click()");
  /* @relation(R-ROOM-1, scope=line) */
  ok(T('room shows its parts'), await a.until(v === 'single' ? "document.querySelector('.room-toc li')&&document.querySelector('#page .det')" : "document.querySelectorAll('.room-part').length===4&&document.querySelectorAll('.room-part [data-id]').length>=9"), await a.ev("document.querySelector('#page').innerText.slice(0,400)"));
  await sl(500); await a.shot(v + '-room'); {
  /* @relation(R-ROOM-9, scope=line) */
  const xf = "document.querySelector('.exhibit-in iframe')"; ok(T('an exhibit is drawn in the room, as high as it needs'), await a.until(`${xf}&&${xf}.offsetHeight>150&&${xf}.offsetHeight<500&&${xf}.offsetHeight!==320`, 4000), await a.ev(`${xf}?.offsetHeight`)); /* the page is drawn again before the frame has started */ await a.ev(`(async()=>{const u=performance.getEntriesByType('resource').map(r=>r.name).find(n=>/\\/stage\\.js/.test(n)),m=await import(u),box=()=>{const d=document.createElement('div');d.append(m.exhibit('early@1','Early',{load:async()=>'<p style="height:200px;margin:0">x</p>',fault(){},ask(){}}));document.body.append(d);return d},one=box();m.fillExhibits(one,[]);const two=box();m.fillExhibits(two,[one]);one.remove();two.id='early'})()`); ok(T('an exhibit is drawn also when the page changes while its frame starts'), await a.until("(x=>x>150&&x<300)(document.querySelector('#early iframe')?.offsetHeight)", 4000), await a.ev("document.querySelector('#early iframe')?.offsetHeight")); await a.ev("document.querySelector('#early').remove()"); await a.ev(`window.__x=${xf}`); await a.key('j'); await sl(150); ok(T('a list in a text of the room is a list'), await a.ev("document.querySelectorAll('.room-text li').length===2&&document.querySelectorAll('.room-text p').length===2")); ok(T('it goes on running when the page is drawn again'), await a.ev(`window.__x===${xf}&&document.querySelectorAll('.exhibit-in iframe').length===1&&!document.querySelector('.exhibit [role=alert]:not([hidden])')`)); await a.key('k'); await sl(100); await a.shot(v + '-exhibit') } ok(T('room fits the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth"));
  /* @relation(R-ROOM-3, scope=line) */
  ok(T('reason of the room is shown'), await a.ev("/It explains the idea/.test(document.querySelector('#page').innerText)"));
  { const room = (await api('/rooms/' + (await api('/rooms'))[0].id)), n = room.parts.flatMap(p => p.items), k1 = await cur(); ok(T('first source is selected'), k1 === n[0], [k1, n[0]]);
    await a.key('j'); ok(T('keys go through the room'), await cur() === n[1]); await a.key('s'); await sl(200);
    /* @relation(R-ROOM-5, scope=line) */
    ok(T('star in a room'), (await api('/newsroom')).state[n[1]]?.star); await a.key('u'); await sl(150);
    await fetch(API + '/ask?key=' + room.key, {method: 'DELETE'}); await a.ev("[...document.querySelectorAll('.room-top .idea')][0].click()");
    /* @relation(R-ROOM-7, scope=line) */
    ok(T('question starts the chat about the room'), await a.until("/^Room: Agents/.test(document.querySelector('#chat .chat-tabs .on')?.innerText)&&/check the work/.test(document.querySelector('.chat-box .question')?.innerText)&&/Cost/.test(document.querySelector('.chat-box .talk').innerText)", 8000), await a.ev("document.querySelector('.chat-box').innerText.slice(0,400)")); await a.shot(v + '-room-chat');
    await a.key('Escape'); await a.ev("document.querySelector('.room-more').scrollIntoView()"); await a.ev("document.querySelector('#room-more').focus()"); await a.c('Input.insertText', {text: 'cost'}); await a.key('Enter');
    /* @relation(R-ROOM-6, scope=line) */
    ok(T('failed search keeps the room'), await a.until("/The last search did not work/.test(document.querySelector('.notice')?.innerText||'')&&!!document.querySelector('.room-toc li')", 15000), await a.ev("document.querySelector('#page').innerText.slice(0,300)"));
    if (v === views[0]) { await a.size(390, 844); await sl(300); await a.ev('scrollTo(0,0)'); await a.shot(v + '-room-phone'); await a.size(1440, 1000); await sl(200) }
    await a.ev("document.activeElement.blur();document.querySelector('.room-head .link').click()"); ok(T('back to all rooms'), await a.until("!!document.querySelector('.rooms')")); await a.key('1'); await sl(100); }
  /* ideas */
  { const key = 'news:' + data.day, ideas = () => api('/ideas'), press = t => a.ev(`[...document.querySelectorAll('.idea-card button')].find(b=>!b.hidden&&b.textContent==='${t}').click()`), field = (sel, val, ev = 'input') => a.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(val)};e.dispatchEvent(new Event('${ev}'))})()`);
    await fetch(API + '/ask?key=' + key, {method: 'DELETE'}); for (const i of await ideas()) await fetch(API + '/ideas/' + i.id, {method: 'DELETE'});
    await a.key('t'); await a.until("[...document.querySelectorAll('.chat-box .ideas button')].length>0"); await a.ev("document.querySelector('.chat-box textarea').focus()"); await a.c('Input.insertText', {text: 'make an idea'}); await a.key('Enter');
    /* @relation(R-IDEA-1, scope=line) */
    ok(T('idea comes as a card, nothing is saved yet'), await a.until("document.querySelector('.chat-box .idea-in b')?.textContent==='A checker for handovers'&&/Save this idea/.test(document.querySelector('.chat-box .idea-in').textContent)", 8000) && !(await ideas()).length, await a.ev("document.querySelector('.chat-box .talk').innerText")); await a.shot(v + '-idea-card');
    ok(T('text around the card stays'), await a.ev("/A card\\./.test(document.querySelector('.chat-box .answer').textContent)&&/Save it if/.test(document.querySelector('.chat-box .answer').textContent)&&!/<.?idea/.test(document.querySelector('.chat-box .answer').textContent)"));
    ok(T('button to make an idea'), await a.until("[...document.querySelectorAll('.chat-box .ideas button')].some(b=>b.textContent==='Make this an idea')", 5000));
    await a.ev("document.querySelector('.chat-box .idea-in .b').click()"); await sl(300); const [i] = await ideas(); ok(T('idea is saved as a draft'), i?.state === 'draft' && i.body.startsWith('## Idea') && i.from_key === key, i);
    await a.ev("document.querySelector('.chat-box .idea-in .b').click()"); ok(T('idea opens on its page'), await a.until("document.querySelector('.idea-card[open] textarea')?.value.includes('Ten of them')", 3000)); if (await a.ev("document.querySelector('.chat-box').hidden===false")) await a.key('Escape');
    await press('Approve'); await sl(200);
    /* @relation(R-IDEA-2, scope=line) */
    ok(T('no approval without a destination'), (await ideas())[0].state === 'draft'); await field('.idea-card select', 'new', 'change'); await field('.idea-card>input', 'Handover checker'); await a.shot(v + '-ideas');
    await fetch(API + '/ideas/' + i.id, {method: 'PATCH', headers: J, body: JSON.stringify({note: 'from outside'})}); await sl(300); ok(T('typing is kept when the idea changes elsewhere'), await a.ev("document.querySelector('.idea-card>input').value==='Handover checker'"));
    await press('Approve'); await sl(300); const [n] = await ideas();
    /* @relation(R-IDEA-2, scope=line) */
    ok(T('idea is approved with the changes'), n.state === 'approved' && n.goes_to === 'new' && n.title === 'Handover checker', n);
    for (const wd of [1100, 900, 390, 320]) { await a.size(wd, 900); await sl(80); ok(T('ideas fit ' + wd), await a.ev("document.documentElement.scrollWidth<=innerWidth"), await a.ev("document.documentElement.scrollWidth")) } await a.shot(v + '-ideas-phone'); await a.size(1440, 1000);
    await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100); }
  /* chat window */
  { const key = 'news:' + data.day, open_ = "document.querySelector('.chat-box').hidden===false"; await fetch(API + '/ask?key=' + key, {method: 'DELETE'});
    ok(T('chat bubble is there'), await a.ev("(()=>{const b=document.querySelector('#chat-bubble').getBoundingClientRect();return b.right<=innerWidth&&b.bottom<=innerHeight&&b.width>=44})()"));
    const at = async sel => { const r = JSON.parse(await a.ev(`JSON.stringify((()=>{const b=${sel}.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})())`)); for (const type of ['mousePressed', 'mouseReleased']) await a.c('Input.dispatchMouseEvent', {type, ...r, button: 'left', clickCount: 1}); await sl(120) };
    const spot = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await a.c('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); await sl(120) };
    await at("document.querySelector('#chat-bubble')");
    /* @relation(R-ASK-8, scope=line) */
    ok(T('bubble opens the chat'), await a.ev(open_ + "&&document.activeElement.tagName==='TEXTAREA'"));
    await a.until("[...document.querySelectorAll('.chat-box .ideas button')].length>1"); await a.c('Input.insertText', {text: 'marks please'}); await a.key('Enter');
    ok(T('chat answers with links to items'), await a.until("document.querySelectorAll('.chat-box .ref').length===2&&!document.querySelector('.chat-box .working')", 8000), await a.ev("document.querySelector('.chat-box').innerText.slice(0,400)")); await a.shot(v + '-chat');
    await at("document.querySelector('.chat-box header .icon')"); ok(T('chat can be made larger'), await a.ev("document.querySelector('.chat-box').offsetWidth>700&&document.querySelector('.chat-box').getBoundingClientRect().top>=0")); await a.shot(v + '-chat-large'); await at("document.querySelector('.chat-box header .icon')");
    await a.c('Input.insertText', {text: ''}); await a.ev("document.querySelector('.chat-box textarea').focus()"); await a.c('Input.insertText', {text: 'half a thou'}); await spot(8, 400); ok(T('click on the background closes the chat'), !await a.ev(open_));
    await a.ev('document.activeElement.blur()'); await a.key('t'); ok(T('chat keeps the typed text'), await a.ev(open_ + "&&document.querySelector('.chat-box textarea').value==='half a thou'"));
    const k0 = await cur(); await a.ev("document.querySelector('.chat-box textarea').value='';document.querySelector('.chat-box .ref').click()"); await sl(250); ok(T('link opens the item'), await a.ev(`[...document.querySelectorAll('.det')].some(d=>d.dataset.id===${JSON.stringify(data.today[0])})`), k0);
    if (await a.ev("!!document.querySelector('#story')")) { await spot(6, 500); ok(T('click on the background closes the item'), await a.until("!document.querySelector('#story')")) }
    await a.ev("document.activeElement.blur()"); if (await a.ev(open_)) await a.ev("document.querySelector('.chat-box header .icon:last-child').click()"); await sl(80); await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100) }
  /* summary and questions */
  const q = data.items.find(i => data.today.includes(i.key) && i.kind === 'article');
  if (q) { await fetch(API + '/ask?key=' + encodeURIComponent(q.key), {method: 'DELETE'}); await a.ev('scrollTo(0,0)'); await goTo(q.key);
    /* investigate */
    const title = "document.querySelector('#story .story-main h2')?.innerText", sides = "(()=>{const m=document.querySelector('#story .story-main')?.getBoundingClientRect(),c=document.querySelector('#story #chat.docked .chat-box')?.getBoundingClientRect(),d=document.querySelector('#story')?.getBoundingClientRect();return !!c&&c.left>=m.right-2&&m.width>700&&c.width>=369&&c.right<=innerWidth&&d.height>innerHeight*.85&&c.height>d.height*.95})()";
    await a.ev(`(()=>{const e=document.querySelector('[data-id="'+CSS.escape(${JSON.stringify(q.key)})+'"]');(${v === 'list' || v === 'single'} ? [...document.querySelectorAll('aside .btns button,#page .det .btns button')].find(b=>/^Talk with/.test(b.innerText)) : e.querySelector('button.t,.t button')||e.querySelector('.t')).click()})()`); await sl(300);
    /* @relation(R-ASK-9, scope=line) */
    ok(T('an item opens large, with Claude at the side'), await a.ev(sides), await a.ev("document.querySelector('#story')?.outerHTML.slice(0,300)")); ok(T('Claude talks about this item'), await a.ev(`document.querySelector('#chat .chat-tabs .on').innerText===${JSON.stringify(q.title)}&&${title}===${JSON.stringify(q.title)}`), await a.ev("document.querySelector('#chat .chat-tabs').innerText")); await a.shot(v + '-investigate');
    await a.ev('document.activeElement.blur()'); const t0 = await a.ev(title); await a.key(q.key === data.today.at(-1) ? 'k' : 'j'); await sl(120); ok(T('next item: Claude goes along'), await a.ev(`${title}!==${JSON.stringify(t0)}&&document.querySelector('#chat .chat-tabs .on').innerText===${title}`));
    await a.ev("document.querySelector('#chat.docked header .icon:last-child').click()"); await sl(60); ok(T('item stays when Claude is closed'), await a.ev("!!document.querySelector('#story:not(.with-chat)')&&!document.querySelector('#story #chat')&&document.querySelector('.chat-box').hidden"));
    await a.ev("document.querySelector('#story').close()"); await sl(80);
    if (v !== 'list' && v !== 'single') { await a.key('t'); await sl(60); const at = JSON.parse(await a.ev("(()=>{const e=document.querySelector('#page [data-id] .t');e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return JSON.stringify({x:b.left+8,y:b.top+8})})()")); await a.click(at.x, at.y); await sl(300);
      ok(T('an open chat moves to the side of an opened item'), await a.ev(sides + `&&document.querySelector('#chat .chat-tabs .on').innerText===${title}`)); await a.ev("document.querySelector('#story').close()"); await sl(80); ok(T('and goes back'), await a.ev("!document.querySelector('#story')&&document.querySelector('body>#chat.open:not(.docked)')!==null&&document.querySelector('#chat .chat-tabs .on').innerText==='Newsroom'"));
      const again = await a.ev("(()=>{const e=document.querySelector('[data-id] .t,[data-id].t');e.closest('[data-id]').click();return !!document.querySelector('#chat.open')})()"); ok(T('a click on an item keeps the chat'), again); if (await a.ev("!!document.querySelector('#story')")) { await a.ev("document.querySelector('#story').close()"); await sl(80) }
      await a.key('a'); await sl(120); ok(T('beside an item there is only the talk about it'), await a.ev("document.querySelector('#chat.docked .chat-tabs').children.length===1&&!/Newsroom/.test(document.querySelector('#chat.docked .chat-tabs').innerText)")); await a.ev("document.querySelector('#chat.docked header .icon:last-child').click()"); await sl(60); await a.ev("document.querySelector('#story').close()"); await sl(80);
      ok(T('the talk about the newsroom is there again, also when the one about the item was closed'), await a.ev("document.querySelector('body>#chat.open:not(.docked)')!==null&&document.querySelector('#chat .chat-tabs .on').innerText==='Newsroom'")); await a.ev("document.activeElement.blur()"); await a.key('t'); await sl(60) }
    if (v === views[0]) { await a.size(390, 844); await a.ev("document.activeElement.blur()"); await a.key('a'); await sl(300); ok(T('phone: Claude is below the item'), await a.ev("(()=>{const m=document.querySelector('#story .story-main').getBoundingClientRect(),c=document.querySelector('.chat-box').getBoundingClientRect();return c.top>=m.bottom-2&&m.height>250&&c.bottom<=innerHeight+1&&c.width<=innerWidth})()")); await a.shot(v + '-investigate-phone'); await a.ev("document.querySelector('#story').close()"); await a.size(1440, 1000); await sl(150) }
    await a.ev('document.activeElement.blur();scrollTo(0,0)'); await goTo(q.key);
    await a.key('a'); ok(T('question field is ready'), await a.until("document.activeElement?.tagName==='TEXTAREA'"));
    await a.ev("[...document.querySelectorAll('.ask button')].find(b=>b.textContent==='Summarise')?.click()");
    /* @relation(R-ASK-1, scope=line) */
    ok(T('summary arrives'), await a.until("/In one sentence/.test(document.querySelector('.answer')?.innerText)&&/Cost/.test(document.querySelector('.talk').innerText)", 8000), await a.ev("document.querySelector('.ask')?.innerText"));
    /* @relation(R-QUA-3, scope=line) */
    ok(T('answer is text, not HTML'), await a.ev("document.querySelector('.answer').innerText.includes('<b>safely</b>')&&!document.querySelector('.answer b')"));
    await a.ev("document.querySelector('.cite').click()");
    /* @relation(R-ASK-4, scope=line) */
    ok(T('quote opens'), await a.ev("document.querySelector('.proof')?.innerText.length>20"));
    await a.ev("document.querySelector('.ask textarea').focus()"); await a.c('Input.insertText', {text: 'Is it tr'}); await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: {[q.key]: {star: true}}})}); await sl(300);
    await a.c('Input.insertText', {text: 'ue?'}); ok(T('typing survives a change from another device'), await a.ev("document.activeElement.value==='Is it true?'&&!!document.querySelector('.proof')"), await a.ev("document.activeElement.value"));
    await a.shot(v + '-ask'); await a.key('Enter');
    /* @relation(R-ASK-2, scope=line) */
    ok(T('follow-up question'), await a.until("document.querySelectorAll('.answer').length===2&&document.querySelectorAll('.question')[1].innerText==='Is it true?'&&!document.querySelector('.working')", 8000));
    /* the stage */
    const idle = () => a.until("/Delete this conversation/.test(document.querySelector('.chat-box .ask-foot')?.innerText)", 8000), say = async t => { await idle(); await a.ev("(()=>{const e=document.querySelector('.chat-box textarea');e.value='';e.focus()})()"); await a.c('Input.insertText', {text: t}); await a.key('Enter') }, field = "document.querySelector('.chat-box textarea').value", tab = "document.querySelector('.top .chat-tabs .on')?.innerText";
    await say('Please show me');
    /* @relation(R-ASK-10, scope=line) */
    ok(T('Claude puts something on the stage by itself'), await a.until("!!document.querySelector('.stage')&&document.querySelector('.story-main').hidden", 8000), [a.errs, await a.ev("document.querySelector('.chat-box')?.innerText.slice(-700)")]); await idle();
    ok(T('two things are on the stage'), await a.until("document.querySelectorAll('.stage .top .chat-tabs button').length===4&&document.querySelectorAll('.answer .shown').length===2"), await a.ev("document.querySelector('.stage .top')?.innerText")); ok(T('no code in the answer'), await a.ev("!/<|script/.test([...document.querySelectorAll('.answer')].at(-1).innerText)"));
    await a.ev("[...document.querySelectorAll('.answer .shown')][0].click()"); await a.until('/closed|OPEN/.test(' + field + ')', 8000); const got = await a.ev(field);
    /* @relation(R-ASK-11, scope=line) */
    ok(T('the frame is closed: no newsroom, no internet, no page'), ['api closed', 'web closed', 'page closed', 'store closed', 'three OPEN'].every(x => got.includes(x)), got); await sl(300); await a.shot(v + '-stage');
    await a.ev("(()=>{const e=document.querySelector('.chat-box textarea');e.value=''})()"); await a.ev("[...document.querySelectorAll('.stage-foot button')].find(b=>/what I see/.test(b.innerText)).click()"); ok(T('reader shows the drawing to Claude'), await a.until("document.querySelectorAll('.things li').length===1&&document.querySelector('.things img')?.naturalWidth>100", 5000), await a.ev("document.querySelector('.things')?.outerHTML.slice(0,200)"));
    await a.ev("[...document.querySelectorAll('.top .chat-tabs button')].find(b=>b.innerText==='From the source').click()"); await sl(300);
    if (await a.until("document.querySelector('.stage-pic img')?.naturalWidth>50", 3000)) { const r = JSON.parse(await a.ev("(()=>{const b=document.querySelector('.stage-pic img').getBoundingClientRect();return JSON.stringify({x:b.left,y:b.top,w:b.width,h:Math.min(b.height,500)})})()")), m = (type, fx, fy) => a.c('Input.dispatchMouseEvent', {type, x: r.x + r.w * fx, y: r.y + r.h * fy, button: 'left', buttons: 1, clickCount: 1});
      await m('mousePressed', .2, .2); await m('mouseMoved', .4, .4); await m('mouseMoved', .6, .6); await a.shot(v + '-mark'); await m('mouseReleased', .6, .6); ok(T('reader marks a part of a figure'), await a.until("document.querySelectorAll('.things li').length===2&&/marked part/.test(document.querySelectorAll('.things li')[1].title)")) }
    await a.ev("[...document.querySelectorAll('.top .chat-tabs button')][1].click()"); await sl(80); await a.ev("(()=>{const e=document.querySelector('#story .det h2'),r=document.createRange();r.selectNodeContents(e);getSelection().removeAllRanges();getSelection().addRange(r)})()"); ok(T('passage can be shown'), await a.until("document.querySelector('#pass')?.hidden===false")); const had = await a.ev("document.querySelectorAll('.things li').length");
    await a.ev("document.querySelector('#pass').click()"); ok(T('passage is next to the question'), await a.ev(`document.querySelectorAll('.things li').length===${had + 1}&&document.querySelector('.things li:last-child span').innerText.length>3`)); await a.shot(v + '-things'); await say('What is this?');
    await idle(); ok(T('things stay with the question'), await a.until("[...document.querySelectorAll('.chat-box .question')].at(-1).querySelectorAll('img').length>=1&&document.querySelector('.things').hidden&&[...document.querySelectorAll('.chat-box .question')].at(-1).querySelector('img').naturalWidth>50", 8000), await a.ev("[...document.querySelectorAll('.chat-box .question')].at(-1)?.outerHTML.slice(0,300)"));
    if (await a.ev("[...document.querySelectorAll('#story .det a')].some(x=>/ycombinator/.test(x.href))")) {
      await say('Put the discussion on the stage'); ok(T('discussion is on the stage'), await a.until("document.querySelectorAll('.stage-talk .hn').length===14&&document.querySelector('.stage .on').innerText==='Hacker News: bob'", 8000), await a.ev("document.querySelector('.stage')?.innerText.slice(0,300)")); await sl(150);
      ok(T('it opens at the person'), await a.ev("(()=>{const b=document.querySelector('.hn.meant'),x=b.getBoundingClientRect(),y=document.querySelector('.stage-talk').getBoundingClientRect();return b.dataset.by==='bob'&&x.top>=y.top&&x.top<y.bottom})()"));
      ok(T('comments are only text, with links'), await a.ev("(()=>{const b=document.querySelector('.hn.meant');return b.querySelector('p').innerText.startsWith('<b>No</b>')&&b.querySelector('a').href==='https://example.org/proof'&&b.querySelector('pre').innerText.includes('\\n  b')})()")); await a.shot(v + '-talk');
      await a.ev("document.querySelector('.hn.meant').parentElement.querySelector('summary').click()"); ok(T('a thread folds'), await a.ev("!document.querySelector('.hn.meant').parentElement.open"));
      await a.ev("(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.hn p'));getSelection().removeAllRanges();getSelection().addRange(r)})()"); ok(T('a comment can be shown to Claude'), await a.until("document.querySelector('#pass')?.hidden===false")); await a.ev("getSelection().removeAllRanges()") } else console.log('note: the item has no discussion');
    /* the poster */
    { await idle(); const pk = '/poster?key=' + encodeURIComponent(q.key); await fetch(API + pk, {method: 'DELETE'}); await a.ev("document.querySelector('#story').close()"); await sl(100); await a.ev('document.activeElement.blur()'); await goTo(q.key); await a.key('p');
      /* @relation(R-POST-1, R-POST-2, scope=line) */
      ok(T('poster is made and shown'), await a.until("document.querySelector('.stage iframe')?.title==='Poster'", 9000), await a.ev("document.querySelector('.stage')?.innerText"));
      for (let n = 0; n < 100 && (await (await fetch(API + pk)).json()).state === 'working'; n++) await sl(100);
      await a.shot(v + '-open'); ok(T('an item opens with its poster and the chat beside it, and the keyboard is free'), await a.ev("document.querySelector('.stage iframe')?.title==='Poster'&&!!document.querySelector('#story #chat.docked')&&document.activeElement?.tagName!=='TEXTAREA'")); await a.ev("document.querySelector('#chat.docked header .icon:last-child').click()"); await sl(150);
      /* @relation(R-POST-4, scope=line) */
      ok(T('poster uses the whole width'), await a.ev("document.querySelector('.stage iframe').offsetWidth>=innerWidth-30&&document.querySelector('#story').offsetHeight>=innerHeight-30"), await a.ev("document.querySelector('.stage iframe')?.offsetWidth")); await sl(400); await a.shot(v + '-poster');
      const foot = t => a.ev(`(()=>{const f=()=>[...document.querySelectorAll('.stage-foot button')].find(b=>b.innerText===${JSON.stringify(t)});if(!f())document.querySelector('[data-f=more]').click();f().click()})()`), fromFrame = m => a.ev(`(()=>{const f=document.querySelector('.stage iframe');window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:${JSON.stringify(m)}}))})()`);
      await a.ev("window.__o=[];window.__w=window.open;window.open=u=>{window.__o.push(u)}"); await fromFrame({source: 'text:the test comes-last'}); await fromFrame({source: 'page:3'}); await fromFrame({source: 'https://evil.example/'});
      /* @relation(R-POST-5, scope=line) */
      ok(T('from the poster to the place in the original'), await a.ev("window.__o.length===3&&window.__o[0].endsWith('#:~:text=the%20test%20comes%2Dlast')&&!window.__o.some(u=>/evil/.test(u))"), JSON.stringify(await a.ev('window.__o'))); await a.ev('window.open=window.__w');
      await fromFrame({source: 'figure:0'}); ok(T('a figure of the source from the poster'), await a.until("!!document.querySelector('.stage-pic img')", 3000)); await a.ev("[...document.querySelectorAll('.top .chat-tabs button')].find(b=>b.innerText==='Poster').click()"); await sl(300);
      await foot('Talk with Claude'); ok(T('the chat comes beside the poster'), await a.until("!!document.querySelector('#story #chat.docked')&&document.activeElement?.tagName==='TEXTAREA'", 3000));
      await fromFrame({ask: 'What is left out?'}); ok(T('a question from the poster waits in the chat'), await a.until("document.activeElement?.value==='What is left out?'", 2000));
      await a.ev("document.activeElement.blur();window.__i=document.querySelector('.stage iframe')"); await foot('Make the full poster');
      /* @relation(R-POST-8, scope=line) */
      ok(T('the full poster waits until the reader wants it'), await a.until("document.querySelector('.slot button')?.innerText==='Show the full poster'", 12000) && await a.ev("document.querySelector('.stage iframe')===window.__i")); await foot('Show the full poster'); ok(T('and comes with one press'), await a.ev("document.querySelector('.stage iframe')!==window.__i&&document.activeElement.className==='stage'&&!document.querySelector('.slot button')")); await sl(500);
      await a.ev("import('/js/store.js').then(m=>m.askItem(" + JSON.stringify(q.key) + ",'Please rearrange it'))"); const now = async () => (await (await fetch(API + pk)).json());
      let p1; for (let n = 0; n < 60; n++) { p1 = await now(); if (p1.can_go_back) break; await sl(100) }
      /* @relation(R-POST-6, scope=line) */
      ok(T('Claude rearranges the poster in the chat'), p1.html.includes('Try it first') && await a.until("[...document.querySelectorAll('.chat-box .shown')].some(b=>b.innerText==='Changed the poster')", 4000)); await a.shot(v + '-poster-chat');
      await foot('Undo the last change'); for (let n = 0; n < 40; n++) { p1 = await now(); if (!p1.html.includes('Try it first')) break; await sl(100) } ok(T('the change is undone'), !p1.html.includes('Try it first')); await sl(1200);      // the frame loads the poster again
      await foot('Show Claude what I see'); ok(T('poster can be shown to Claude, who comes to the side'), await a.until("!!document.querySelector('#story #chat.docked')&&document.querySelectorAll('.things li').length===1", 5000)); await a.ev("document.querySelector('.things button').click()");
      ok(T('poster stays beside Claude'), await a.ev("document.querySelector('.stage iframe')?.title==='Poster'&&document.querySelector('.stage iframe').offsetWidth>innerWidth*.6"));
      await a.ev("[...document.querySelectorAll('.top .chat-tabs button')].find(b=>b.innerText==='Original text').click()"); ok(T('from the poster back to the item'), await a.ev("!document.querySelector('.stage')&&!document.querySelector('.story-main').hidden&&!document.querySelector('#story.wide')"));
      await a.ev("document.querySelector('#story').close()"); await sl(100); await a.ev('document.activeElement.blur()'); await a.key('a'); ok(T('an item with a poster opens with it'), await a.until("document.querySelector('.stage iframe')?.title==='Poster'", 3000));
      await fetch(API + pk, {method: 'DELETE'}); ok(T('a deleted poster is gone and can be made again'), await a.until("!document.querySelector('.stage iframe')&&/Make a poster/.test(document.querySelector('.stage-wait').innerText)", 3000)); await a.ev("[...document.querySelectorAll('.top .chat-tabs button')].find(b=>b.innerText==='Original text').click()");
      /* @relation(R-READ-1, scope=line) */
      ok(T('answers have paragraphs and lists'), await a.ev("document.querySelectorAll('.chat-box .answer ul li').length>=2&&document.querySelectorAll('.chat-box .answer>p').length>=2&&document.querySelector('.chat-box .answer strong').innerText==='In one sentence:'")); await a.shot(v + '-answers') }
    /* the microphone */
    const space = (type, more) => a.c('Input.dispatchKeyEvent', {type, key: ' ', code: 'Space', text: type === 'keyDown' ? ' ' : undefined, ...more});
    await idle(); await a.ev("(()=>{const e=document.querySelector('.chat-box textarea');e.value='So:';e.focus();e.setSelectionRange(3,3)})()"); await space('keyDown'); await space('keyUp'); ok(T('a short space is a space'), await a.ev(field) === 'So: ');
    await space('keyDown'); for (let n = 0; n < 8; n++) { await space('keyDown', {autoRepeat: true}); await sl(40) } ok(T('hold space: listening'), await a.until("document.querySelector('.mic.on')&&/Listening/.test(document.querySelector('.mic-note').innerText)"), await a.ev("document.querySelector('.chat-box .askrow').innerText")); await sl(500); await a.shot(v + '-mic'); await space('keyUp');
    /* @relation(R-ASK-13, scope=line) */
    ok(T('the words stand in the field'), await a.until(field + ".startsWith('So: I said something')&&!document.querySelector('.mic.on')", 8000), await a.ev(field)); const said = await a.ev(field);
    await a.ev("document.querySelector('.chat-box .mic').click()"); await a.until("/Listening/.test(document.querySelector('.mic-note').innerText)"); await sl(400); await a.key('Escape'); await sl(300); ok(T('Escape stops the microphone only'), await a.ev("!!document.querySelector('#story')?.open&&!document.querySelector('.mic.on')") && await a.ev(field) === said, await a.ev(field));
    { const b = JSON.parse(await a.ev("(()=>{const b=document.querySelector('.chat-box .mic').getBoundingClientRect();return JSON.stringify([b.left+b.width/2,b.top+b.height/2])})()")); await a.click(...b); await a.until("/Listening/.test(document.querySelector('.mic-note').innerText)"); await sl(500); await a.click(...b); ok(T('button: press to start and to stop'), await a.until(`${field}.length>${said.length}`, 8000), await a.ev(field)) }
    await say('Please look it up'); await idle();
    /* @relation(R-ASK-12, scope=line) */
    ok(T('page from the web is a link'), await a.ev("(()=>{const w=[...document.querySelectorAll('.chat-box .answer')].at(-1),l=w.querySelector('a');w.querySelector('.cite').click();return l.innerText==='good.org'&&l.href==='https://www.good.org/a'&&w.querySelector('.proof a').innerText==='Good page'})()"), await a.ev("[...document.querySelectorAll('.chat-box .answer')].at(-1).outerHTML"));
    await say('Something broken'); ok(T('fault of a drawing is told'), await a.until("/does not work/.test(document.querySelector('.stage-foot.neg')?.innerText||'')&&/repair/.test(document.querySelector('.stage-foot.neg button').innerText)", 8000));
    ok(T('stage fits the window'), await a.ev("(()=>{const s=document.querySelector('.stage').getBoundingClientRect(),d=document.querySelector('#story').getBoundingClientRect(),c=document.querySelector('.chat-box').getBoundingClientRect();return s.bottom<=d.bottom+1&&s.right<=c.left+2&&document.documentElement.scrollWidth<=innerWidth})()"));
    await a.ev("document.activeElement.blur();document.querySelector('#story').close();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}))"); await sl(200);
    ok(T('closed and opened again at once'), await a.ev("document.querySelectorAll('#story').length===1&&document.querySelector('#story').open&&!!document.querySelector('#story .chat-box')"));
    await a.ev("document.activeElement.blur();document.querySelector('#story')?.close()"); await sl(100) }
  const whole = await a.ev("[...document.querySelectorAll('#page img.fig:not(.film)')].every(e=>getComputedStyle(e).objectFit==='contain')");
  /* @relation(R-FIG-3, scope=line) */
  ok(T('diagrams are not cropped'), whole);
  await a.key('3'); await sl(100); ok(T('everything'), await a.ev("!!document.querySelector('#page [data-id]')"));
  for (const wide of [0, 1]) { await a.ev(`(()=>{const s=new CSSStyleSheet();s.replaceSync('${wide ? '#head *{letter-spacing:.06em!important}' : ''}');document.adoptedStyleSheets=[s]})()`);      // every computer has other fonts, some are wider
  for (const [n, name] of [[1, 'today'], [4, 'rooms'], [3, 'all'], [0, 'remarks'], [8, 'interests'], [9, 'sources'], [7, 'ideas']]) { await a.key(String(n)); await sl(n >= 8 || n === 4 ? 250 : 80);
    for (const wd of [1920, 1440, 820, 390, 320]) { await a.size(wd, 900); await sl(70); const over = await a.ev("(()=>{const l=[...document.querySelectorAll('#pages button,.tools>*:not(#more),.brand')].filter(e=>e.offsetWidth).map(e=>[e.innerText.slice(0,12),e.getBoundingClientRect(),e.scrollWidth-e.clientWidth]);return l.flatMap(([n,b,o],i)=>[...(o>1&&n?[n+' cut']:[]),...l.slice(i+1).filter(([,c])=>b.left<c.right-1&&c.left<b.right-1&&b.top<c.bottom-1&&c.top<b.bottom-1).map(([m])=>n+' over '+m)])})()");
      if (over.length) ok(T(`header parts do not overlap, ${name} ${wd}${wide ? ', wide font' : ''}`), false, over);
      if (await a.ev('document.documentElement.scrollWidth>innerWidth')) ok(T(`no sideways scroll, ${name} ${wd}${wide ? ', wide font' : ''}`), false, await a.ev("[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,3).map(e=>e.className||e.tagName)")) } } }
  await a.ev('document.adoptedStyleSheets=[]');
  { const same = async () => fetch(API + '/preference', {method: 'PATCH', headers: J, body: JSON.stringify({avoid: (await api('/preference')).avoid})});      // makes the page load its data again
    await a.key('1'); await goTo(data.today[0]); await a.size(320, 800); await a.ev("window.__f=window.fetch;window.fetch=async(u,o)=>{const r=await window.__f(u,o);if(!/newsroom$/.test(String(u)))return r;const d=await r.json();d.items.find(i=>i.key===d.today[0]).title='3DGameAgentBench'.repeat(3)+': a title with one long word';return new Response(JSON.stringify(d),{headers:{'content-type':'application/json'}})}");
    await same(); await a.until("document.querySelector('#page').textContent.includes('AgentBench3DGame')"); await sl(200); ok(T('a long word in a title does not widen the page'), await a.ev("document.querySelector('#page').textContent.replace(/[\\u200b-]/g,'').includes('AgentBench3DGame')&&document.documentElement.scrollWidth<=innerWidth"), await a.ev('document.documentElement.scrollWidth'));
    await a.shot(v + '-long-word'); await a.ev('window.fetch=window.__f'); await same(); await sl(300) }
  for (const [wd, dk] of [[1440, 0], [390, 1]]) { await a.size(wd, wd > 500 ? 1000 : 844); await a.dark(dk); await a.key('1'); await sl(700); await a.shot(`${v}-${wd}${dk ? '-dark' : ''}`); if (dk) { await a.key('2'); await sl(300); ok(T('hot topics fit a phone'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.shot(v + '-hot-phone'); await a.key('1'); await a.key('t'); await sl(400); ok(T('chat fills a phone'), await a.ev("document.querySelector('.chat-box').offsetWidth===document.documentElement.clientWidth&&document.querySelector('.chat-box textarea').getBoundingClientRect().bottom<=innerHeight")); await a.shot(v + '-chat-phone'); await a.ev("document.querySelector('.chat-box header .icon:last-child').click()") } }
  if (v === views[0]) { await a.size(1440, 1000); await a.dark(0); for (const [n, x] of [[0, 'remarks'], [9, 'sources']]) { await a.key(String(n)); await sl(300); await a.shot(x) } }
  await a.size(1440, 1000); await a.dark(0); await a.key('1');
}
await a.ev("document.querySelector('#foot button').click()");
/* @relation(R-QUA-7, scope=line) */
ok('change log with this version', await a.until("document.querySelector('dialog .pre')?.innerText.startsWith('"+data.version+"')")); await a.ev("document.querySelector('dialog').close()"); await sl(80);
await a.key('/'); await a.c('Input.insertText', {text: 'benchmark'}); ok('search', await a.until("/^[1-9]/.test(document.querySelector('.intro p').innerText)&&document.activeElement.id==='q'"));
await a.ev('document.activeElement.blur()'); await a.key('7'); await a.until("document.querySelector('.interest.fresh')"); await a.ev("[...document.querySelectorAll('.notice .link')].find(b=>/list again/.test(b.textContent)).click()"); ok('list of today is chosen again', await a.until("/chosen again/.test(document.querySelector('#toast').innerText)", 5000), await a.ev("document.querySelector('#toast').innerText"));
/* @relation(R-QUA-5, scope=line) */
ok('only its own server', [...a.hosts].every(x => x === new URL(U).origin), [...a.hosts]); { const errs = a.errs.filter(x => !/Content Security Policy|nothing is not defined|example\.org/.test(x));      // the drawings of the test do forbidden things on purpose
  ok('no errors in the page', !errs.length, errs.slice(0, 3)) };
await reset(); await a.close(); await other.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
