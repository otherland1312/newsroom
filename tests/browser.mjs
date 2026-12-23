/* The same test for every view, in a real browser. node tests/browser.mjs <page address> <debug address> <picture folder> [view ...]
   The page must run on a test database: this test changes data. */
import {writeFileSync} from 'node:fs';
const [U, B, OUT, ...only] = process.argv.slice(2), API = U + '/api/v1', sl = ms => new Promise(r => setTimeout(r, ms));
const api = async (p, o) => (await fetch(API + p, o)).json(), J = {'Content-Type': 'application/json'};
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'pass' : 'FAIL', n, v ? '' : JSON.stringify(x)) };

async function tab() {
  let t; for (let i = 0; i < 50 && !t; i++) try { t = await (await fetch(B + '/json/new?about:blank', {method: 'PUT'})).json() } catch { await sl(150) }
  const ws = new WebSocket(t.webSocketDebuggerUrl), w = {}, errs = [], hosts = new Set(); let id = 0; await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) w[m.id]?.(m);
    if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/404/.test(m.params.entry.text)) errs.push(m.params.entry.text);
    if (m.method === 'Network.requestWillBeSent' && !m.params.request.url.startsWith('data:')) hosts.add(new URL(m.params.request.url).origin);
    if (m.method === 'Page.javascriptDialogOpening') c('Page.handleJavaScriptDialog', {accept: true}) };
  const c = (method, params = {}) => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({id, method, params})) });
  const ev = async x => { const r = await c('Runtime.evaluate', {expression: x, awaitPromise: true, returnByValue: true}); if (r.result.exceptionDetails) throw Error(x + '\n' + r.result.exceptionDetails.exception?.description); return r.result.result.value };
  const until = async (x, ms = 4000) => { for (const e = Date.now() + ms; Date.now() < e; await sl(40)) if (await ev(x)) return true; return false };
  const key = async k => { await c('Input.dispatchKeyEvent', {type: 'keyDown', key: k, text: k.length === 1 ? k : undefined}); await c('Input.dispatchKeyEvent', {type: 'keyUp', key: k}); await sl(60) };
  const click = async (x, y) => { await c('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y}); for (const type of ['mousePressed', 'mouseReleased']) await c('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); await sl(80) };
  const size = (width, height) => c('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
  const shot = async n => writeFileSync(`${OUT}/${n}.png`, Buffer.from((await c('Page.captureScreenshot')).result.data, 'base64'));
  const dark = v => c('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: v ? 'dark' : 'light'}]});
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await c(d + '.enable');
  await size(1440, 1000); await c('Page.navigate', {url: U}); await until("document.querySelector('[data-id]')");
  await ev("window.__o=[];window.open=u=>{__o.push(u)};navigator.clipboard.writeText=async t=>{window.__c=t}");
  return {c, ev, until, key, click, size, shot, dark, errs, hosts, close: () => Promise.race([c('Page.close'), sl(300)])};
}
const a = await tab(), other = await tab();
const data = await api('/newsroom'), views = JSON.parse(await a.ev("JSON.stringify([...document.querySelectorAll('#view option')].map(o=>o.value))"));
ok('views found by themselves', views.length >= 3, views);
const reset = async () => { const s = (await api('/newsroom')).state; await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: Object.fromEntries(Object.keys(s).map(k => [k, {star: false, done: false, hidden: false, queued: false, sent: false}]))})}); for (const r of await api('/remarks')) await fetch(API + '/remarks/' + r.id, {method: 'DELETE'}) };
const st = async k => (await api('/newsroom')).state[k] || {};
const pick = v => a.ev(`(()=>{const s=document.querySelector('#view');s.value='${v}';s.dispatchEvent(new Event('change'))})()`);
let sameToday;
for (const v of only.length ? only : views) {
  const T = n => v + ': ' + n;
  await reset(); await sl(200); await a.key('1'); await pick(v); ok(T('shown'), await a.until(`document.body.classList.contains('view-${v}')`)); await sl(500);
  const cur = () => a.ev("(document.querySelector('#page .cur,#page aside .det,#page .single .det')||document.querySelector('#page [data-id]')).dataset.id");
  const seen = []; for (let n = 0; n < data.today.length; n++) { seen.push(await cur()); if (n < data.today.length - 1) await a.key('j') }
  ok(T('same items for the day, same order'), JSON.stringify(seen) === JSON.stringify(data.today), seen);
  for (let n = 0; n < data.today.length; n++) await a.key('k');
  const k = await cur();
  await a.key('s'); await sl(150); ok(T('star'), (await st(k)).star);
  ok(T('other device sees it'), await other.until("document.querySelector('#page .starred')"));
  await a.key('n'); await sl(150); ok(T('collect'), (await st(k)).queued); await a.key('u'); await sl(150); ok(T('undo'), !(await st(k)).queued && (await st(k)).star);
  await a.key('e'); await sl(150); ok(T('done'), (await st(k)).done);
  await a.key('x'); await sl(150); ok(T('hide'), Object.values((await api('/newsroom')).state).some(s => s.hidden)); await a.key('u');
  const i = data.items.find(i => i.discussion && data.today.includes(i.key));
  if (i) { await a.ev('__o.length=0'); for (let n = 0; n < 12; n++) await a.key('k'); for (let n = 0; n < 12 && await cur() !== i.key; n++) await a.key('j'); await a.key('h'); ok(T('discussion'), (await a.ev('__o[0]')) === i.discussion.url, await a.ev('__o')) }
  await a.key('n'); await a.key('b'); await sl(150); ok(T('copy for NotebookLM'), /^https:/.test(await a.ev('window.__c')) && (await a.ev('__o.at(-1)')).includes('notebooklm'));
  /* a remark: click a title, nothing opens, the place is saved */
  await a.ev('scrollTo(0,0)'); await a.ev('__o.length=0'); const before = JSON.stringify((await api('/newsroom')).state);
  await a.key('r'); ok(T('note for a remark leaves the menu free'), await a.ev("document.querySelector('#hint').getBoundingClientRect().top>document.querySelector('#head').getBoundingClientRect().bottom&&document.elementFromPoint(200,20).closest('#head')!==null"));
  if (v === views[0]) await a.shot('remark-note');
  await a.ev("document.querySelector('#hint button').click()"); ok(T('remark can be cancelled'), await a.ev("!document.querySelector('#hint')&&!document.querySelector('#remark-form')"));
  await a.key('r'); const p = JSON.parse(await a.ev("(()=>{const e=document.querySelector('#page [data-id] .t,#page .det h2'),b=e.getBoundingClientRect();return JSON.stringify({x:b.left+b.width/4,y:b.top+b.height/2,t:e.innerText,k:e.closest('[data-id]').dataset.id})})()"));
  await a.click(p.x, p.y); ok(T('remark form opens, item stays closed'), await a.ev("!!document.querySelector('#remark-form')&&!document.querySelector('#story')&&!__o.length"));
  await a.c('Input.insertText', {text: 'too big'}); await a.shot(v + '-remark'); await a.ev("[...document.querySelectorAll('#remark-form button')].find(b=>b.textContent==='Save').click()"); await sl(300);
  const [r] = await api('/remarks'); ok(T('remark has its place'), r && r.text === 'too big' && r.item_key === p.k && r.place.view === v && r.place.page === 'today' && r.place.text === p.t.trim().slice(0, 160) && r.place.width === 1440 && Math.abs(r.place.x - 25) <= 1, r);
  ok(T('remark changed no item'), JSON.stringify((await api('/newsroom')).state) === before);
  await a.key('m'); await sl(100); const pin = JSON.parse(await a.ev("(()=>{const b=document.querySelector('.pin')?.getBoundingClientRect();return JSON.stringify(b?{x:b.left+b.width/2,y:b.top+b.height/2}:null)})()"));
  ok(T('mark is at the clicked place'), pin && Math.abs(pin.x - p.x) < 12 && Math.abs(pin.y - p.y) < 12, {pin, p}); await a.key('m');
  /* figures: R-FIG-3 */
  const g = data.items.find(i => data.today.includes(i.key) && i.figures.length > 1);
  if (g) { await a.ev('scrollTo(0,0)'); for (let n = 0; n < 12; n++) await a.key('k'); for (let n = 0; n < 12 && await cur() !== g.key; n++) await a.key('j'); if (v !== 'single') await a.key('d');
    ok(T('opened item shows all figures'), await a.until(`[...document.querySelectorAll('.det')].some(d=>d.dataset.id===${JSON.stringify(g.key)}&&d.querySelectorAll('.figs figure').length===${g.figures.length})`)); await sl(500); await a.shot(v + '-figures');
    await a.ev("document.querySelector('.det .figs button').click()"); ok(T('figure opens in full size'), await a.until("document.querySelector('#zoom img')?.naturalWidth>300")); await a.key('Escape'); await a.ev("document.querySelector('#zoom')?.close();document.querySelector('#story')?.close()"); await sl(100) }
  if (v === 'forms') { await a.ev("document.querySelectorAll('.f-toc button')[3].click()"); await sl(100); ok(T('contents line selects the item'), await cur() === data.today[3] || await cur() === await a.ev("document.activeElement.closest('[data-id]')?.dataset.id"), await cur()) }
  /* hot topics: R-TOP */
  await a.key('2'); ok(T('hot topics show stories'), await a.until("document.querySelectorAll('.hot-group').length===3&&document.querySelectorAll('.hot-story').length>=5", 6000), await a.ev("document.querySelector('#page').innerText.slice(0,300)"));
  await a.ev("document.querySelector('.hot-t').focus();document.querySelector('.hot-t').click()"); ok(T('story opens its headlines'), await a.ev("document.querySelectorAll('.hot-heads a[href^=http]').length>=3&&document.activeElement.classList.contains('hot-t')"));
  ok(T('hot topics fit the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.shot(v + '-hot'); await a.ev("document.querySelector('.hot-trends').scrollIntoView()"); await a.shot(v + '-hot2');
  await fetch(API + '/ask?key=topics:' + data.day, {method: 'DELETE'}); await a.ev("[...document.querySelectorAll('.ask button')].find(b=>b.textContent==='Write an overview')?.click()");
  ok(T('overview arrives'), await a.until("document.querySelector('.question')?.innerText==='What is the general drift today?'&&/Cost/.test(document.querySelector('.talk').innerText)", 8000), await a.ev("document.querySelector('.ask')?.innerText")); await a.key('1'); await sl(100);
  /* interests: R-INT */
  await a.key('8'); ok(T('interests are listed'), await a.until("document.querySelectorAll('.interest').length>=7&&/3D worlds/.test([...document.querySelectorAll('.interest input')].map(x=>x.value).join())", 5000));
  await a.ev("document.querySelector('#int-0-n').focus()"); await a.c('Input.insertText', {text: 'Test voxel ' + v}); await a.ev("document.querySelector('#int-0-w').focus()"); await a.c('Input.insertText', {text: 'voxel, zzzz*'});
  ok(T('preview shows what words find'), await a.until("/Would match \\d+ title/.test(document.querySelector('.interest.fresh .hits').innerText)", 4000), await a.ev("document.querySelector('.interest.fresh').innerText")); await a.shot(v + '-interests');
  await a.ev("document.querySelector('.interest.fresh .b.main').click()"); ok(T('interest is added'), await a.until(`[...document.querySelectorAll('.interest:not(.fresh) input')].some(x=>x.value==='Test voxel ${v}')&&document.querySelector('#int-0-n').value===''`, 5000));
  { const l = await (await fetch(API + '/interests')).json(), t = l.find(x => x.name === 'Test voxel ' + v); await a.ev(`document.querySelector('#int-${t.id}-w').value='voxel';document.querySelector('#int-${t.id}-w').dispatchEvent(new Event('input'))`); await a.ev(`document.querySelector('#int-${t.id}-w').closest('.interest').querySelector('.b.main').click()`); await sl(400);
    ok(T('interest is changed'), (await (await fetch(API + '/interests')).json()).find(x => x.id === t.id)?.words.join() === 'voxel'); await fetch(API + '/interests/' + t.id, {method: 'DELETE'}); }
  ok(T('interests fit the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100);
  /* deep dive: R-ROOM */
  await a.key('3'); ok(T('rooms are listed'), await a.until("/Agents that work/.test(document.querySelector('.rooms')?.innerText)&&!!document.querySelector('#room-name')"));
  await a.ev("document.querySelector('.room-card .t').click()"); ok(T('room shows its parts'), await a.until(v === 'single' ? "document.querySelector('.room-toc li')&&document.querySelector('#page .det')" : "document.querySelectorAll('.room-part').length===4&&document.querySelectorAll('.room-part [data-id]').length>=9"), await a.ev("document.querySelector('#page').innerText.slice(0,400)"));
  await sl(500); await a.shot(v + '-room'); ok(T('room fits the width'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); ok(T('reason of the room is shown'), await a.ev("/It explains the idea/.test(document.querySelector('#page').innerText)"));
  { const room = (await api('/rooms/' + (await api('/rooms'))[0].id)), n = room.parts.flatMap(p => p.items), k1 = await cur(); ok(T('first source is selected'), k1 === n[0], [k1, n[0]]);
    await a.key('j'); ok(T('keys go through the room'), await cur() === n[1]); await a.key('s'); await sl(200); ok(T('star in a room'), (await api('/newsroom')).state[n[1]]?.star); await a.key('u'); await sl(150);
    await fetch(API + '/ask?key=' + room.key, {method: 'DELETE'}); await a.ev("[...document.querySelectorAll('.room-top .idea')][0].click()");
    ok(T('question starts the chat about the room'), await a.until("/^Room: Agents/.test(document.querySelector('.chat-tabs .on')?.innerText)&&/check the work/.test(document.querySelector('.chat-box .question')?.innerText)&&/Cost/.test(document.querySelector('.chat-box .talk').innerText)", 8000), await a.ev("document.querySelector('.chat-box').innerText.slice(0,400)")); await a.shot(v + '-room-chat');
    await a.key('Escape'); await a.ev("document.querySelector('.room-more').scrollIntoView()"); await a.ev("document.querySelector('#room-more').focus()"); await a.c('Input.insertText', {text: 'cost'}); await a.key('Enter');
    ok(T('failed search keeps the room'), await a.until("/The last search did not work/.test(document.querySelector('.notice')?.innerText||'')&&!!document.querySelector('.room-toc li')", 15000), await a.ev("document.querySelector('#page').innerText.slice(0,300)"));
    if (v === views[0]) { await a.size(390, 844); await sl(300); await a.ev('scrollTo(0,0)'); await a.shot(v + '-room-phone'); await a.size(1440, 1000); await sl(200) }
    await a.ev("document.activeElement.blur();document.querySelector('.room-head .link').click()"); ok(T('back to all rooms'), await a.until("!!document.querySelector('.rooms')")); await a.key('1'); await sl(100); }
  /* chat window: R-ASK-8 */
  { const key = 'news:' + data.day, open_ = "document.querySelector('.chat-box').hidden===false"; await fetch(API + '/ask?key=' + key, {method: 'DELETE'});
    ok(T('chat bubble is there'), await a.ev("(()=>{const b=document.querySelector('#chat-bubble').getBoundingClientRect();return b.right<=innerWidth&&b.bottom<=innerHeight&&b.width>=44})()"));
    const at = async sel => { const r = JSON.parse(await a.ev(`JSON.stringify((()=>{const b=${sel}.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})())`)); for (const type of ['mousePressed', 'mouseReleased']) await a.c('Input.dispatchMouseEvent', {type, ...r, button: 'left', clickCount: 1}); await sl(120) };
    const spot = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await a.c('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1}); await sl(120) };
    await at("document.querySelector('#chat-bubble')"); ok(T('bubble opens the chat'), await a.ev(open_ + "&&document.activeElement.tagName==='TEXTAREA'"));
    await a.until("[...document.querySelectorAll('.chat-box .ideas button')].length>1"); await a.c('Input.insertText', {text: 'marks please'}); await a.key('Enter');
    ok(T('chat answers with links to items'), await a.until("document.querySelectorAll('.chat-box .ref').length===2&&!document.querySelector('.chat-box .working')", 8000), await a.ev("document.querySelector('.chat-box').innerText.slice(0,400)")); await a.shot(v + '-chat');
    await at("document.querySelector('.chat-box header .icon')"); ok(T('chat can be made larger'), await a.ev("document.querySelector('.chat-box').offsetWidth>700&&document.querySelector('.chat-box').getBoundingClientRect().top>=0")); await a.shot(v + '-chat-large'); await at("document.querySelector('.chat-box header .icon')");
    await a.c('Input.insertText', {text: ''}); await a.ev("document.querySelector('.chat-box textarea').focus()"); await a.c('Input.insertText', {text: 'half a thou'}); await spot(8, 400); ok(T('click on the background closes the chat'), !await a.ev(open_));
    await a.ev('document.activeElement.blur()'); await a.key('t'); ok(T('chat keeps the typed text'), await a.ev(open_ + "&&document.querySelector('.chat-box textarea').value==='half a thou'"));
    const k0 = await cur(); await a.ev("document.querySelector('.chat-box textarea').value='';document.querySelector('.chat-box .ref').click()"); await sl(250); ok(T('link opens the item'), await a.ev(`[...document.querySelectorAll('.det')].some(d=>d.dataset.id===${JSON.stringify(data.today[0])})`), k0);
    if (await a.ev("!!document.querySelector('#story')")) { await spot(6, 500); ok(T('click on the background closes the item'), await a.until("!document.querySelector('#story')")) }
    await a.ev("document.activeElement.blur()"); if (await a.ev(open_)) await a.ev("document.querySelector('.chat-box header .icon:last-child').click()"); await sl(80); await a.ev('document.activeElement.blur()'); await a.key('1'); await sl(100) }
  /* summary and questions: R-ASK */
  const q = data.items.find(i => data.today.includes(i.key) && i.kind === 'article');
  if (q) { await fetch(API + '/ask?key=' + encodeURIComponent(q.key), {method: 'DELETE'}); await a.ev('scrollTo(0,0)'); for (let n = 0; n < 12; n++) await a.key('k'); for (let n = 0; n < 12 && await cur() !== q.key; n++) await a.key('j');
    /* investigate: R-ASK-9 */
    const title = "document.querySelector('#story .story-main h2')?.innerText", sides = "(()=>{const m=document.querySelector('#story .story-main')?.getBoundingClientRect(),c=document.querySelector('#story #chat.docked .chat-box')?.getBoundingClientRect(),d=document.querySelector('#story')?.getBoundingClientRect();return !!c&&c.left>=m.right-2&&m.width>700&&c.width>=369&&c.right<=innerWidth&&d.height>innerHeight*.85&&c.height>d.height*.95})()";
    await a.ev(`(()=>{const e=document.querySelector('[data-id="'+CSS.escape(${JSON.stringify(q.key)})+'"]');[...e.querySelectorAll('button')].find(b=>/^Investigate/.test(b.innerText)).click()})()`); await sl(300);
    ok(T('Investigate shows the item large, with Claude at the side'), await a.ev(sides), await a.ev("document.querySelector('#story')?.outerHTML.slice(0,300)")); ok(T('Claude talks about this item'), await a.ev(`document.querySelector('.chat-tabs .on').innerText===${JSON.stringify(q.title)}&&${title}===${JSON.stringify(q.title)}`), await a.ev("document.querySelector('.chat-tabs').innerText")); await a.shot(v + '-investigate');
    await a.ev('document.activeElement.blur()'); const t0 = await a.ev(title); await a.key(q.key === data.today.at(-1) ? 'k' : 'j'); await sl(120); ok(T('next item: Claude goes along'), await a.ev(`${title}!==${JSON.stringify(t0)}&&document.querySelector('.chat-tabs .on').innerText===${title}`));
    await a.ev("document.querySelector('#chat.docked header .icon:last-child').click()"); await sl(60); ok(T('item stays when Claude is closed'), await a.ev("!!document.querySelector('#story:not(.with-chat)')&&!document.querySelector('#story #chat')&&document.querySelector('.chat-box').hidden"));
    await a.ev("document.querySelector('#story').close()"); await sl(80);
    if (v !== 'list' && v !== 'single') { await a.key('t'); await sl(60); const at = JSON.parse(await a.ev("(()=>{const e=document.querySelector('#page [data-id] .t');e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return JSON.stringify({x:b.left+8,y:b.top+8})})()")); await a.click(at.x, at.y); await sl(300);
      ok(T('an open chat moves to the side of an opened item'), await a.ev(sides + `&&document.querySelector('.chat-tabs .on').innerText===${title}`)); await a.ev("document.querySelector('#story').close()"); await sl(80); ok(T('and goes back'), await a.ev("!document.querySelector('#story')&&document.querySelector('body>#chat.open:not(.docked)')!==null&&document.querySelector('.chat-tabs .on').innerText==='Newsroom'")); await a.ev("document.activeElement.blur()"); await a.key('t'); await sl(60) }
    if (v === views[0]) { await a.size(390, 844); await a.ev("document.activeElement.blur()"); await a.key('a'); await sl(300); ok(T('phone: Claude is below the item'), await a.ev("(()=>{const m=document.querySelector('#story .story-main').getBoundingClientRect(),c=document.querySelector('.chat-box').getBoundingClientRect();return c.top>=m.bottom-2&&m.height>250&&c.bottom<=innerHeight+1&&c.width<=innerWidth})()")); await a.shot(v + '-investigate-phone'); await a.ev("document.querySelector('#story').close()"); await a.size(1440, 1000); await sl(150) }
    await a.ev('document.activeElement.blur();scrollTo(0,0)'); for (let n = 0; n < 12; n++) await a.key('k'); for (let n = 0; n < 12 && await cur() !== q.key; n++) await a.key('j');
    await a.key('a'); ok(T('question field is ready'), await a.until("document.activeElement?.tagName==='TEXTAREA'"));
    await a.ev("[...document.querySelectorAll('.ask button')].find(b=>b.textContent==='Summarise')?.click()"); ok(T('summary arrives'), await a.until("/In one sentence/.test(document.querySelector('.answer')?.innerText)&&/Cost/.test(document.querySelector('.talk').innerText)", 8000), await a.ev("document.querySelector('.ask')?.innerText"));
    ok(T('answer is text, not HTML'), await a.ev("document.querySelector('.answer').innerText.includes('<b>safely</b>')&&!document.querySelector('.answer b')"));
    await a.ev("document.querySelector('.cite').click()"); ok(T('quote opens'), await a.ev("document.querySelector('.proof')?.innerText.length>20"));
    await a.ev("document.querySelector('.ask textarea').focus()"); await a.c('Input.insertText', {text: 'Is it tr'}); await fetch(API + '/state', {method: 'PATCH', headers: J, body: JSON.stringify({changes: {[q.key]: {star: true}}})}); await sl(300);
    await a.c('Input.insertText', {text: 'ue?'}); ok(T('typing survives a change from another device'), await a.ev("document.activeElement.value==='Is it true?'&&!!document.querySelector('.proof')"), await a.ev("document.activeElement.value"));
    await a.shot(v + '-ask'); await a.key('Enter'); ok(T('follow-up question'), await a.until("document.querySelectorAll('.answer').length===2&&document.querySelectorAll('.question')[1].innerText==='Is it true?'&&!document.querySelector('.working')", 8000));
    /* the stage: R-ASK-10 */
    const idle = () => a.until("/Delete this conversation/.test(document.querySelector('.chat-box .ask-foot')?.innerText)", 8000), say = async t => { await idle(); await a.ev("(()=>{const e=document.querySelector('.chat-box textarea');e.value='';e.focus()})()"); await a.c('Input.insertText', {text: t}); await a.key('Enter') }, field = "document.querySelector('.chat-box textarea').value", tab = "document.querySelector('.top .chat-tabs .on')?.innerText";
    await say('Please show me');
    ok(T('Claude puts something on the stage by itself'), await a.until("!!document.querySelector('.stage')&&document.querySelector('.story-main').hidden", 8000), [a.errs, await a.ev("document.querySelector('.chat-box')?.innerText.slice(-700)")]); await idle();
    ok(T('two things are on the stage'), await a.until("document.querySelectorAll('.stage .top .chat-tabs button').length===3&&document.querySelectorAll('.answer .shown').length===2"), await a.ev("document.querySelector('.stage .top')?.innerText")); ok(T('no code in the answer'), await a.ev("!/<|script/.test([...document.querySelectorAll('.answer')].at(-1).innerText)"));
    await a.ev("[...document.querySelectorAll('.answer .shown')][0].click()"); await a.until('/closed|OPEN/.test(' + field + ')', 8000); const got = await a.ev(field); ok(T('the frame is closed: no newsroom, no internet, no page'), ['api closed', 'web closed', 'page closed', 'store closed', 'three OPEN'].every(x => got.includes(x)), got); await sl(300); await a.shot(v + '-stage');
    await a.ev("(()=>{const e=document.querySelector('.chat-box textarea');e.value=''})()"); await a.ev("[...document.querySelectorAll('.stage-foot button')].find(b=>/what I see/.test(b.innerText)).click()"); ok(T('reader shows the drawing to Claude'), await a.until("document.querySelectorAll('.things li').length===1&&document.querySelector('.things img')?.naturalWidth>100", 5000), await a.ev("document.querySelector('.things')?.outerHTML.slice(0,200)"));
    await a.ev("[...document.querySelectorAll('.top .chat-tabs button')].find(b=>b.innerText==='From the source').click()"); await sl(300);
    if (await a.until("document.querySelector('.stage-pic img')?.naturalWidth>50", 3000)) { const r = JSON.parse(await a.ev("(()=>{const b=document.querySelector('.stage-pic img').getBoundingClientRect();return JSON.stringify({x:b.left,y:b.top,w:b.width,h:Math.min(b.height,500)})})()")), m = (type, fx, fy) => a.c('Input.dispatchMouseEvent', {type, x: r.x + r.w * fx, y: r.y + r.h * fy, button: 'left', buttons: 1, clickCount: 1});
      await m('mousePressed', .2, .2); await m('mouseMoved', .4, .4); await m('mouseMoved', .6, .6); await a.shot(v + '-mark'); await m('mouseReleased', .6, .6); ok(T('reader marks a part of a figure'), await a.until("document.querySelectorAll('.things li').length===2&&/marked part/.test(document.querySelectorAll('.things li')[1].title)")) }
    await a.ev("[...document.querySelectorAll('.top .chat-tabs button')][0].click()"); await sl(80); await a.ev("(()=>{const e=document.querySelector('#story .det h2'),r=document.createRange();r.selectNodeContents(e);getSelection().removeAllRanges();getSelection().addRange(r)})()"); ok(T('passage can be shown'), await a.until("document.querySelector('#pass')?.hidden===false")); const had = await a.ev("document.querySelectorAll('.things li').length");
    await a.ev("document.querySelector('#pass').click()"); ok(T('passage is next to the question'), await a.ev(`document.querySelectorAll('.things li').length===${had + 1}&&document.querySelector('.things li:last-child span').innerText.length>3`)); await a.shot(v + '-things'); await say('What is this?');
    await idle(); ok(T('things stay with the question'), await a.until("[...document.querySelectorAll('.chat-box .question')].at(-1).querySelectorAll('img').length>=1&&document.querySelector('.things').hidden&&[...document.querySelectorAll('.chat-box .question')].at(-1).querySelector('img').naturalWidth>50", 8000), await a.ev("[...document.querySelectorAll('.chat-box .question')].at(-1)?.outerHTML.slice(0,300)"));
    if (await a.ev("[...document.querySelectorAll('#story .det a')].some(x=>/ycombinator/.test(x.href))")) {
      await say('Put the discussion on the stage'); ok(T('discussion is on the stage'), await a.until("document.querySelectorAll('.stage-talk .hn').length===14&&document.querySelector('.stage .on').innerText==='Hacker News: bob'", 8000), await a.ev("document.querySelector('.stage')?.innerText.slice(0,300)")); await sl(150);
      ok(T('it opens at the person'), await a.ev("(()=>{const b=document.querySelector('.hn.meant'),x=b.getBoundingClientRect(),y=document.querySelector('.stage-talk').getBoundingClientRect();return b.dataset.by==='bob'&&x.top>=y.top&&x.top<y.bottom})()"));
      ok(T('comments are only text, with links'), await a.ev("(()=>{const b=document.querySelector('.hn.meant');return b.querySelector('p').innerText.startsWith('<b>No</b>')&&b.querySelector('a').href==='https://example.org/proof'&&b.querySelector('pre').innerText.includes('\\n  b')})()")); await a.shot(v + '-talk');
      await a.ev("document.querySelector('.hn.meant').parentElement.querySelector('summary').click()"); ok(T('a thread folds'), await a.ev("!document.querySelector('.hn.meant').parentElement.open"));
      await a.ev("(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.hn p'));getSelection().removeAllRanges();getSelection().addRange(r)})()"); ok(T('a comment can be shown to Claude'), await a.until("document.querySelector('#pass')?.hidden===false")); await a.ev("getSelection().removeAllRanges()") } else console.log('note: the item has no discussion');
    await say('Please look it up'); await idle(); ok(T('page from the web is a link'), await a.ev("(()=>{const w=[...document.querySelectorAll('.chat-box .answer')].at(-1),l=w.querySelector('a');w.querySelector('.cite').click();return l.innerText==='good.org'&&l.href==='https://www.good.org/a'&&w.querySelector('.proof a').innerText==='Good page'})()"), await a.ev("[...document.querySelectorAll('.chat-box .answer')].at(-1).outerHTML"));
    await say('Something broken'); ok(T('fault of a drawing is told'), await a.until("/does not work/.test(document.querySelector('.stage-foot.neg')?.innerText||'')&&/repair/.test(document.querySelector('.stage-foot.neg button').innerText)", 8000));
    ok(T('stage fits the window'), await a.ev("(()=>{const s=document.querySelector('.stage').getBoundingClientRect(),d=document.querySelector('#story').getBoundingClientRect(),c=document.querySelector('.chat-box').getBoundingClientRect();return s.bottom<=d.bottom+1&&s.right<=c.left+2&&document.documentElement.scrollWidth<=innerWidth})()"));
    await a.ev("document.activeElement.blur();document.querySelector('#story').close();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}))"); await sl(200);
    ok(T('closed and opened again at once'), await a.ev("document.querySelectorAll('#story').length===1&&document.querySelector('#story').open&&!!document.querySelector('#story .chat-box')"));
    await a.ev("document.activeElement.blur();document.querySelector('#story')?.close()"); await sl(100) }
  const whole = await a.ev("[...document.querySelectorAll('#page img.fig:not(.film)')].every(e=>getComputedStyle(e).objectFit==='contain')"); ok(T('diagrams are not cropped'), whole);
  await a.key('4'); await sl(100); ok(T('everything'), await a.ev("!!document.querySelector('#page [data-id]')"));
  for (const [n, name] of [[1, 'today'], [3, 'rooms'], [4, 'all'], [7, 'remarks'], [8, 'interests'], [9, 'sources']]) { await a.key(String(n)); await sl(n >= 8 || n === 3 ? 250 : 80);
    for (const wd of [1920, 1440, 820, 390, 320]) { await a.size(wd, 900); await sl(70); const over = await a.ev("(()=>{const l=[...document.querySelectorAll('nav button,.tools>*,.brand')].filter(e=>e.offsetWidth).map(e=>[e.innerText.slice(0,12),e.getBoundingClientRect(),e.scrollWidth-e.clientWidth]);return l.flatMap(([n,b,o],i)=>[...(o>1&&n?[n+' cut']:[]),...l.slice(i+1).filter(([,c])=>b.left<c.right-1&&c.left<b.right-1&&b.top<c.bottom-1&&c.top<b.bottom-1).map(([m])=>n+' over '+m)])})()");
      if (over.length) ok(T(`header parts do not overlap, ${name} ${wd}`), false, over);
      if (await a.ev('document.documentElement.scrollWidth>innerWidth')) ok(T(`no sideways scroll, ${name} ${wd}`), false, await a.ev("[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,3).map(e=>e.className||e.tagName)")) } }
  for (const [wd, dk] of [[1440, 0], [390, 1]]) { await a.size(wd, wd > 500 ? 1000 : 844); await a.dark(dk); await a.key('1'); await sl(700); await a.shot(`${v}-${wd}${dk ? '-dark' : ''}`); if (dk) { await a.key('2'); await sl(300); ok(T('hot topics fit a phone'), await a.ev("document.documentElement.scrollWidth<=innerWidth")); await a.shot(v + '-hot-phone'); await a.key('1'); await a.key('t'); await sl(400); ok(T('chat fills a phone'), await a.ev("document.querySelector('.chat-box').offsetWidth===document.documentElement.clientWidth&&document.querySelector('.chat-box textarea').getBoundingClientRect().bottom<=innerHeight")); await a.shot(v + '-chat-phone'); await a.ev("document.querySelector('.chat-box header .icon:last-child').click()") } }
  if (v === views[0]) { await a.size(1440, 1000); await a.dark(0); for (const [n, x] of [[7, 'remarks'], [9, 'sources']]) { await a.key(String(n)); await sl(300); await a.shot(x) } }
  await a.size(1440, 1000); await a.dark(0); await a.key('1');
}
await a.ev("document.querySelector('#foot button').click()"); ok('change log with this version', await a.until("document.querySelector('dialog .pre')?.innerText.startsWith('"+data.version+"')")); await a.ev("document.querySelector('dialog').close()"); await sl(80);
await a.key('/'); await a.c('Input.insertText', {text: 'benchmark'}); ok('search', await a.until("/^[1-9]/.test(document.querySelector('.intro p').innerText)&&document.activeElement.id==='q'"));
await a.ev('document.activeElement.blur()'); await a.key('8'); await a.until("document.querySelector('.interest.fresh')"); await a.ev("[...document.querySelectorAll('.notice .link')].find(b=>/list again/.test(b.textContent)).click()"); ok('list of today is chosen again', await a.until("/chosen again/.test(document.querySelector('#toast').innerText)", 5000), await a.ev("document.querySelector('#toast').innerText"));
ok('only its own server', [...a.hosts].every(x => x === new URL(U).origin), [...a.hosts]); { const errs = a.errs.filter(x => !/Content Security Policy|nothing is not defined|example\.org/.test(x));      // the drawings of the test do forbidden things on purpose
  ok('no errors in the page', !errs.length, errs.slice(0, 3)) };
await reset(); await a.close(); await other.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
