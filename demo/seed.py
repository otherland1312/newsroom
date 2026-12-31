"""Fills an empty database with invented items, so that the newsroom can be tried without accounts. Every title, outlet and number here is made up."""
import datetime as dt
import hashlib
import shutil
from pathlib import Path

from newsroom import chat, db, fetch, rooms, settings
from psycopg.types.json import Jsonb

T, HERE = dt.date.today(), Path(__file__).parent
WEB = "https://example.org/"
SOURCES = [("ai-news", "AI news", "news", 2), ("field-notes", "Field Notes", "article", 1), ("workbench", "The Workbench", "article", 1), ("slow-machines", "Slow Machines", "article", 2), ("tilemaker", "Tilemaker", "article", 1), ("quiet-loop", "The Quiet Loop", "substack", 1),
           ("small-models", "Small Models", "substack", 2), ("worldcraft", "Worldcraft", "video", 1), ("whiteboard", "Whiteboard Hour", "video", 2), ("papers-day", "Papers of the day", "hf", 2), ("preprints", "Preprints", "arxiv", 3), ("models", "Model shelf", "model", 3), ("front-page", "Front page", "hn", 3)]
# id, source, days old, title, picture, caption, text, facts
ITEMS = [
 ("aurel-model", "ai-news", 0, "Aurel releases its new model Heron 4, with open weights", None, "", "The small lab from Halden says that its new model needs half the memory of the last one. Three outlets tried it. All of them like the speed, and one found that it still invents sources.", {"outlets": 4, "votes": 4, "release": True, "others": [{"outlet": "Nordlys Daily", "title": "Heron 4 is fast and open", "url": "https://example.org/nordlys-heron"}, {"outlet": "Lakeside Times", "title": "A small lab opens its new model", "url": "https://example.org/lakeside-heron"}]}),
 ("checker", "field-notes", 0, "Your agent says it is done. Is it?", "chart", "Tasks really solved, over hours of work. The top line is what the agent itself claims.", "We gave the same forty tasks to one coding agent, once alone and once with a separate checker that runs the tests. After seven hours the agent alone had solved half of them and claimed nearly all. The checker closed most of that gap. It did not make the agent smarter. It only took away its right to decide when it is finished.", {"words": 2900, "hn": (612, 288)}),
 ("castle", "worldcraft", 1, "I built a castle that repairs itself", "castle", "", "Walls that follow the ground, towers that know where they are needed, and stones that fall when the hill under them is dug away. A tour of the rules behind a small voxel world.", {}),
 ("dream", "papers-day", 1, "Planning in Dreams: A Small World Model That Tries 500 Futures per Second", "world", "The model predicts the next state, not the next picture. The planner compares many futures and takes the best first step.", "World models that draw every pixel are slow. We predict only a compact state and let a planner try many futures in it. On nine control tasks the agent needs a tenth of the experience of a strong baseline, and it runs on one ordinary graphics card. It fails when small objects matter that the state does not keep.", {"votes": 143, "trending": True}),
 ("tiles", "tilemaker", 2, "Every town is a puzzle: tile rules, explained with roads", "tiles", "A half finished map. Numbers show how many tiles still fit.", "You can build a believable town from thirty tiles and one rule: neighbours must match. This post builds the procedural generator step by step, shows where it gets stuck, and why players notice repetition long before you do.", {"words": 3400}),
 ("loop", "quiet-loop", 1, "The person in the loop is tired", "loop", "Checks decide first. A person sees only what passed.", "Human in the loop sounds safe. In practice one person approves two hundred actions a day and stops reading after twenty. Better: let tests refuse most of the work, and keep human attention for the few decisions that only a person can make.", {"words": 1800}),
 ("phone", "models", 3, "wren-3b-thinking", "bars", "Results of the makers. Nobody else has repeated them yet.", "Wren is a language model with three billion weights that fits on a phone. It can call tools and think before it answers. The makers publish the training data list and the evaluation scripts.", {"rank": 4, "votes": 1830, "task": "text-generation", "licence": "apache-2.0", "downloads": 48200}),
 ("bridge", "preprints", 2, "What “It” Means: Attention Heads That Follow One Object Through a Story", "heat", "Attention from each word to the words before it.", "We follow single attention heads in five language models while they read short stories. In each model a small group of heads keeps track of one object. When we switch them off, the models still write well but forget who holds the key. The effect is weaker in larger models, where more heads share the work.", {}),
 ("tools", "small-models", 3, "Small tools win. The boring numbers from 100 products", "scatter", "Each dot is one product.", "I counted features and returning users for one hundred AI products. The ones that do a single job keep their people. The everything apps do not. The sample is mine and it is biased, so read the method before you quote the chart.", {"words": 2100}),
 ("tree", "papers-day", 2, "Fork, Test, Forget: Search over Plans for Coding Agents", "tree", "Plans that break a test are dropped early.", "Coding agents usually follow one plan until it fails. We let the agent write several short plans, run the tests after each step and drop the broken branches. This solves 14 percent more tasks on two benchmarks and costs three times as much. Most of the gain comes from the first split.", {"votes": 88, "trending": True}),
 ("rivers", "front-page", 1, "Show HN: Rivers that carve their own valleys, in 300 lines", "terrain", "Height map after 40,000 drops of rain.", "", {"hn": (431, 96)}),
 ("sleep", "slow-machines", 4, "What a night without the cloud taught me about my own tools", "dusk", "", "The connection was gone for eleven hours. The local model was slower and a little worse, and I still finished the work. Notes on what an agent really needs from the network, and what is only habit.", {"words": 1500}),
 ("garden", "slow-machines", 6, "An evaluation set is a garden, not a monument", "dawn", "", "Benchmarks rot. Questions leak, tools change, and the easy half stops telling you anything. How one team weeds its evals every month and what it throws away.", {"words": 1900}),
 ("judge", "papers-day", 4, "Who Judges the Judge? Planted Errors as a Test for Model Graders", None, "", "We hide wrong answers among right ones and count how many a model judge finds. Three of five judges miss more than a third. A simple calibration set of fifty items shows this in minutes.", {"votes": 57, "trending": False}),
 ("memory", "preprints", 3, "Agents That Write Things Down: A Study of Notes, Memory and Forgetting", None, "", "Long tasks fail because agents forget decisions. We compare five kinds of notes. Plain text files that the agent edits itself do as well as any memory system we tested.", {}),
 ("voxel", "preprints", 5, "Editable Voxel Worlds from One Sentence", "castle", "One prompt, then three edits by hand.", "A text-to-3D method that returns blocks and rules in place of a fixed mesh, so that a player can change the result. Large scenes still lose their structure at the edges.", {}),
 ("wren2", "models", 6, "lark-vision-9b", None, "", "Reads pages, charts and screens. Open weights, and a clear list of what it was not tested for.", {"rank": 9, "votes": 920, "task": "image-text-to-text", "licence": "mit", "downloads": 20100}),
 ("board", "whiteboard", 4, "Transformers on one whiteboard, no slides", "heat", "", "One hour, one pen. From words to numbers, from numbers to attention, and why the same idea works for pictures.", {}),
 ("skills", "workbench", 5, "Twelve skills I gave my coding agent, and the four I kept", "loop", "", "Most instructions made it slower. The four that stayed are short, concrete, and each one exists because something went wrong first.", {"words": 1700, "hn": (244, 131)}),
 ("noise", "tilemaker", 7, "Terrain that people remember", "terrain", "", "Noise gives you hills. It does not give you a place. Six ways to turn a procedural height map into a landscape with a reason to climb it.", {"words": 2600}),
]
TODAY = ["checker", "castle", "aurel-model", "dream", "tiles", "loop", "phone", "bridge", "tools", "tree", "rivers", "skills", "board", "judge", "garden"]
MORE = [("checker", "bars", "The same tasks with five sizes of model.")]      # a second figure
OLD = [      # for the room: id, kind, year, title, author, picture, facts, text
 ("r-oatmeal", "article", "2016-02-22", "Ten thousand bowls of the same soup", "", "bowls", {"hn": 780}, "Why a generator that makes a million different things can still bore its players."),
 ("r-survey", "paper", "2017-10-30", "A Survey of Generated Worlds", "", "methods", {"citations": 214}, "A map of the methods: noise, grammars, tiles, search and simulation, with the games that use them."),
 ("r-castles", "paper", "2005-01-01", "Procedural Castles on Given Ground", "", "plan", {"citations": 31}, "Finds level ground, draws the outline of the walls and puts towers where the wall bends."),
 ("r-erosion", "paper", "2023-07-01", "Painting Valleys: Interactive Erosion for Artists", "", "terrain", {"citations": 46}, "Water does the detail, the artist keeps control of the large shape."),
 ("r-talk", "video", "2018-07-10", "Tiles with taste: how our island game builds its houses", "", "village", {}, "A talk by a developer about the rules, the exceptions and the tools around the generator."),
 ("r-critic", "article", "2022-05-03", "Endless is not a feature", "", "dusk", {"hn": 402}, "A critic asks what a player gets from the hundredth valley."),
 ("r-llm", "paper", "2025-11-20", "Let the Model Write the Generator", "", "world", {"upvotes": 74}, "A language model writes small generator programs. A second one tests if the results can be played."),
]
ROOM = [("Start here", "What makes a generated place worth visiting?", [("r-oatmeal", "The best warning to begin with: different is not the same as interesting. You will judge every later source by it."), ("tiles", "A complete small generator with pictures. After this you can build one yourself."), ("r-survey", "The map of the whole field. Read the first ten pages, then use it to look things up.")]),
        ("Ground and stone", "How do buildings fit the land they stand on?", [("r-castles", "Old and short, and very close to your game: it plans walls from the ground up."), ("r-erosion", "Shows how to get natural valleys and still keep control of the shape."), ("castle", "The same problem in a running game, with walls that react when the ground changes."), ("r-talk", "How a small team mixes strict rules with taste.")]),
        ("Voices against", "Where does generation disappoint?", [("r-critic", "The strongest case against endless worlds. Read it before you make yours larger.")]),
        ("What AI changes", "Will models replace the rules or write them?", [("r-llm", "The most useful idea so far: the model writes the generator, and tests decide what stays."), ("voxel", "Text in, editable blocks out. Look at the failures at the edges of large scenes.")])]
STORIES = {"world": [("Harbour bridge of Port Aurel opens after nine years", ["Port Aurel bridge opens to the first trains", "Aurel bridge: thousands walk across on opening night", "The Aurel bridge is open, and already too narrow", "Night of lights as Port Aurel opens its bridge"]),
                     ("Comet Halden visible without a telescope this week", ["Where to see comet Halden tonight", "Comet Halden brightens faster than expected", "Halden comet: clear skies in the north"]),
                     ("Coastal states sign the Merrow fishing treaty", ["Merrow treaty limits deep sea fishing", "Fishing fleets protest against Merrow treaty", "What the Merrow fishing treaty means for prices"])],
           "economy": [("Copper price climbs to a record on grid demand", ["Copper record: grid builders pay any price", "Why copper is more expensive than ever, a record in charts", "Copper miners win as price sets record"]),
                       ("Central bank of Norland holds interest rate at two percent", ["Norland holds its interest rate, for now", "Norland interest rate stays, currency falls", "No change to Norland interest rate"]),
                       ("Night trains return on twelve European routes", ["Twelve night trains return, and tickets sell out", "Night trains are back: who earns money on the routes", "Why night trains return now"])],
           "ai": [("Open model Wren runs on a phone and thinks aloud", ["Wren, an open model for the phone, tested", "Small Wren model surprises on phone benchmarks", "Wren puts a thinking model on your phone", "Open Wren model: what the phone version cannot do"]),
                  ("Schools in Tarn try exams with AI tutors in the room", ["Tarn schools let AI tutors into the exam", "Exam with a tutor: the Tarn schools trial", "Teachers divided over AI tutors in Tarn exam"]),
                  ("Museum lets visitors walk through a generated city", ["A generated city opens in the museum", "Walk through a city that no one drew: museum show", "Museum visitors get lost in a generated city"])]}
OUTLETS = [("The Aurel Post", "GB"), ("Nordlys Daily", "NO"), ("Le Quai", "FR"), ("Lakeside Times", "US"), ("Die Brücke", "DE")]
TRENDS = {"x-gb": ["#AurelBridge", "Halden", "Snow on Sunday", "Quiz night"], "x-us": ["Halden", "Overtime", "#Wren", "Pancakes"], "x-de": ["Halden", "#Brücke", "Zugausfall"], "bluesky": ["Comet photos", "Merrow treaty", "Small web week"], "mastodon": ["A map of every public bench", "The comet, drawn by hand"],
          "hn": ["Show HN: Rivers that carve their own valleys", "Your agent says it is done. Is it?"], "google-us": ["comet halden tonight", "copper price"], "google-de": ["komet halden", "kupferpreis"]}


def url(i):
    return WEB + i


def key(i):
    return "url:example.org/" + i


def picture(c, k, name, caption, n=0):
    u = f"{WEB}pictures/{name}.webp"
    shutil.copy(HERE / "pictures" / f"{name}.webp", settings.CACHE / (hashlib.sha256(u.encode()).hexdigest()[:32] + ".webp"))
    from PIL import Image
    w, h = Image.open(HERE / "pictures" / f"{name}.webp").size
    c.execute("insert into figure (item_key, position, url, caption, width, height) values (%s,%s,%s,%s,%s,%s) on conflict do nothing", [k, n, u, caption, w, h])


def say(c, k, question, answer, quotes=()):
    parts = [{"text": t, "quotes": q} for t, q in answer] if isinstance(answer, list) else [{"text": answer, "quotes": list(quotes)}]
    c.execute("insert into item (key) values (%s) on conflict do nothing", [k])
    for role, p in (("reader", [{"text": question, "quotes": []}]), ("model", parts)):
        c.execute("insert into message (item_key, role, parts, model) values (%s,%s,%s,%s)", [k, role, Jsonb(p), "" if role == "reader" else "demo"])


def main():
    settings.CACHE.mkdir(parents=True, exist_ok=True)
    with db.pool.connection() as c:
        for i, n, kind, tier in SOURCES:
            c.execute("insert into source (id, name, kind, tier, url, site, last_ok, last_try, last_count) values (%s,%s,%s,%s,%s,%s,now(),now(),3)", [i, n, kind, tier, url(i), url(i)])
    fetch.seed()
    m = {i[0]: f"[[{rooms.mark_of(key(i[0]))}]]" for i in ITEMS + OLD}
    with db.pool.connection() as c:
        c.execute("delete from source where url not like %s and id not like 'room-%%'", [WEB + "%"])
        for i, source, age, title, pic, caption, body, f in ITEMS:
            c.execute("insert into item (key, first_seen, figures_at, figures_tries) values (%s, %s, now(), 9)", [key(i), T - dt.timedelta(days=age)])
            data, hn = {k: v for k, v in f.items() if k != "hn"}, f.get("hn")
            talk = {"votes": hn[0], "comments": hn[1], "discussion": f"https://news.ycombinator.com/item?id={hn[0]}"} if hn else {}
            if source == "front-page":
                data = talk
            elif hn:
                c.execute("insert into place (item_key, source_id, title, url, published, data) values (%s,'front-page',%s,%s,%s,%s)", [key(i), title, url(i), T - dt.timedelta(days=age), Jsonb(talk)])
            c.execute("insert into place (item_key, source_id, title, url, published, body, data) values (%s,%s,%s,%s,%s,%s,%s)", [key(i), source, title, url(i), T - dt.timedelta(days=age), body, Jsonb(data)])
            if pic:
                picture(c, key(i), pic, caption)
        for i, pic, caption in MORE:
            picture(c, key(i), pic, caption, 1)
        for n, i in enumerate(TODAY):
            c.execute("insert into edition (day, position, item_key) values (%s,%s,%s)", [T, n, key(i)])
        # hot topics
        for grp, stories in STORIES.items():
            for s, (first, others) in enumerate(stories):
                for n, title in enumerate([first, *others]):
                    o, country = OUTLETS[(n + s) % len(OUTLETS)]
                    for back in range(0, 1 + (s == 0) * 3):
                        c.execute("insert into headline (url, outlet, country, grp, title, published) values (%s,%s,%s,%s,%s,%s)", [f"{WEB}{grp}/{s}-{n}-{back}", o, country, grp, title, T - dt.timedelta(days=back)] if back < 2 or n < 5 - back else [f"{WEB}{grp}/{s}-{n}-{back}", o, country, grp, "Weather", T - dt.timedelta(days=back)])
        for t, names in TRENDS.items():
            c.execute("insert into topic_source (id, last_ok, last_try) values (%s, now(), now())", [t])
            for n, name in enumerate(names):
                c.execute("insert into trend (source, position, name, url) values (%s,%s,%s,%s)", [t, n, name, WEB])
        # a room
        rid = c.execute("""insert into room (name, goal, state, chosen, intro, missing, questions, words, looked_at) values ('Procedural worlds', 'I build a castle game. I want to know how good worlds are made, and what AI changes.', 'ready', true, %s, %s, %s, %s, 85) returning id""",
                        ["Generated worlds began as a way to save memory and became a style of their own. Early work used noise for hills. Later came grammars for buildings, tile rules for towns and simulated water for valleys. Today models write some of the rules. The open question is old: when does endless variety become interesting?", "How sieges and economy should shape the land.",
                         ["How do walls adapt when the ground changes?", "How do I avoid worlds that all feel the same?", "When are tile rules a bad choice?"], ["procedural*", "voxel", "terrain"]]).fetchone()["id"]
        by, old = {i[0]: i for i in ITEMS}, {i[0]: i for i in OLD}
        for n, (title, why, items) in enumerate(ROOM):
            c.execute("insert into room_part values (%s,%s,%s,%s)", [rid, n, title, why])
            for k, (i, w) in enumerate(items):
                if i in old:
                    _, kind, date, t, author, pic, facts, body = old[i]
                else:
                    _, source, age, t, pic, _, body, _ = by[i]
                    author, date, facts, kind = "", (T - dt.timedelta(days=age)).isoformat(), {}, {"worldcraft": "video", "preprints": "paper"}.get(source, "article")
                rooms.put(c, key(i), {"kind": kind, "title": t, "url": url(i), "published": date, "author": author, "body": body, "facts": facts})
                c.execute("update item set figures_at = now(), figures_tries = 9 where key = %s", [key(i)])
                picture(c, key(i), pic, "")
                c.execute("insert into room_item values (%s,%s,%s,%s,%s,%s)", [rid, key(i), n, k, w, Jsonb(facts)])
        for i in ("tools", "tree"):
            c.execute("insert into item_state (item_key, done) values (%s, true)", [key(i)])
        for i in ("r-critic", "voxel"):
            c.execute("insert into item_state (item_key, done, star) values (%s, true, true)", [key(i)])
        # sample conversations
        say(c, chat.today_key(), "I have 20 minutes. What do I read?", f"Two things, and they belong together.\n\nYour agent says it is done. Is it? {m['checker']} Twelve minutes. It has numbers for something most people only suspect: an agent that decides itself when it is finished is wrong half of the time.\n\nThe person in the loop is tired {m['loop']} Eight minutes. The same problem from the human side. It argues that tests should refuse most work before a person sees it.\n\nIf you like the idea, keep Fork, Test, Forget {m['tree']} for tomorrow. It is a paper that turns it into a method, but at three times the cost.")
        say(c, rooms.key_of(rid), "How do walls adapt when the ground changes?", [
            (f"The sources give two answers.\n\n- Plan from the ground. Procedural Castles {m['r-castles']} looks for level ground first and draws the wall around it. ", [{"text": "Finds level ground, draws the outline of the walls and puts towers where the wall bends.", "page": 3, "source": 1}]),
            (f"This works once, before the game starts.\n- React to the ground. The self repairing castle {m['castle']} checks each stone again when a block under it changes. ", [{"text": "stones that fall when the hill under them is dug away", "page": None, "source": 2}]),
            ("That fits a game where players dig.\n\nThey disagree about who decides: in the first the program chooses the place, in the second the player does. For a building game I would start with the second. That last step is my own view, not from the sources.", [])])
        say(c, key("rivers"), "Show me how it works. I want to play with it.", "This is a small version of the idea. Every drop of rain runs downhill, takes soil where the ground is steep and drops it where it slows down.\n\n<show title=\"Rain shapes the land\">" + (HERE / "stage.html").read_text() + "</show>\n\nStart with no rain, then move the slider. The smooth hills get valleys, and the valleys join, although no rule says anything about rivers.\n\nTurn the land, then press \"Show Claude what I see\" to ask about a place.")
        say(c, key("dream"), "Summarise this for me.", [
            ("In one sentence: a small model learns how a world behaves, and a planner uses it to try many futures before it acts.\n\nMain points:\n- It predicts a compact state, not pictures. That makes it fast.\n- It needs a tenth of the experience of a strong baseline ", [{"text": "On nine control tasks the agent needs a tenth of the experience of a strong baseline, and it runs on one ordinary graphics card.", "page": 1, "source": 0}]),
            ("\nLimits: small objects that the state leaves out are lost ", [{"text": "It fails when small objects matter that the state does not keep.", "page": 1, "source": 0}]), ("\n\nWorth reading if: you care about planning, not about nice video.", [])])
        c.execute("insert into reading (item_key, position, kind, title, url, body) values (%s, 0, 'text', 'The paper', %s, 'demo')", [key("dream"), url("dream")])
        for n, t in enumerate(("The sources in this room", "Procedural Castles on Given Ground", "I built a castle that repairs itself")):
            c.execute("insert into reading (item_key, position, kind, title, url, body) values (%s,%s,'text',%s,%s,'demo')", [rooms.key_of(rid), n, t, WEB])


if __name__ == "__main__":
    db.migrate()
    db.pool.open()
    with db.pool.connection() as c:
        full = c.execute("select 1 from item limit 1").fetchone()
    print("The database has items already. Nothing was changed.") if full else main()
    db.pool.close()
