/* What is true for the page as a whole, checked in all views. node tests/page.mjs <page address> <debug address> <picture folder>
   The page must run on a test database: this test changes data. */
import {opener} from './tab.mjs';
const [U, B, OUT, only] = process.argv.slice(2), API = U + '/api/v1', sl = ms => new Promise(r => setTimeout(r, ms));
const api = async (p, o) => (await fetch(API + p, o)).json(), J = {'Content-Type': 'application/json'};
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'pass' : 'FAIL', n, v ? '' : JSON.stringify(x)) };
const tab = opener(U, B, OUT), a = await tab(), data = await api('/newsroom'), today = data.today;
const views = JSON.parse(await a.ev("JSON.stringify([...document.querySelectorAll('#view option')].map(o=>o.value))"));
const pick = v => a.ev(`(()=>{const s=document.querySelector('#view');s.value='${v}';s.dispatchEvent(new Event('change'))})()`), looks = v => a.until(`document.body.classList.contains('view-${v}')`);
const cur = () => a.ev("(document.querySelector('#page .cur,#page aside .det,#page .single .det')||document.querySelector('#page [data-id]')).dataset.id");
const star = async k => !!(await api('/newsroom')).state[k]?.star;

/* speed. Alone, after all others: beside seven other browsers it would measure the computer, not the page */
/* @relation(R-QUA-1, scope=range_start) */
if (only === 'speed') { const times = []; for (let n = 0; n < 10; n++) { await a.c('Network.clearBrowserCache'); await a.c('Page.reload', {ignoreCache: true}); await a.until("performance.getEntriesByType('navigation')[0].loadEventEnd>0&&document.querySelector('#page [data-id]')"); times.push(await a.ev('performance.now()')) }
  times.sort((x, y) => x - y); ok('the page can be used within 2 seconds, 10 loads, slowest but one', times[8] < 2000, times); console.log('note: slowest but one ' + Math.round(times[8]) + ' ms');
  const act = []; for (let n = 0; n < 6; n++) act.push(await a.ev("new Promise(r=>{const t=performance.now();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'s',bubbles:true}));requestAnimationFrame(()=>setTimeout(()=>r(performance.now()-t)))})")); act.sort((x, y) => x - y);
  ok('an action reacts within 0.1 seconds', act[4] < 100, act); console.log('note: action ' + Math.round(act[4]) + ' ms'); await sl(300)
  await a.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0) }
/* @relation(R-QUA-1, scope=range_end) */

/* the poster is the default. The items of the day must not have one yet */
/* @relation(R-POST-7, scope=range_start) */
{ await a.key('1'); await pick('tiles'); await looks('tiles'); await a.ev("localStorage.setItem('autoposter','off')"); const it = data.items.find(i => today.includes(i.key) && i.kind === 'article'), P = API + '/poster?key=' + encodeURIComponent(it.key), open = () => a.ev(`(()=>{const e=document.querySelector('[data-id="'+CSS.escape(${JSON.stringify(it.key)})+'"]');(e.querySelector('button.t,.t button')||e.querySelector('.t')).click()})()`);
  const tabs = "[...document.querySelectorAll('.top .chat-tabs button')]", set = on => a.ev(`(()=>{document.querySelector('#more-button').click();const x=document.querySelector('#set-posters');if(x.checked!==${on})x.click();document.querySelector('#more-button').click()})()`), shutIt = async () => { await a.ev("document.querySelector('#story').close()"); await sl(200) };
  await open(); await sl(1800); ok('switched off: opening makes no poster', (await (await fetch(P)).json()).state === 'none' && await a.ev("/Make a poster/.test(document.querySelector('.poster-line').innerText)")); await shutIt(); await set(true);
  await open(); const line = () => a.ev("(()=>{const b=document.querySelector('#story .det h2').getBoundingClientRect();return b.top})()"); await sl(400); const y0 = await line(); ok('opening shows the item at once, and that its poster is being made', await a.until("/Making the poster/.test(document.querySelector('.poster-line').innerText)") && await a.ev("!!document.querySelector('#story .det h2')&&!document.querySelector('.stage')"));
  ok('when the poster is ready the text stays, and nothing has moved', await a.until("/Show the poster/.test(document.querySelector('.poster-line').innerText)", 12000) && await a.ev("!document.querySelector('.stage')") && await line() === y0, [y0, await line()]);
  await a.ev("document.querySelector('[data-f=away]').click()"); ok('what to take away opens above the text', await a.ev("/Prepared/.test(document.querySelector('.takeaway')?.innerText)&&document.activeElement!==null")); await a.shot('takeaway');
  await a.ev("document.querySelector('[data-f=show]').click()"); ok('one press shows the poster', await a.until("document.querySelector('.stage iframe')?.title==='Poster'")); await a.ev("document.querySelector('[data-f=more]').focus();document.querySelector('[data-f=more]').click()"); ok('more actions open, the keyboard stays there', await a.ev("!!document.querySelector('#poster-more')&&document.activeElement.dataset.f==='more'&&document.activeElement.getAttribute('aria-expanded')==='true'")); await a.shot('poster-more'); await a.key('Escape'); ok('Escape closes only them', await a.ev("!document.querySelector('#poster-more')&&document.querySelector('#story').open&&document.activeElement.dataset.f==='more'"));
  await shutIt(); await open(); ok('the next time the item opens with its poster', await a.ev(tabs + "[0].innerText==='Poster'&&" + tabs + "[0].getAttribute('aria-pressed')==='true'&&!!document.querySelector('.stage')")); await shutIt(); await set(false); await fetch(P, {method: 'DELETE'}) }
/* @relation(R-POST-7, scope=range_end) */

/* waiting looks like what comes */
{ await a.key('1'); await a.ev("window.__f2=window.fetch;window.fetch=async(u,o)=>{if(String(u).endsWith('/posters'))await new Promise(x=>setTimeout(x,600));return window.__f2(u,o)}"); await a.ev("document.querySelector('#more-button').click();document.querySelector('#nav-posters').click()");
  /* @relation(R-CORE-11, scope=line) */
  ok('while a page loads its form is there, and a screen reader hears it', await a.ev("(()=>{const e=document.querySelector('#page .skeleton[role=status]');return !!e&&e.getAttribute('aria-label')==='Loading'&&e.offsetHeight>100})()")); ok('then the page itself', await a.until("!!document.querySelector('.poster-facts')&&!document.querySelector('.skeleton')", 4000)); await a.ev("window.fetch=window.__f2"); await a.key('1'); await sl(100) }
/* posters are transparent */
/* @relation(R-POST-10, scope=range_start) */
{ const it = data.items.find(i => today.includes(i.key) && i.kind === 'article'), k = encodeURIComponent(it.key), sg = `[...document.querySelectorAll('.poster-sign[data-sign="'+CSS.escape(${JSON.stringify(it.key)})+'"]')].map(e=>e.className+'|'+e.innerText).join()`; await fetch(API + '/poster?key=' + k, {method: 'DELETE'});
  await a.key('1'); ok('each item says that it has no poster', await a.until(sg + ".includes('none|No poster')"), await a.ev(sg)); await a.ev("window.__p=document.querySelector('#page').firstChild");
  await fetch(API + '/poster?key=' + k, {method: 'POST', headers: J, body: '{}'}); ok('the sign shows that it is being made, with a line', await a.until(sg + ".includes('making')&&!!document.querySelector('.poster-sign.making b')", 3000), await a.ev(sg));
  ok('then that it is there, and the page was not drawn again', await a.until(sg + ".includes('quick|Quick poster')", 12000) && await a.ev("window.__p===document.querySelector('#page').firstChild"), await a.ev(sg));
  await a.ev("document.querySelector('#more-button').click();document.querySelector('#nav-posters').click()"); ok('the page Posters tells what they need', await a.until("/measured, the middle/.test(document.querySelector('.poster-facts')?.innerText)&&document.querySelectorAll('.poster-list li').length>0", 4000));
  ok('it says why nothing is made by itself', await a.until("/costs money/.test(document.querySelector('.notice[role=status]')?.innerText)")); await a.shot('posters'); await a.size(411, 729); await sl(200); ok('phone: the page Posters fits', await a.ev('document.documentElement.scrollWidth<=innerWidth'), await a.ev('document.documentElement.scrollWidth')); await a.shot('posters-phone'); await a.size(1440, 1000);
  await a.ev("document.querySelector('#prepare-new').click()"); await sl(500); ok('the choice is kept', (await api('/preference')).prepare === 'new'); await a.ev("document.querySelector('#prepare-today').click()"); await sl(400);
  ok('a press names the tokens before', await a.ev("[...document.querySelectorAll('#page .btns button')].some(b=>/^Make .*missing.*tokens$/.test(b.innerText))")); await fetch(API + '/poster?key=' + k, {method: 'DELETE'}); await a.key('1'); await sl(200) }
/* @relation(R-POST-10, scope=range_end) */
/* room for the talk beside a poster */
/* @relation(R-ASK-9, R-POST-4, scope=range_start) */
{ const it = data.items.find(i => today.includes(i.key) && i.kind === 'article'), k = encodeURIComponent(it.key); await fetch(API + '/poster?key=' + k, {method: 'POST', headers: J, body: '{}'}); for (let n = 0; n < 120 && (await api('/poster?key=' + k)).state === 'working'; n++) await sl(100); await fetch(API + '/ask?key=' + k, {method: 'POST', headers: J, body: JSON.stringify({text: 'What is it about?'})}).then(r => r.text());
  await a.c('Page.reload'); await sl(200); await a.until("document.querySelector('#page [data-id]')"); await a.ev(`(()=>{const e=document.querySelector('[data-id="'+CSS.escape(${JSON.stringify(it.key)})+'"]');(e.querySelector('button.t,.t button')||e.querySelector('.t')).click()})()`); await a.until("!!document.querySelector('[data-f=ask]')", 5000); await a.ev("document.querySelector('[data-f=ask]').click()"); await a.until("document.querySelectorAll('#chat .answer').length>0");
  const high = s => a.ev(`document.querySelector('#story ${s}')?.getBoundingClientRect().height||0`), bottom = s => a.ev(`document.querySelector('#story ${s}').getBoundingClientRect().bottom`);
  await sl(200); ok('desktop: the lines at the bottom of poster and chat are at the same height', Math.abs(await high('.poster-foot') - await high('.askrow')) < 2, [await high('.poster-foot'), await high('.askrow')]); await a.shot('talk-desktop');
  /* @relation(R-ASK-14, scope=line) */
  ok('the page calls the model by its name', await a.ev("/Tiny has read/.test(document.querySelector('#chat').innerText)&&!/Claude/.test(document.querySelector('#chat').innerText+[...document.querySelectorAll('#chat [title]')].map(e=>e.title).join())"));
  /* @relation(R-ASK-15, scope=range_start) */
  { const box = s => a.ev(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()`), wide = async () => (await box('#chat')).w, tall = async () => (await box('#chat')).h, mid = async () => { const r = await box('#chat .split'); return [r.x + r.w / 2, r.y + r.h / 2] };
    const mouse = async (dx, dy) => { const [x, y] = await mid(); await a.c('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1}); for (let n = 1; n <= 5; n++) await a.c('Input.dispatchMouseEvent', {type: 'mouseMoved', x: x + dx * n / 5, y: y + dy * n / 5, button: 'left', buttons: 1}); await a.c('Input.dispatchMouseEvent', {type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', clickCount: 1}); await sl(80) };
    const finger = async dy => { const [x, y] = await mid(); await a.c('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]}); for (let n = 1; n <= 5; n++) await a.c('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y + dy * n / 5}]}); await a.c('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await sl(80) };
    const w0 = await wide(); await mouse(-200, 0); const w1 = await wide(); ok('the mouse makes the chat wider, also over the poster', Math.abs(w1 - w0 - 200) < 4, [w0, w1]); await a.shot('split-desktop');
    await mouse(-2000, 0); const st0 = await box('#story .stage'); ok('the poster keeps room', st0.w >= 318, st0); await mouse(2000, 0); ok('and so does the chat', await wide() >= 318, await wide());
    await a.ev("document.querySelector('#chat .split').focus()"); const w2 = await wide(); await a.key('ArrowLeft'); await a.key('ArrowLeft'); const w3 = await wide(); ok('arrow keys move the line', w3 > w2 + 60, [w2, w3]); await a.key('Enter'); ok('Enter brings back the usual size', Math.abs(await wide() - w0) < 2, [w0, await wide()]);
    await a.size(411, 729); await a.c('Emulation.setTouchEmulationEnabled', {enabled: true}); await sl(250); const h0 = await tall(); await finger(-120); const h1 = await tall(); ok('phone: a finger makes the talk higher', Math.abs(h1 - h0 - 120) < 4, [h0, h1]); await a.shot('split-phone');
    await a.size(411, 430); await sl(200); ok('with the keyboard open the talk has everything', await tall() >= 420, await tall()); await a.size(1440, 1000); await sl(200); ok('the wide window has its own size', Math.abs(await wide() - w0) < 2, [w0, await wide()]);
    await a.size(411, 729); await sl(200); ok('the phone remembers its size', Math.abs(await tall() - h1) < 3, [h1, await tall()]); await finger(700); ok('the talk never disappears', await tall() >= 168, await tall()); await finger(-700); const st1 = await box('#story .stage'); ok('nor does the poster', st1.h >= 168, st1);
    await a.ev("document.querySelector('#chat .split').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))"); ok('two taps bring back the usual size', Math.abs(await tall() - h0) < 2, [h0, await tall()]); await a.c('Emulation.setTouchEmulationEnabled', {enabled: false}) }
  /* @relation(R-ASK-15, scope=range_end) */
  await a.size(411, 729); await sl(250); ok('phone: poster and talk have most of the screen', await high('.talk') >= 230 && await high('.stage iframe') >= 230, [await high('.talk'), await high('.stage iframe')]); await a.shot('talk-phone');
  await a.size(411, 430); await sl(250); ok('phone with the keyboard: the talk has the room, the field can be seen', await high('.talk') >= 280 && await bottom('.chat-box textarea') <= 430, [await high('.talk'), await bottom('.chat-box textarea')]); await a.shot('talk-keyboard');
  await a.ev("document.querySelector('#story').close()"); await a.size(1440, 1000); await sl(200); await fetch(API + '/ask?key=' + k, {method: 'DELETE'}); await fetch(API + '/poster?key=' + k, {method: 'DELETE'}) }
/* @relation(R-ASK-9, R-POST-4, scope=range_end) */

/* the pages */
/* @relation(R-CORE-10, scope=range_start) */
{ await a.key('1'); await sl(100); const names = q => a.ev(`[...document.querySelectorAll('${q}')].map(b=>b.firstChild.data).join()`), more = "document.querySelector('#more-button')", shut = "document.querySelector('#more').hidden";
  ok('five pages stand in the header, what stays in a group of its own', await names('#pages ul:first-child button') === 'Today,Hot topics,Everything' && await names('#pages ul:last-child button') === 'Deep dives,Saved'); ok('the others are behind More', await a.ev(shut) && await names('#more nav button') === 'Ideas,Interests,Sources,Remarks,Posters');
  await a.ev(more + '.focus();' + more + '.click()'); ok('More opens and keeps the keyboard', await a.ev(`!${shut}&&document.activeElement.id==='more-button'&&${more}.getAttribute('aria-expanded')==='true'`)); await a.shot('more'); await a.key('Escape'); ok('Escape closes it', await a.ev(`${shut}&&document.activeElement.id==='more-button'`));
  await a.ev(more + ".click();document.querySelector('#nav-ideas').click()"); ok('a page behind More: it opens, its heading has the keyboard, the title says it', await a.ev(`${shut}&&document.activeElement.tagName==='H1'&&document.title.startsWith('Ideas')&&${more}.classList.contains('here')`), await a.ev('document.title'));
  await a.ev(more + ".click()"); await a.ev("document.querySelector('#page').click()"); ok('a click beside it closes it', await a.ev(shut)); await a.ev("document.activeElement.blur()");
  await a.ev(more + ".click();document.querySelector('#set-keys').click();document.activeElement.blur()"); await a.key('1'); ok('keys can be switched off', await a.ev("document.title.startsWith('Ideas')")); await a.ev("document.querySelector('#set-keys').click();document.activeElement.blur()"); await a.key('1'); ok('and on again', await a.ev("document.title.startsWith('Today')"));
  await a.size(411, 729); await sl(100); ok('phone: all five pages can be seen', await a.ev("[...document.querySelectorAll('#pages button')].every(b=>b.getBoundingClientRect().right<=innerWidth&&b.offsetHeight>=43)")); await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: {[today[0]]: {star: true, done: false}}})}); await a.until("document.querySelector('#nav-star .number')"); for (const wide of [411, 360]) { await a.size(wide, 729); await sl(100); ok(`phone ${wide} wide: the pages stand in one row, with the number at Saved`, await a.ev("new Set([...document.querySelectorAll('#pages button')].map(b=>b.getBoundingClientRect().top)).size===1&&document.documentElement.scrollWidth<=innerWidth")) } await a.size(411, 729); await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: {[today[0]]: {star: false}}})});
  await a.ev(more + '.click()'); await a.shot('more-phone'); await a.ev('history.back()'); ok('phone: back closes More', await a.until(shut)); await a.size(1440, 1000) }
/* @relation(R-CORE-10, scope=range_end) */

/* back closes what is open */
/* @relation(R-READ-2, scope=range_start) */
{ const back = () => a.ev('history.back()'), steps = () => a.ev('history.state?.steps||0'), first = "document.querySelector('[data-id] button.t,[data-id] .t button,[data-id] .t').click()", shut = "!document.querySelector('#story')", press = t => a.ev(`[...document.querySelectorAll('#head nav button')].find(b=>b.textContent==='${t}').click()`), on = t => `document.querySelector('#head nav [aria-current]').textContent==='${t}'`;
  await a.size(411, 729); await a.key('1'); await sl(200); ok('nothing is open, no step', await steps() === 0, await steps());
  await a.ev('scrollTo(0,500)'); await sl(60); const y = await a.ev('scrollY'); await a.ev(first); await sl(150); ok('an open item is one step', await steps() === 1 && !await a.ev(shut), await steps());
  const p = data.items.find(i => today.includes(i.key) && i.kind === 'article'); await back(); ok('back closes the item and stays in the newsroom', await a.until(shut) && await a.ev("!!document.querySelector('#page [data-id]')")); ok('at the same place', Math.abs(await a.ev('scrollY') - y) < 3, [y, await a.ev('scrollY')]);
  await fetch(API + '/poster?key=' + encodeURIComponent(p.key), {method: 'POST', headers: J, body: '{}'}); for (let n = 0; n < 120 && (await api('/poster?key=' + encodeURIComponent(p.key))).state === 'working'; n++) await sl(100);
  await a.ev(`(()=>{const e=document.querySelector('[data-id="'+CSS.escape(${JSON.stringify(p.key)})+'"]');(e.querySelector('button.t,.t button')||e.querySelector('.t')).click()})()`); ok('the poster is open', await a.until("document.querySelector('.stage iframe')?.title==='Poster'", 8000)); await sl(500); await back(); ok('back from the poster leads to the page', await a.until(shut) && await steps() === 0, await steps());
  await a.ev(first); await sl(150); await a.ev("document.querySelector('#story').close()"); await sl(500); ok('closing on the page takes its step away', await steps() === 0, await steps());
  await press('Hot topics'); await sl(150); await press('Everything'); await sl(200); ok('a page is one step', await steps() === 1); await a.ev(first); await sl(150); ok('an item on it is the second', await steps() === 2, await steps());
  await back(); ok('back: the item closes, the page stays', await a.until(shut) && await a.ev(on('Everything'))); await back(); ok('back: Today', await a.until(on('Today')) && await steps() === 0);
  /* @relation(R-ASK-9, scope=line) */
  { const news = 'news:' + data.day; await fetch(API + '/ask?key=' + news, {method: 'POST', headers: J, body: JSON.stringify({text: 'marks'})}).then(r => r.text()); await a.ev("document.querySelector('#chat-bubble').click()"); const inChat = "[...document.querySelectorAll('#chat .answer button')].find(b=>b.innerText.length>12)"; await a.until("!!" + inChat);
    await a.ev(inChat + '.click()'); ok('phone: an item that the chat names covers the chat', await a.until("!!document.querySelector('#story #chat.still')&&!document.querySelector('#chat .talk').offsetHeight")); await back(); ok('phone: back from the item, the chat is there again', await a.until("!document.querySelector('#story')&&!document.querySelector('#chat .chat-box').hidden")); await back(); await a.until("document.querySelector('#chat .chat-box').hidden"); await fetch(API + '/ask?key=' + news, {method: 'DELETE'}) }
  await a.ev("document.querySelector('#chat-bubble').click()"); await sl(150); await back(); ok('back closes the chat on a phone', await a.until("document.querySelector('#chat .chat-box').hidden"));
  await a.ev("document.querySelector('#remark-button').click()"); await sl(100); await back(); ok('back ends the choice of a place', await a.until("!document.querySelector('#hint')&&!document.body.classList.contains('choosing')"));
  await press('Everything'); await sl(150); await a.c('Page.reload'); await sl(200); await a.until("document.querySelector('#page [data-id]')"); await sl(600); ok('after a reload no step is left over', await steps() === 0 && await a.ev(on('Today')), await steps());
  await fetch(API + '/poster?key=' + encodeURIComponent(p.key), {method: 'DELETE'}); await a.size(1440, 1000); await sl(100) }
/* @relation(R-READ-2, scope=range_end) */

/* the look */
/* @relation(R-CORE-7, R-ARC-8, scope=range_start) */
await a.key('1'); await pick(views[0]); await looks(views[0]); for (let n = 0; n < 4; n++) await a.key('j');
const k = await cur(); ok('an item in the middle is selected', k === today[4], [k, today[4]]);
for (const v of [...views.slice(1), views[0]]) { await pick(v); await looks(v); await sl(80); ok(v + ': the item stays selected when the look changes', await cur() === k, await cur()) }
for (const v of views) { await pick(v); await looks(v); await a.c('Page.reload'); await sl(150); await a.until("document.querySelector('[data-id]')"); ok(v + ': a reload keeps the look', await looks(v)) }
/* @relation(R-CORE-7, R-ARC-8, scope=range_end) */

/* saving fails */
/* @relation(R-QUA-2, scope=range_start) */
{ await a.key('1'); await sl(100); const k0 = await cur(), had = await star(k0);
  await a.c('Network.emulateNetworkConditions', {offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1}); await a.key('s');
  ok('the page says that a star is not saved yet', await a.until("/Not saved yet/.test(document.querySelector('#toast').innerText)"), await a.ev("document.querySelector('#toast').innerText")); ok('and shows that the server is away', await a.until("/does not answer/.test(document.querySelector('.notice')?.innerText)")); ok('nothing was saved', await star(k0) === had);
  await a.c('Network.emulateNetworkConditions', {offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1});
  let there = false; for (let n = 0; n < 90 && !there; n++) { await sl(100); there = await star(k0) !== had } ok('it is saved by itself when the server is back', there); await a.key('u'); await sl(200) }
/* @relation(R-QUA-2, scope=range_end) */

/* remarks */
/* @relation(R-REM-1, R-REM-4, R-REM-5, R-REM-6, scope=range_start) */
{ for (const r of await api('/remarks')) await fetch(API + '/remarks/' + r.id, {method: 'DELETE'});
  await a.size(390, 844); await a.key('1'); await sl(150); await a.ev('scrollTo(0,0)'); await a.key('r'); const p = JSON.parse(await a.ev("(()=>{const b=document.querySelector('#page h1,#page h2,#page .t').getBoundingClientRect();return JSON.stringify({x:b.left+20,y:b.top+10})})()")); await a.click(p.x, p.y);
  ok('phone: a remark can be made', await a.until("!!document.querySelector('#remark-form textarea')")); await a.c('Input.insertText', {text: 'from the phone'});
  ok('kind is improvement at first', await a.ev("[...document.querySelectorAll('#remark-form [aria-pressed=true],#remark-form :checked,#remark-form .on')].some(e=>/improvement/i.test(e.value+e.innerText+(e.parentElement?.innerText||'')))"), await a.ev("document.querySelector('#remark-form').outerHTML.slice(0,900)"));
  await a.ev("[...document.querySelectorAll('#remark-form button,#remark-form label')].find(b=>/bad pick/i.test(b.innerText)).click()"); await a.ev("[...document.querySelectorAll('#remark-form button')].find(b=>b.textContent==='Save').click()"); await sl(300);
  let [r] = await api('/remarks'); ok('kind and width are saved', r?.kind === 'bad pick' && r.place.width === 390, r); await a.size(1440, 1000);
  await fetch(API + '/remarks', {method: 'POST', headers: J, body: JSON.stringify({text: 'place is gone', place: {page: 'today', view: views[0], element: '.not-there > b', x: 1, y: 1}})}); await sl(200);
  await a.key('m'); await sl(100); await a.key('9'); await sl(150); ok('a remark without its place stays in the list', await a.ev("/place is gone/.test(document.querySelector('#page').innerText)&&document.querySelectorAll('.remark').length===2")); await a.key('1'); await a.key('m'); await a.key('9'); await sl(100);
  await a.ev("[...document.querySelectorAll('.remark')].find(x=>/from the phone/.test(x.innerText)).querySelector('.acts button').click()"); await a.until("document.querySelector('#remark-form textarea')?.value==='from the phone'"); await a.ev("document.querySelector('#remark-form textarea').value='changed'"); await a.ev("[...document.querySelectorAll('#remark-form button')].find(b=>b.textContent==='Save').click()"); await sl(300);
  ok('a remark can be changed', (await api('/remarks')).some(x => x.text === 'changed'));
  await a.ev("[...document.querySelectorAll('.remark')].find(x=>/changed/.test(x.innerText)).querySelectorAll('.acts button')[1].click()"); await sl(400); ok('and deleted', (await api('/remarks')).length === 1); for (const x of await api('/remarks')) await fetch(API + '/remarks/' + x.id, {method: 'DELETE'}) }
/* @relation(R-REM-1, R-REM-4, R-REM-5, R-REM-6, scope=range_end) */

/* readable */
/* @relation(R-QUA-6, scope=range_start) */
const contrast = `(()=>{const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),rgb=s=>{c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);const d=c.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255]},
  lum=x=>{const f=x.slice(0,3).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*f[0]+.7152*f[1]+.0722*f[2]},over=(t,u)=>t.slice(0,3).map((v,i)=>v*t[3]+u[i]*(1-t[3])),out=new Map(),w=document.createTreeWalker(document.body,4);
  for(let n;n=w.nextNode();){const e=n.parentElement;if(!n.data.trim()||!e.checkVisibility({opacityProperty:true,visibilityProperty:true})||e.closest('option,script,style,[disabled],:disabled')||!e.getClientRects().length)continue;
    const layers=[];let img=false;for(let x=e;x;x=x.parentElement){const s=getComputedStyle(x);if(s.backgroundImage!=='none'){img=true;break}const b=rgb(s.backgroundColor);if(b[3]>0)layers.push(b);if(b[3]===1)break}if(img)continue;
    let g=rgb(getComputedStyle(document.documentElement).getPropertyValue('--none')||'white').slice(0,3);if(!layers.length||layers.at(-1)[3]<1)g=matchMedia('(prefers-color-scheme:dark)').matches?[17,21,22]:[255,255,255];for(const l of layers.reverse())g=over(l,g);
    const s=getComputedStyle(e);let op=1;for(let x=e;x;x=x.parentElement)op*=+getComputedStyle(x).opacity;const t=rgb(s.color);t[3]*=op;const f=over(t,g),[p,q]=[lum(f),lum(g)].sort((m,n)=>n-m),r=(p+.05)/(q+.05);
    if(r<4.5)out.set(e.className+'|'+e.tagName+'|'+s.color,[+r.toFixed(2),e.tagName+'.'+e.className,n.data.trim().slice(0,30)])}return JSON.stringify([...out.values()].slice(0,8))})()`;
const poor = async name => { const l = JSON.parse(await a.ev(contrast)); ok('contrast is at least 4.5 to 1, ' + name, !l.length, l) };
await a.key('1'); await a.key('s'); await a.key('e'); await sl(200);      // starred and finished items have colours of their own
for (const dk of [0, 1]) { await a.dark(dk); for (const v of views) { await a.key('1'); await pick(v); await looks(v); await sl(200); await poor(`today, ${v}, ${dk ? 'dark' : 'light'}`) }
  for (const [n, name] of [['2', 'hot topics'], ['4', 'rooms'], ['3', 'everything'], ['5', 'saved'], ['9', 'remarks'], ['7', 'interests'], ['8', 'sources'], ['6', 'ideas'], ['0', 'posters']]) { await a.key(n); await sl(250); await poor(`${name}, ${dk ? 'dark' : 'light'}`) }
  await a.ev("document.querySelector('#more-button').click()"); await poor('more, ' + (dk ? 'dark' : 'light')); await a.ev("document.querySelector('#more-button').click()") }
await a.dark(0); await a.key('1');
/* 200 percent: a window of 1440 has 720 points then */
await a.size(720, 500); for (const v of views) { await pick(v); await looks(v); await sl(100); ok(v + ': 200 percent zoom needs no sideways scroll', await a.ev('document.documentElement.scrollWidth<=innerWidth')) } await a.size(1440, 1000);
/* the keyboard reaches everything that can be pressed */
for (const v of views) { await pick(v); await looks(v); const l = JSON.parse(await a.ev("JSON.stringify([...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&getComputedStyle(e).cursor==='pointer'&&!e.closest('a[href],button,select,input,textarea,summary,label')&&!e.closest('[data-id]')?.querySelector('button.t,.t button')).slice(0,3).map(e=>e.tagName+'.'+e.className))")); ok(v + ': no place that only a mouse can press', !l.length, l);
  const n = JSON.parse(await a.ev("JSON.stringify([...document.querySelectorAll('button,a[href],input,select,textarea')].filter(e=>e.getClientRects().length&&!(e.tabIndex<0&&e.closest('[aria-hidden=true]'))&&!(e.innerText||e.getAttribute('aria-label')||e.title||e.labels?.length||e.placeholder||e.querySelector('img[alt]:not([alt=\"\"])')||'').toString().trim()).slice(0,3).map(e=>e.outerHTML.slice(0,120)))")); ok(v + ': every button has a name', !n.length, n) }
{ await a.ev('document.activeElement.blur();scrollTo(0,0)'); const seen = new Set(); for (let n = 0; n < 25; n++) { await a.c('Input.dispatchKeyEvent', {type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9}); await a.c('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9}); seen.add(await a.ev("(()=>{const e=document.activeElement,s=getComputedStyle(e);return (e.__n??=window.__n=(window.__n||0)+1)+'|'+e.tagName+'|'+(e.innerText||e.id).slice(0,20)+'|'+(s.outlineStyle!=='none')})()")) }
  ok('Tab goes through the page', seen.size > 12, [...seen]); ok('the place of the keyboard can be seen', [...seen].filter(x => x.endsWith('false')).length === 0, [...seen].filter(x => x.endsWith('false'))) }
ok('no errors in the page', !a.errs.filter(x => !/ERR_INTERNET_DISCONNECTED/.test(x) && !/"default-src 'none'"|Fetch API cannot load http:\/\/localhost:\d+\/api\/v1\/newsroom/.test(x)).length /* the second: the simulated poster tries to reach the newsroom, and the closed frame stops it */, a.errs.slice(0, 3));
await a.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
/* @relation(R-QUA-6, scope=range_end) */
