/* A tab of a real browser: go to the page, press keys, click, look, take pictures. */
import {writeFileSync} from 'node:fs';
const sl = ms => new Promise(r => setTimeout(r, ms)), SLOW = +process.env.SLOW || 1;      // SLOW: wait this many times longer for something, on a small computer

export const opener = (U, B, OUT) => async function tab() {
  let t; for (let i = 0; i < 50 && !t; i++) try { t = await (await fetch(B + '/json/new?about:blank', {method: 'PUT'})).json() } catch { await sl(150) }
  const ws = new WebSocket(t.webSocketDebuggerUrl), w = {}, errs = [], hosts = new Set(); let id = 0; await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) w[m.id]?.(m);
    if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/404/.test(m.params.entry.text)) errs.push(m.params.entry.text);
    if (m.method === 'Network.requestWillBeSent' && !m.params.request.url.startsWith('data:')) hosts.add(new URL(m.params.request.url).origin);
    if (m.method === 'Page.javascriptDialogOpening') c('Page.handleJavaScriptDialog', {accept: true}) };
  const c = (method, params = {}) => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({id, method, params})) });
  const ev = async x => { const r = await c('Runtime.evaluate', {expression: x, awaitPromise: true, returnByValue: true}); if (r.error) throw Object.assign(Error(r.error.message), {between: true}); if (r.result.exceptionDetails) throw Error(x + '\n' + r.result.exceptionDetails.exception?.description); return r.result.result.value };
  const until = async (x, ms = 4000) => { for (const e = Date.now() + ms * SLOW; Date.now() < e; await sl(40)) try { if (await ev(x)) return true } catch (e) { if (!e.between) throw e } return false };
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
