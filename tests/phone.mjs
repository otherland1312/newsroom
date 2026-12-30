/* The page under a finger: speaking on a phone. node tests/phone.mjs <page address> <debug address> <picture folder> */
/* @relation(R-ASK-13, scope=file) */
import {opener} from './tab.mjs';
const [U, B, OUT] = process.argv.slice(2), sl = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'pass' : 'FAIL', n, v ? '' : JSON.stringify(x)) };
const a = await opener(U, B, OUT)();
await a.c('Emulation.setDeviceMetricsOverride', {width: 411, height: 729, deviceScaleFactor: 2.625, mobile: true}); await a.c('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5}); await a.ev('window.__before=true'); await a.c('Page.reload'); await a.until("!window.__before&&document.querySelector('#page [data-id]')", 15000);      // not the page from before the reload
await a.ev("document.querySelector('#chat-bubble').click()"); ok('the chat has a microphone', await a.until("document.querySelector('#chat .mic')&&!document.querySelector('#chat .mic').hidden", 5000));
await sl(500);
const touch = (type, p) => a.c('Input.dispatchTouchEvent', {type, touchPoints: p ? [{x: p[0], y: p[1]}] : []}), at = async s => JSON.parse(await a.ev(`(()=>{const b=document.querySelector('#chat ${s}').getBoundingClientRect();return JSON.stringify([b.left+b.width/2,b.top+b.height/2])})()`));
const tap = async s => { await touch('touchStart', await at(s)); await sl(60); await touch('touchEnd'); await sl(60) }, field = "document.querySelector('#chat textarea').value", note = "document.querySelector('#chat .mic-note').textContent", on = "!!document.querySelector('#chat .mic.on')";
/* a tap starts, the words come while the reader speaks, a tap ends */
await tap('.mic'); ok('a tap starts the microphone', await a.until(`${on}&&/Listening/.test(${note})`), await a.ev(note));
ok('the first words stand there while the reader speaks', await a.until(`/^word0/.test(${field})&&${on}`, 5000), await a.ev(field)); const first = await a.ev(field);
ok('more words follow', await a.until(`${field}.length>${first.length}&&${on}`, 6000), await a.ev(field)); await a.shot('phone-speaking');
await tap('.mic'); ok('the second tap ends it, and the better text stands there', await a.until(`/^I said something/.test(${field})&&!${on}`, 6000), await a.ev(field));
ok('the keyboard stays closed', await a.ev("document.activeElement!==document.querySelector('#chat textarea')"));
/* the question for the permission takes the finger away */
await a.ev(`(()=>{const x=document.querySelector('#chat textarea');x.value='';window.__g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{await new Promise(r=>setTimeout(r,900));return __g(c)}})()`);
await touch('touchStart', await at('.mic')); await sl(60); await touch('touchEnd'); await touch('touchStart', [200, 300]); await sl(600); await touch('touchCancel');
ok('it listens after the question for the permission', await a.until(`/word0/.test(${field})&&${on}`, 6000), await a.ev(note));
/* Ask in the middle of speaking */
await tap('.askrow button:last-of-type'); ok('Ask while speaking sends all words', await a.until("/I said something/.test(document.querySelector('#chat .talk').innerText)", 6000) && await a.ev(`${field}===''&&!${on}`), await a.ev(field));
/* faults stay visible */
await a.ev("navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('x','NotAllowedError')}"); await a.until("!document.querySelector('#chat .live,#chat .working')", 6000); await tap('.mic'); await sl(300);
ok('a refused microphone says what to do, and the text stays', await a.ev(`/does not allow the microphone/.test(${note})&&document.querySelector('.mic-note').classList.contains('neg')&&!${on}`), await a.ev(note)); await sl(300); await a.shot('phone-refused');
await a.ev("navigator.mediaDevices.getUserMedia=__g"); await tap('.mic'); ok('and the next try works', await a.until(`/word0/.test(${field})`, 6000)); await tap('.mic'); await a.until(`!${on}`);
ok('no faults', !a.errs.length, a.errs); await a.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
