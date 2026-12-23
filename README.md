# Newsroom

**A private front page for one reader. At most ten picks a day, from papers, articles, Substacks, videos, models and Hacker News, chosen by rules you can read.**

<p align="center">
<img src="docs/img/today-tiles.webp" width="900" alt="The page Today in the look Colour: a yellow lead tile with a chart, a pink video tile with a voxel castle, and a row of coloured squares that shows ten picks.">
</p>

<sub>All screenshots show the demo. Its titles, outlets, numbers and pictures are invented, and its Claude answers were written as examples. Start it yourself with one command: `demo/run.sh`.</sub>

## The problem

If you want to keep up with a fast field such as AI, finding things to read is easy. Choosing is hard, and so is stopping. New papers, posts, videos and models come out every day, on many different sites. Most of them do not matter to you, and the loudest ones are often not the best.

- **Too many places.** arXiv, Hugging Face, Hacker News, Substack, YouTube, blogs and newsletters each have their own page, and the same story shows up in several of them.
- **No end.** A feed always has one more item. You never know if you have seen what matters.
- **Hidden choices.** A feed decides what you see and does not tell you why. Often it rewards clicks, not quality.
- **Titles say little.** You open ten tabs to find the two that are worth your time.
- **News is not knowledge.** A daily feed shows what is new. It does not help you to understand a topic from the beginning.
- **Summaries are hard to trust.** A model can sound sure and be wrong, and you cannot see where a claim comes from.

## The idea

Newsroom is a daily paper that you own, for one reader.

- **One page for all sources.** The same story from several places becomes one item, with a link to the discussion.
- **A list that ends.** At most ten picks a day. When you are done, you are done.
- **Rules you can read and change.** Each pick says why it is there. You set your interests in plain words.
- **See before you open.** Each item shows its key figure and the source's own words, where there are any.
- **Rooms for depth.** Name a topic and get the best sources of any age, in a good reading order.
- **Answers you can check.** Claude works only when you ask. It links to the items it names, and shows quotes when it has read the source.
- **Yours.** It runs on your own small server. No ads, no tracking.

It is for people who follow a field closely and want to spend their time on reading, not on searching.

## What it does

| | |
|---|---|
| **Today** | At most ten items, fixed once a day. Each one says why it was picked. Nothing is added later, so you can finish. |
| **Figures first** | It finds the diagram in the article, or cuts the figure out of the paper's PDF. |
| **Investigate** | One click makes an item large, with all its figures and its text, and puts Claude at its side. Claude knows the item, reads the whole source and answers. Small numbers open the exact quote. When the source is not enough, it searches the web and links what it finds. |
| **The stage** | Claude and you show each other things. Claude can put a figure, a page of the paper or the Hacker News discussion on the large side, or make something: a chart, a comparison, a small simulation, a 3D scene. You can show Claude a passage, a marked part of a figure, or a picture of your own. What Claude makes runs in a closed frame, without internet and without access to your newsroom. |
| **Microphone** | Hold the space bar and speak, or use the button. Your own server turns the speech into text (Whisper), so it goes to nobody else. |
| **Chat** | A bubble on each page. Ask about the day or a whole topic. Open an item, and the chat moves to its side. |
| **Hot topics** | What many outlets in many countries write about at the same time, and for how many days. |
| **Deep dive rooms** | Name a topic. You get the best articles and papers of any age, in reading order, with a reason for each. |
| **Interests** | Write plain words. You see at once which titles they match. |
| **Remarks** | Click a place on the page and write what should be better. |
| **NotebookLM list** | Collect links during the day, copy them all at once. |

### A room for a topic

<p align="center">
<img src="docs/img/room.webp" width="900" alt="A deep dive room about procedural worlds: a short introduction, what is not covered, questions to ask, and four parts with sources in reading order.">
</p>

The chat knows all sources of the room and has read the most important ones in full. It says where a claim comes from, and what is its own view.

<p align="center">
<img src="docs/img/room-chat.webp" width="900" alt="The chat window over the room. An answer about castle walls names two sources and shows a quote from page 3 of a paper.">
</p>

### Investigate one item

<p align="center">
<img src="docs/img/item.webp" width="900" alt="One paper, large, with its diagram. At its side Claude has summarised it and shows a quote from page 1.">
</p>

### Show each other things

<p align="center">
<img src="docs/img/stage.webp" width="900" alt="The stage shows an island in 3D with a slider for the drops of rain. At the side, the reader asked to see how it works, and Claude says what to try.">
</p>

### The general drift

<p align="center">
<img src="docs/img/hot.webp" width="900" alt="Hot topics in three columns: world, economy, AI and tech. Each story shows how many outlets and countries carry it and small bars for the last days.">
</p>

### Six looks, one set of data

| Fitted | Own forms | Newspaper |
|---|---|---|
| ![Large headlines that fill the width of the page](docs/img/today-fit.webp) | ![A yellow table of contents, then a different shape for each kind of item](docs/img/today-forms.webp) | ![A classic newspaper page with a lead story](docs/img/today-newspaper.webp) |
| **List** | **One at a time** | **Dark** (all looks) |
| ![A plain list with details at the side](docs/img/today-list.webp) | ![One item in the middle of the page](docs/img/today-single.webp) | ![The newspaper look at night](docs/img/dark.webp) |

The sixth look, Colour, is at the top of this page.

### On the phone

<p align="center">
<img src="docs/img/phone-today.webp" width="260" alt="Today on a phone">
<img src="docs/img/phone-chat.webp" width="260" alt="The chat on a phone">
<img src="docs/img/phone-room.webp" width="260" alt="A deep dive room on a phone, dark">
</p>

## How it works

<p align="center">
<img src="docs/img/how-it-works.svg" width="900" alt="Sources are fetched into PostgreSQL. Fixed rules choose at most ten items a day. Six looks show the same data to the reader. Claude works only when the reader asks, reads the sources and answers with quotes. The reader sets the interests that the rules use.">
</p>

Colours: blue = AI, amber = human, green = automatic step, plain = code and data.

- **Rules choose, not a model.** Points for the source, the topic, other readers, the age and your own stars. They are in [`rules.json`](backend/config/rules.json).
- **Background and views are separate.** The [background](backend/newsroom) does not know how things look. A new file in [`web/views`](web/views) is a new look.
- **Each kind of source is one file** in [`sources`](backend/newsroom/sources).
- **PostgreSQL does real work:** full text search, JSONB, migrations in both directions, and LISTEN/NOTIFY to keep your devices in step.
- **Requirements first.** 101 of them, each with a way to check it, in [StrictDoc](docs/requirements/newsroom.sdoc).

## Try it

You need Docker and [uv](https://docs.astral.sh/uv/).

```sh
demo/run.sh                 # then open http://localhost:8780
demo/run.sh my-token-file   # the same, and new questions to Claude work
```

The demo runs in a throwaway database and fetches no news. The token file holds one line: a token from `claude setup-token`, or an API key.

## Run it for yourself

It runs in Docker Compose on a small server that is always on. [Tailscale](https://tailscale.com) Serve is the only door: no open port, and only your own login gets in.

1. Write the SSH name of your server into `deploy/server.local`.
2. On the server, make the folder `~/ways/newsroom` and put `private.env` there. Start from [`private.env.example`](deploy/private.env.example).
3. On the server, run `tailscale serve --bg 8770`.
4. Here, run `deploy/deploy.sh`.

| What | Command |
|---|---|
| Update: tests, backup, new version. Goes back by itself if it does not start | `deploy/deploy.sh` |
| Go back one version | `deploy/deploy.sh back` |
| Connect Claude, with a token of your plan or an API key | on the server: `./server.sh claude` |
| Connect a mailbox for newsletters, read only | on the server: `./server.sh inbox` |
| Restore the last backup into a test database and compare | on the server: `./server.sh restore-test` |
| State | on the server: `./server.sh status` |

Choose your own sources in [`sources.json`](backend/config/sources.json), and your interests on the page.

## Privacy

- Pictures go through your server, so the sources do not see you.
- Passwords and tokens stay in files on your server. They are not in the database, the backups or the logs.
- When you ask Claude, the question and the texts it needs go to Anthropic. Without a token, nothing goes there.
- To build a room, your topic goes to the libraries as search words.
- When Claude searches the web, its search words go to the search service of Anthropic. You see them while it searches.

## Limits

- One reader. There are no accounts for several people.
- Hot topics counts words in headlines. It works best in English and can join two stories that share names.
- Claude can be wrong. The quotes help you check, they do not prove the answer.
- Web search for rooms needs the token of a Claude plan. With an API key, a room uses only the libraries.
- NotebookLM gets the links by copy and paste. Sign-in to Google and an Android app are planned, not built.

## Tests

```sh
tests/all.sh
```

75 tests of the background, and about 60 checks in a real browser for each of the six looks. The first run fetches real items from the internet, later runs use the stored ones. The browser checks need a headless Chromium and Node.

## How it was made

The PI set the goals, decided and tested. AI agents (Claude Code) wrote the code, the requirements and this page.

Licence: [MIT](LICENSE). The fonts have their own open licence (OFL), next to the files in [`web/fonts`](web/fonts).
