# Newsroom

**A private front page for one reader. A short list every day, from papers, articles, Substacks, videos, models and Hacker News, chosen by rules you can read. Every source can be changed, and Claude helps when you want to go deeper.**

[![Tests](../../actions/workflows/tests.yml/badge.svg)](../../actions/workflows/tests.yml)
[![Release](https://img.shields.io/github/v/release/otherland223/newsroom)](../../releases)
[![Requirements](../../actions/workflows/requirements.yml/badge.svg)](https://otherland223.github.io/newsroom/requirements/)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

<p align="center">
<img src="docs/img/today-tiles.webp" width="900" alt="The page Today in the look Colour, on 29 December 2026: an orange lead tile, Claymation with Three.js, with a breakfast made of clay, a blue tile with a paper about AI agents, and a row of coloured squares that shows the 15 picks.">
</p>

<sub>A real day: 29 December 2026, with [Claymation with Three.js](https://github.com/fournarin/claymation) from Hacker News in the lead. The pictures of the page Today and of the poster show this day, and what they show belongs to its authors. All other screenshots show the demo: its titles, outlets, numbers and pictures are invented, and its Claude answers were written as examples. Start the demo yourself with one command: `demo/run.sh`.</sub>

- **Yours:** open source (MIT), on your own small server, for one reader. No ads, no tracking.
- **Modular:** sources, interests, rules, looks and the language model can each be changed without touching the rest.
- **Your amount:** you decide how many picks you want to see a day, from 5 to 40. Each one says why it is there.
- **Deep dives:** name a topic and get a room for it: the best articles and papers of any age, explanations between them, and charts of current data that belong to the topic. It stays, apart from the news of the day.
- **Checkable:** no model decides what you see. Claude, or another model, is optional. Claude shows where its claims come from.

[Try it](#try-it) · [The problem](#the-problem) · [The idea](#the-idea) · [Make it yours](#make-it-yours) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Run it](#run-it-for-yourself) · [Privacy](#privacy) · [Limits](#limits)

## Try it

You need Docker and [uv](https://docs.astral.sh/uv/).

```sh
git clone https://github.com/otherland223/newsroom && cd newsroom
demo/run.sh      # then open http://localhost:8780
```

The demo has invented items, runs in a throwaway database and fetches no news. To ask Claude new questions in it, give it a file with one line, a token from `claude setup-token` or an API key: `demo/run.sh my-token-file`.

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
- **As much as you want.** You set how many picks you want a day, and can change it at any time. On a quiet day there are fewer. Everything else that was found is one click away, on the page Everything.
- **Rules you can read and change.** Each pick says why it is there. You set your interests, and the words to leave out, in plain words.
- **See before you open.** Each item shows its key figure and the source's own words, where there are any.
- **Deep dives beside the news.** The daily page shows what is new. A [deep dive](#deep-dives-a-room-for-a-topic) helps you to understand a topic from the beginning: the best sources of any age, each with a reason, and things to see and to try. There is no fixed form: a room about a share begins with its price, a room about bread with the starter. You come back to it when you like, and ask Claude about all of its sources.
- **Answers you can check.** Claude does not choose your list. It links to the items it names, and shows quotes when it has read the source.
- **Yours.** It runs on your own small server. No ads, no tracking.

### Why not an RSS reader?

An RSS reader shows everything from the sites you follow, newest first. You still have to choose. Newsroom also looks at places you do not follow, puts the same story together, gives points by rules you can see, and shows you as many of the best as you want. If you want to see every post of a few sites, an RSS reader is simpler and better.

Whether its picks are better than a plain list of the most voted items has not been measured yet.

## Make it yours

The newsroom is made of parts that do not know each other. You can change one and leave the rest.

| What you want | How | Code? |
|---|---|---|
| Follow a blog, a Substack or a YouTube channel | Paste its address on the page Sources. The feed is found for you. | No |
| Give a source more weight, or turn it off | On the page Sources | No |
| Follow a newsletter that comes by mail | Connect a mailbox, read only, and choose the senders | No |
| Change your topics, the words to leave out, and the number of picks | On the page Interests, in plain words | No |
| Change how points are given and how the picks are shared between kinds | [`rules.json`](backend/config/rules.json) | A text file |
| Change which outlets count for Hot topics | [`topics.json`](backend/config/topics.json) | A text file |
| Add a new kind of source, for example another forum or a library | One Python file. [This guide](backend/newsroom/sources/README.md) has a complete example of about ten lines. | One file |
| Use another language model than Claude, also one on your own computer | `./server.sh model` on the server asks for its address. [This guide](backend/newsroom/llm/README.md) says what then is different. | No |
| Connect a kind of model that is not there yet | One Python file. The same guide has an example. | One file |
| Change what you can do with a paper, an article or a model, or add an action, for example for another reading tool | One small text file for each kind and each action. [This guide](backend/newsroom/items/README.md) shows them all. | One file |
| Make a new look | One JavaScript file and one CSS file. [This guide](web/views/README.md) shows how. | Two files |

It comes with 42 sources: blogs, Substacks, YouTube channels, arXiv, Hugging Face papers and models, Hacker News, and the news about AI. **They are about AI, because that is what it was built for.** For another field, change the interests and sources on the page. Two searches are in files: the one for arXiv in `rules.json`, and the words for Hacker News in [`sources.json`](backend/config/sources.json), which is read only at the first start.

## What it does

The daily page is the core. It works without a language model. For the rest this page says Claude, because it was built and tested with Claude. [Other models](backend/newsroom/llm/README.md) can take its place, with fewer abilities.

| | |
|---|---|
| **Today** | The picks of the day, chosen once. Each one says why it was picked. New items wait until tomorrow, so you can finish. You set how many you want above the list, from 5 to 40 a day, or take 5 more just for today. |
| **AI news** | A new model from OpenAI, Anthropic, Google or another maker comes first. Other news counts when at least three outlets report it. One story is one item, with links to the others. |
| **Figures first** | It finds the diagram in the article, or cuts the figure out of the paper's PDF. |
| **Interests** | Write plain words. You see at once which titles they match. *More like this* and *Not for me* teach it more, and you can take each answer back. |
| **Leave out** | Papers and Hacker News posts about some fields, such as medicine or law, stay out of the list at first. You see the words and each item they keep out, and you can change or empty them. |
| **Hot topics** | What many outlets in many countries write about at the same time, and for how many days. |

The rest is there when you want more.

| | |
|---|---|
| **An open item** | Its poster or its text, large, with Claude at its side. Claude reads the whole source and answers with quotes. When that is not enough, it searches the web and links what it finds. |
| **Posters** | A second Claude reads the whole source and makes a large poster that teaches the topic. A quick one comes first, and the full one when you ask for it: what you need to know first, the central idea as a drawing, something to try, the evidence, the limits, and questions to check yourself. From each place you get to the same place in the original. Claude sits beside it, answers, and rearranges the poster when you ask. |
| **The stage** | Claude can show you a figure, a page, the discussion, or something it makes: a chart, a small simulation, a 3D scene. You can show Claude a passage or a picture. What Claude makes runs in a closed frame, without internet and without access to your newsroom. |
| **Deep dives** | A room for each topic, with its own place in the header. Claude searches the libraries, the web and open data, chooses, explains, and draws. [See below](#deep-dives-a-room-for-a-topic). |
| **Chat and microphone** | Ask about the day or a whole topic. Your own server turns speech into text while you speak, in 25 European languages, so it goes to nobody else. |
| **Ideas** | Ask Claude what exists already and what is missing. When there is a gap, it writes a handover for a project, about one page. You save, change and approve it. |
| **Saved** | What you keep for later, until you remove it. Tick what you want and send the links to NotebookLM. |
| **Page of all posters** | Which items have a poster, which are being made, and what they need in tokens. You choose what is prepared in advance: nothing, the list of the day or all new stories. |
| **Remarks** | Click a place on the page and write what should be better. |

### Deep dives: a room for a topic

<p align="center">
<img src="docs/img/room.webp" width="900" alt="A deep dive room about sourdough bread: a short introduction, what is not covered, questions to ask, and a first part with a text, a source and a drawn curve that shows why a new starter seems to die.">
</p>

The chat knows all sources of the room and has read the most important ones in full. It says where a claim comes from, and what is its own view.

<p align="center">
<img src="docs/img/room-chat.webp" width="900" alt="The chat window over the room. An answer about castle walls names two sources and shows a quote from page 3 of a paper.">
</p>

### Open one item

<p align="center">
<img src="docs/img/item.webp" width="900" alt="One paper, large, with its diagram. At its side Claude has summarised it and shows a quote from page 1.">
</p>

### Learn a topic from a poster

<p align="center">
<img src="docs/img/poster.webp" width="900" alt="A poster with the title: How can plain code look like clay touched by a hand? Below, two drawings of a rabbit head: with separate ears, and with ears that melt into the head. At the side, questions to ask Claude.">
</p>

A real poster, in its quick first version, made from the lead story of that day, [Claymation with Three.js](https://github.com/fournarin/claymation). The full version comes when you ask for it.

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
<img src="docs/img/how-it-works.svg" width="900" alt="Sources are fetched into PostgreSQL. Rules choose as many items a day as the reader wants. Six looks show the same data to the reader. Claude is optional: it reads the sources, answers with quotes and makes posters. The reader sets the interests that the rules use.">
</p>

Colours: blue = AI, amber = human, green = automatic step, plain = code and data.

- **Rules choose, not a model.** Points for the source, the topic, other readers, the age, and what you taught it. They are in [`rules.json`](backend/config/rules.json).
- **Background and views are separate.** The [background](backend/newsroom) does not know how things look. A new file in [`web/views`](web/views) is a new look.
- **Each kind of source is one file** in [`sources`](backend/newsroom/sources). The newsroom finds it by itself, and nothing else has to change.
- **Each kind of model is one file** in [`llm`](backend/newsroom/llm). There is one for a Claude plan, one for the key of Anthropic, and one for every "chat completions" interface, such as Ollama or OpenAI.
- **PostgreSQL does real work:** full text search, JSONB, migrations in both directions, and LISTEN/NOTIFY to keep your devices in step.
- **Requirements first.** More than 100, each with a way to check it and its state, in [StrictDoc](docs/requirements/newsroom.sdoc). Some are drafts, for things not built yet. [**Read them as web pages**](https://otherland223.github.io/newsroom/requirements/newsroom/docs/requirements/newsroom.sdoc.html): each one has links to its code and its tests, and back. [This table](docs/requirements/TESTS.md) is the short form.

## Run it for yourself

It runs in Docker Compose on a small server that is always on. [Tailscale](https://tailscale.com) Serve is the only door: no open port, and only your own login gets in. One command installs and updates it, makes a backup first, and goes back by itself when the new version does not start.

**[How to install and run it](docs/server.md)**, with all commands, other models, a mailbox for newsletters, and the command `/ideas` for Claude Code.

The newsroom itself costs nothing. Claude is optional. With a token of a Claude plan it uses the limits of your plan. With an API key you pay for each question and each poster. The page shows the cost under each answer, and stops at a monthly limit: 20 dollars, unless you set another one.

## Privacy

- Pictures go through your server, so the sources do not see you.
- Passwords and tokens stay in files on your server. They are not in the database, the backups or the logs.
- Without a token, nothing goes to Anthropic. With one, your questions and the texts they need go there.
- Two things then happen without a question. When you open an item, its text goes to Claude for a quick poster. You can switch this off under "More". With a token of a Claude plan, the server also prepares posters in advance. On the page Posters you choose for which items: none, the list of the day (this is the setting at the start), or all new stories. `AI_PREPARE=0` in `private.env` switches it off for the whole server.
- With another model, all this goes to the address that you gave, and nothing to Anthropic. When the model runs on your own computer, it stays there.
- Mail goes to Claude only when you ask about it.
- To build a room, your topic goes to the libraries as search words. For its charts, the server asks open data services such as Yahoo Finance or the World Bank. [This file](backend/config/data-services.toml) lists the ones that Claude is told about. It can also find others in the web.
- When Claude searches the web, its search words go to the search service of Anthropic. You see them while it searches.

## Limits

- It is not finished: the version begins with 0, new features come often, and things can still change from one version to the next.
- It starts with AI as its field. Another field needs your own interests and sources.
- One reader. There are no accounts for several people.
- To read real news you need a server, or some work of your own. The demo has invented items only.
- Hot topics counts words in headlines. It works best in English and can join two stories that share names.
- Claude can be wrong. The quotes help you check, they do not prove the answer.
- Web search for rooms needs the token of a Claude plan. With an API key, a room uses only the libraries.
- NotebookLM gets the links by copy and paste. Sign-in to Google and an Android app are planned, not built.

Found a security problem? [This page](SECURITY.md) says how to report it.

## Tests

```sh
tests/all.sh
```

Tests of the background, and checks in a real browser for each of the six looks. They use the invented items of the demo, so the news of the day does not change the result. They need Docker, uv, Node and a headless Chromium (`npx playwright install chromium-headless-shell`). GitHub runs them for each change. `tests/check.sh` has the quick checks only and takes a few seconds.

- **Requirements:** each test and each source file names its requirements with a marker of StrictDoc, for example `@relation(R-ASK-14, scope=file)`. StrictDoc makes the links from them, in both directions. The run stops when something that is built has no code, or no test and no written manual check. The result is [this table](docs/requirements/TESTS.md), open manual checks included.
- **No steps back:** `tests/interface.json` records what the looks rely on. A change that takes something away fails.
- **On your server:** `tests/server.sh` checks the address, that there is no other door, the restart, and that a backup can be read back.

## Versions

Each version is a [release](../../releases) with what is new in it, and its requirements to download. A release is made only when all tests pass. The numbers follow [Semantic Versioning](https://semver.org): the first for a change that breaks something, the second for something new, the third for a repair. The full list is in [`changes.txt`](web/changes.txt).

## How it was made

The PI set the goals, decided and tested. AI agents (Claude Code) wrote the code, the requirements and this page.

Licence: [MIT](LICENSE). The fonts have their own open licence (OFL), next to the files in [`web/fonts`](web/fonts). The speech model is [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA (CC BY 4.0), as prepared by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx).
