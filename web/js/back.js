/* @relation(R-READ-2, scope=file) */
/* The back button and the back gesture (R-READ-2): each thing that opens above the page is one step in the history of the browser.
   A step is made at the moment something opens, by the tap that opens it: browsers skip steps that a page makes without a tap. */
const steps = () => history.state?.steps || 0;
let layers = () => [], waiting = 0, planned = false;      // waiting: we go back ourselves, because something was closed on the page

function match() {
  planned = false; if (waiting) return;
  const want = layers().length, have = steps();
  if (want > have) { if (!have) history.scrollRestoration = 'manual'; for (let n = have + 1; n <= want; n++) history.pushState({steps: n}, '') }
  else if (want < have) { waiting = setTimeout(() => { waiting = 0; match() }, 400); history.go(want - have) }
}
const soon = () => { if (!planned) { planned = true; queueMicrotask(match) } };
addEventListener('popstate', () => {
  if (waiting) { clearTimeout(waiting); waiting = 0 }
  else for (let l = layers(), n = l.length; n > steps(); n--) l[n - 1]();
  if (!steps()) setTimeout(() => { if (!steps()) history.scrollRestoration = 'auto' });
  soon();
});
/* open(): what is open now, the lowest first, each as the function that closes it. */
export function setUpBack(open) {
  layers = open;
  const o = new MutationObserver(soon); o.observe(document.body, {childList: true, attributes: true, attributeFilter: ['class']}); o.observe(document.querySelector('#chat'), {attributes: true, attributeFilter: ['class']});
  soon();
}
