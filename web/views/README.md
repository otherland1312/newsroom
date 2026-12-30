# How to write a view

A view shows items. It does not fetch, choose or store anything. One file `views/<id>.js` and one `css/<id>.css`. The shell finds it by itself.

```js
export const view = {id, name, order, version, css: '/css/<id>.css',
  detail: 'dialog',                         // where an opened item is shown: 'side', 'dialog' or 'none' (the view shows it itself)
  sections: [['Papers', ['hf', 'arxiv'], 8]],   // optional: extra items under the list of the day: name, kinds, how many
  today(items, ctx) { },                    // the page Today: returns DOM nodes (nested lists are fine)
  items(items, ctx) { },                    // any other list (Everything, Saved: called once for each part)
  after(root, ctx) { }};                    // optional: called after each drawing and on resize, to measure and fit
```

- **ctx:** `current` (key of the selected item), `title` (the date in words), `summary` (nodes: "10 picks from 779 items. 8 not read yet.", and the control for the number a day. Place it as it is, not as text), `notice` and `end` (nodes to place, may be null), `sections` ([{name, kinds, items}]), `show(item)` opens the item, `select(item)` only makes it the current one, `act(name, item)` with star (save), more, done, hide, `seeAll(kinds)`.
- **Items:** see `GET /api/v1/newsroom`. State of an item: `S(key)` from `js/store.js` ({star, done, hidden, sent, more}). `isSaved(item)` says if it is saved.
- **Parts to use:** `js/parts.js` (`h`, `btn`, `actions`, `picture`, `itemBox`) and `js/words.js` (words for kinds, reasons, dates).
- **Rules:** each item sits in an element with `data-id="<key>"`, made with `itemBox`, so that keys, remarks, focus and state classes (cur, done, starred) work. The title is a `.t` button that calls `ctx.show`. All outside text goes in as text. No inline `style` attribute (forbidden by the security policy), use `el.style.setProperty`. All CSS rules start with `.view-<id>`.
- The whole page is drawn again after each change, so `today`, `items` and `after` must be fast and must not flicker.
