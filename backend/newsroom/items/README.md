# Kinds and actions

What the reader can do with an item is written here, not in the program.

```
items/
  kinds/      one file for each kind: article, paper, model, video, ...
  actions/    one file for each action: open, star (Save for later), notebooklm, ...
```

**A kind** says its name, how an item of it opens (with a poster, with the chat), which actions it has and in which order, and which questions the chat suggests. With `like = "paper"` it takes everything from another kind, and the file has only the differences.

**An action** says its words, its key and what it does. There are six ways:

| `do` | What happens | The file also says |
|---|---|---|
| `link` | opens a page | `url`, and `done = true` when this counts as read |
| `copy` | copies a text | `text`, `said` |
| `mark` | sets or removes a mark | `mark`: star (saved), done (read), hidden (not for me) or more (more like this) |
| `collect` | is offered on the page Saved, not on an item: the links of the ticked items are copied at once, and the site is opened | `item`: the line for one item, `site`, `said` |
| `ask` | asks the model about the item, in the chat beside it | `question` |
| `room` | opens a deep dive about the topic | |

Texts can name parts of the item: `{url}`, `{full}` (the address with the full text), `{pdf}`, `{discussion}`, `{comments}`, `{title}`, `{author}`, `{arxiv}` (the number), `{model}` (the name on Hugging Face). `behind = true` puts the button of an open item behind "More". An action whose parts are missing is not offered for this item. `needs = ["discussion"]` asks for a part that no text names.

## Example: a new action for papers

`actions/alphaxiv.toml`:

```toml
label = "alphaXiv"
hint = "Comments of other readers, beside the paper"
do = "link"
url = "https://www.alphaxiv.org/abs/{arxiv}"
```

Then add `"alphaxiv"` to `actions` in `kinds/paper.toml`. That is all. A mistake in a file stops the start of the server with the name of the file and what is wrong, and the tests find it before that.
