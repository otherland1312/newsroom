/* Pictures of the demo for the README. node demo/shots.mjs <page> <debug address> <folder>
   In the README, today-*, dark, phone-today and poster show a real day, 29 December 2026: do not replace them with pictures of the demo by accident. */
import {writeFileSync} from 'node:fs';
const [U, B, OUT] = process.argv.slice(2), sl = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i = 0; i < 60 && !t; i++) try { t = await (await fetch(B + '/json/new?about:blank', {method: 'PUT'})).json() } catch { await sl(150) }
const ws = new WebSocket(t.webSocketDebuggerUrl), w = {}; let id = 0; await new Promise(r => ws.onopen = r);
ws.onmessage = e => { const m = JSON.parse(e.data); w[m.id]?.(m.result) };
const c = (method, params = {}) => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({id, method, params})) });
const ev = async x => { const r = await c('Runtime.evaluate', {expression: x, awaitPromise: true, returnByValue: true}); if (r.exceptionDetails) throw Error(x + '\n' + r.exceptionDetails.exception?.description); return r.result.value };
const until = async x => { for (let n = 0; n < 80; n++, await sl(60)) if (await ev(x)) return; throw Error('never: ' + x) };
const key = async k => { await c('Input.dispatchKeyEvent', {type: 'keyDown', key: k, text: k.length === 1 ? k : undefined}); await c('Input.dispatchKeyEvent', {type: 'keyUp', key: k}); await sl(150) };
const size = (width, height, s = 1.5) => c('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: s, mobile: false});
const dark = v => c('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: v ? 'dark' : 'light'}]});
const shot = async n => { await ev("Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.complete||new Promise(r=>i.onload=i.onerror=r)))"); await ev('document.fonts.ready.then(()=>1)'); await sl(500); writeFileSync(`${OUT}/${n}.png`, Buffer.from((await c('Page.captureScreenshot')).data, 'base64')) };
const view = async v => { await ev(`(()=>{const s=document.querySelector('#view');s.value='${v}';s.dispatchEvent(new Event('change'))})()`); await until(`document.body.classList.contains('view-${v}')`); await sl(300) };
const click = s => ev(`document.querySelector(${JSON.stringify(s)}).click()`), blur = () => ev('document.activeElement.blur();scrollTo(0,0)');
for (const d of ['Page', 'Runtime']) await c(d + '.enable');
await size(1360, 900); await dark(false); await c('Page.navigate', {url: U}); await until("document.querySelector('[data-id]')");
await ev("localStorage.setItem('autoposter','off')");
for (const v of ['tiles', 'fit', 'forms', 'newspaper', 'list', 'single']) { await view(v); await key('1'); await blur(); await shot('today-' + v) }
await view('newspaper'); await dark(true); await sl(300); await blur(); await shot('dark'); await dark(false);
await view('tiles'); await key('4'); await until("document.querySelector('.room-card .t')"); await click('.room-card .t'); await until("document.querySelectorAll('.room-part').length>3"); await size(1360, 1000); await blur(); await shot('room');
await key('t'); await until("document.querySelector('.chat-box .cite')"); await ev("document.querySelector('.chat-box .cite').click()"); await ev("document.activeElement.blur();document.querySelector('#part-1').scrollIntoView()"); await sl(400); await ev("document.querySelector('.chat-box .talk').scrollTop=0"); await shot('room-chat'); await key('t');
await size(1360, 900); await key('2'); await until("document.querySelectorAll('.hot-story').length>5"); await click('.hot-t'); await blur(); await shot('hot');
await key('7'); await until("document.querySelectorAll('.interest').length>5"); await blur(); await shot('interests');
await key('1'); await view('newspaper'); await ev("[...document.querySelectorAll('#page button')].filter(b=>/^Investigate/.test(b.textContent))[2].click()"); await until("document.querySelector('#story .cite')"); await ev("document.querySelector('#story .cite').click();document.activeElement.blur();scrollTo(0,0)"); await shot('item'); await ev("document.querySelector('#story').close()");
await c('Emulation.setDeviceMetricsOverride', {width: 1360, height: 900, deviceScaleFactor: 1.5, mobile: false}); await ev("(()=>{const e=document.querySelector('#page [data-id$=\"/rivers\"]');[...e.querySelectorAll('button')].find(b=>/^Investigate/.test(b.textContent)).click()})()"); await until("document.querySelector('.answer .shown')"); await ev("document.querySelector('.answer .shown').click()"); await until("document.querySelector('.stage iframe')"); await sl(3500); await blur(); await ev("document.querySelector('.chat-box .talk').scrollTop=0"); await shot('stage'); await ev("document.querySelector('#story').close()");
await size(390, 844, 2); await view('tiles'); await blur(); await shot('phone-today'); await key('t'); await until("document.querySelector('.chat-box .ref')"); await blur(); await ev("document.querySelector('.chat-box .talk').scrollTop=0"); await shot('phone-chat');
await key('Escape'); await ev("document.querySelector('.chat-box header .icon:last-child')?.click()"); await key('4'); await until("document.querySelector('.room-card .t')"); await click('.room-card .t'); await until("document.querySelectorAll('.room-part').length>3"); await blur(); await dark(true); await shot('phone-room');
process.exit(0);
