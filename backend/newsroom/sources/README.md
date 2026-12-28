# How to add a source

**A blog, a Substack or a YouTube channel needs no code.** Open "More", then "Sources", paste the address and press "Add". The newsroom finds the feed by itself. There you can also give a source more or less weight, or turn it off.

**A new kind of source is one file in this folder.** The newsroom finds it at the next start. This is a complete one, for the site Lobsters:

```python
"""Lobsters: the stories that its readers vote for."""
import json

from .. import web_get
from ..text import day

KINDS = ("lobsters",)
SOURCES = [{"id": "lobsters", "name": "Lobsters", "kind": "lobsters", "tier": 2, "url": "https://lobste.rs/hottest.json", "site": "https://lobste.rs/"}]


def fetch(source, rules):
    return [{"title": s["title"], "url": s["url"] or s["short_id_url"], "published": day(s["created_at"]), "author": s["submitter_user"],
             "body": s["description_plain"], "data": {"votes": s["score"], "comments": s["comment_count"], "discussion": s["short_id_url"]}}
            for s in json.loads(web_get.get(source["url"]))]
```

Save it as `lobsters.py`. That is all: its items are fetched, joined with the same story from other places, get points, and stand in every look. A test runs exactly this text, so it stays correct.

## What the parts mean

- `KINDS`: the kinds of source that this file serves. One file can serve several.
- `SOURCES`: optional. Sources that are added once, when they are not there yet. `tier` is the weight: 1 top, 2 followed, 3 open to anybody.
- `fetch(source, rules)`: gets one source and returns its items. `source` has the fields above, and `config` for settings of your own.

An item needs `title`, `url` and `published` (YYYY-MM-DD). It can have:

| Field | What for |
|---|---|
| `author`, `body` | Shown with the item. The words of the body count for your interests. |
| `image_url` | The picture of the tile. |
| `data` | Anything special. `votes` decides between items with the same points. `discussion` (an address) and `comments` (a number) go together and make the button "Discussion". `words` is the length of the text. |
| `key` | When the address is not enough to recognise the item. |
| `weak` | `True` for an item that counts only when another source has it too. |

## Good to know

- **Use `web_get.get`.** It refuses private addresses, and limits size and time.
- **When something fails, raise an error.** The other sources go on. The page Sources shows the error, and the last good items stay.
- **Places in the list of the day.** A new kind competes for the places that others leave free. To give it places of its own, add it to `slots` in [`rules.json`](../../config/rules.json). `max_age` there says how many days old its items can be, otherwise 14.
- **Only take what the site allows.** Prefer a feed or a public interface to reading pages.
