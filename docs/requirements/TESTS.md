# From each requirement to its tests

Written by `tests/trace.py write`. Do not edit. The requirements are in [newsroom.sdoc](newsroom.sdoc), the manual checks in [manual-checks.md](manual-checks.md).

99 requirements are built. 97 have an automated test, 2 only a manual check. 25 are drafts, not built yet.

| Requirement | Title | Automated tests | Manual checks |
|---|---|---|---|
| R-CORE-1 | Sources on one page | `test_sources.py` every source answers and every kind is on the page<br>`test_sources.py` what an item says |  |
| R-CORE-2 | Short list for the day | `test_background.py` slots<br>`test_picks.py` the number is exact<br>`test_picks.py` strong interests replace the weakest |  |
| R-CORE-3 | Reason for each pick | `test_background.py` merge points and discussion |  |
| R-CORE-4 | No clickbait in Today | `test_background.py` blocked never in today |  |
| R-CORE-5 | Failure of one source | `test_background.py` failed source keeps items |  |
| R-CORE-6 | Star, done, hide, undo | `browser.mjs` star |  |
| R-CORE-7 | List and newspaper look | `page.mjs` the look |  |
| R-CORE-8 | Open the discussion | `test_background.py` merge points and discussion<br>`browser.mjs` discussion |  |
| R-CORE-9 | Copy links for NotebookLM | `browser.mjs` copy for NotebookLM | Paste the copied links into NotebookLM. open: Not done. |
| R-CORE-10 | Figures: a window into every item (R1) | `page.mjs` the pages |  |
| R-FIG-1 | Figures from the source | `test_figures.py` paper page<br>`test_figures.py` figure from pdf |  |
| R-FIG-2 | Only pictures that show something | `test_figures.py` only pictures that show something |  |
| R-FIG-3 | Whole figure, readable | `browser.mjs` opened item shows all figures<br>`browser.mjs` diagrams are not cropped |  |
| R-FIG-4 | Summaries and questions (R1) | `test_figures.py` arxiv requests wait |  |
| R-ASK-1 | Summary on request | `test_ask.py` summary and question<br>`test_ask.py` plan answers with quotes<br>`browser.mjs` summary arrives | Read ten real summaries and compare them with the source. open: Not done. |
| R-ASK-2 | Questions | `test_ask.py` summary and question<br>`test_ask.py` plan answers with quotes<br>`browser.mjs` follow-up question |  |
| R-ASK-3 | Based on the source | `test_ask.py` summary and question<br>`test_ask.py` paper is read as pdf with pages<br>`test_ask.py` says when only a part was read<br>`test_ask.py` cut feed text is not preferred |  |
| R-ASK-4 | Evidence | `test_ask.py` summary and question<br>`test_ask.py` paper is read as pdf with pages<br>`test_ask.py` plan answers with quotes<br>`browser.mjs` quote opens |  |
| R-ASK-5 | Kept | `test_ask.py` summary and question<br>`test_ask.py` conversation keeps the item |  |
| R-ASK-6 | Cost under control | `test_ask.py` cost and limit<br>`test_ask.py` plan answers with quotes<br>`test_poster.py` opening starts the poster and says what to take away<br>`test_poster.py` list of the day is prepared |  |
| R-ASK-7 | Key stays on the server | `test_ask.py` key stays on the server<br>`test_ask.py` plan gets only the search and no secrets<br>`test_system.py` backup into an empty database |  |
| R-ASK-8 | Chat window | `test_interests.py` chat about the newsroom<br>`browser.mjs` bubble opens the chat |  |
| R-ASK-9 | Investigate an item | `browser.mjs` Investigate shows the item large, with Claude at the side<br>`page.mjs` room for the talk beside a poster |  |
| R-ASK-10 | A stage for both | `test_stage.py` reader shows things<br>`test_stage.py` plan gets what was shown<br>`test_stage.py` pages of the paper<br>`test_stage.py` discussion for the stage<br>`browser.mjs` Claude puts something on the stage by itself |  |
| R-ASK-11 | The stage is closed | `test_stage.py` reader shows things<br>`test_stage.py` only pictures<br>`test_stage.py` frame of the stage is closed<br>`browser.mjs` the frame is closed: no newsroom, no internet, no page |  |
| R-ASK-12 | Search on the web | `test_ask.py` search on the web<br>`test_ask.py` plan searches on the web<br>`browser.mjs` page from the web is a link |  |
| R-ASK-13 | Hot topics (R1) | `test_ears.py` speech becomes text<br>`test_ears.py` without the program<br>`browser.mjs` the words stand in the field |  |
| R-TOP-1 | Stories that many media carry | `test_topics.py` stories are counted by outlet<br>`test_topics.py` unrelated headlines do not join<br>`browser.mjs` hot topics show stories | Read the hot topics on three days. open: Not done. |
| R-TOP-2 | Social media and searches | `test_topics.py` social lists |  |
| R-TOP-3 | Drift | `test_topics.py` stories are counted by outlet<br>`test_topics.py` names say more or less |  |
| R-TOP-4 | Overview in words | `test_topics.py` overview in words<br>`browser.mjs` overview arrives |  |
| R-TOP-5 | Interests (R1) | `test_topics.py` a failing source keeps its list |  |
| R-INT-1 | Managed on the page | `test_interests.py` plain words<br>`test_interests.py` interests are managed<br>`browser.mjs` interest is added |  |
| R-INT-2 | Effect at once | `test_interests.py` interests are managed |  |
| R-INT-3 | Strong interests | `test_interests.py` strong interest is in the list every day<br>`test_picks.py` strong interests replace the weakest |  |
| R-INT-4 | Search for own interests | `test_interests.py` own interests are searched |  |
| R-INT-5 | Number of picks | `test_picks.py` number of picks<br>`browser.mjs` number of picks is saved |  |
| R-INT-6 | Ideas (R1) | `test_picks.py` words to leave out<br>`browser.mjs` left out items are shown |  |
| R-IDEA-1 | Handover from a conversation | `test_ideas.py` claude knows the ideas and saves nothing<br>`browser.mjs` idea comes as a card, nothing is saved yet |  |
| R-IDEA-2 | Management of ideas | `test_ideas.py` life of an idea<br>`browser.mjs` no approval without a destination<br>`browser.mjs` idea is approved with the changes |  |
| R-IDEA-3 | No start by the newsroom | `test_ideas.py` command |  |
| R-IDEA-4 | Posters and readable texts (R1) | `test_ideas.py` command |  |
| R-POST-1 | Poster about the topic | `test_poster.py` poster is made from the whole source<br>`test_poster.py` poster with the plan<br>`test_poster.py` pages of a very large pdf are seen<br>`browser.mjs` poster is made and shown |  |
| R-POST-2 | Made in the background | `test_poster.py` poster is made from the whole source<br>`test_poster.py` steps are told<br>`browser.mjs` poster is made and shown |  |
| R-POST-3 | Kept and changeable | `test_poster.py` poster is changed and an old one stays when that fails<br>`test_poster.py` poster errors are plain<br>`test_poster.py` item with a poster is kept |  |
| R-POST-4 | Large | `browser.mjs` poster uses the whole width<br>`page.mjs` room for the talk beside a poster |  |
| R-POST-5 | From the poster into the topic | `browser.mjs` from the poster to the place in the original |  |
| R-POST-6 | Claude changes the poster in the chat | `test_poster.py` claude changes the poster in the chat<br>`test_poster.py` a change must fit exactly<br>`test_poster.py` full poster grows from the quick one and can be undone<br>`browser.mjs` Claude rearranges the poster in the chat |  |
| R-POST-7 | The poster is the default, and what is shown stays | `test_poster.py` opening starts the poster and says what to take away<br>`page.mjs` the poster is the default. The items of the day must not have one yet |  |
| R-POST-8 | A quick poster, and a full one on request | `test_poster.py` full poster grows from the quick one and can be undone<br>`test_poster.py` quick poster stays when the full one fails<br>`browser.mjs` the full poster waits until the reader wants it |  |
| R-POST-9 | Prepared for the list of the day | `test_poster.py` list of the day is prepared<br>`test_poster.py` a long paper is prepared from its first part |  |
| R-READ-1 | Text that can be read | `test_poster.py` text keeps its form<br>`browser.mjs` answers have paragraphs and lists |  |
| R-READ-2 | Deep dive rooms (R1) | `page.mjs` back closes what is open | Use the back gesture on a phone: poster, chat, page. open: Not done. The automated test uses the history of a browser on a computer. |
| R-ROOM-1 | A room for a topic | `test_rooms.py` room is built and grows<br>`browser.mjs` room shows its parts |  |
| R-ROOM-2 | Sources by topic, from all years | `test_rooms.py` search by topic |  |
| R-ROOM-3 | A choice with an order and reasons | `test_rooms.py` room is built and grows<br>`browser.mjs` reason of the room is shown |  |
| R-ROOM-4 | Go deeper | `test_rooms.py` room is built and grows |  |
| R-ROOM-5 | The same items as everywhere | `test_rooms.py` items of a room are kept<br>`browser.mjs` star in a room |  |
| R-ROOM-6 | Works when a part fails | `test_rooms.py` without claude<br>`test_rooms.py` one service fails<br>`browser.mjs` failed search keeps the room |  |
| R-ROOM-7 | Architecture: background and views (R1) | `test_rooms.py` chat in a room<br>`browser.mjs` question starts the chat about the room |  |
| R-ARC-1 | Two layers, one interface | `test_system.py` older views keep working<br>`test_system.py` views use only the interface |  |
| R-ARC-2 | The background knows no view | `test_background.py` merge points and discussion<br>`test_system.py` background without views |  |
| R-ARC-3 | Add a view without touching the background | `test_system.py` views use only the interface<br>`test_system.py` background without views |  |
| R-ARC-4 | Same choice in every view | `browser.mjs` same items for the day, same order |  |
| R-ARC-5 | Same actions in every view | `browser.mjs` star |  |
| R-ARC-6 | Sources as exchangeable parts | `test_background.py` new kind of source is one file |  |
| R-ARC-7 | Older views keep working | `test_system.py` older views keep working |  |
| R-ARC-8 | Remarks (R1) | `page.mjs` the look |  |
| R-REM-1 | Remark mode | `browser.mjs` note for a remark leaves the menu free<br>`browser.mjs` remark form opens, item stays closed<br>`page.mjs` remarks |  |
| R-REM-2 | Save the clicked place | `test_background.py` remarks<br>`browser.mjs` remark has its place |  |
| R-REM-3 | No effect of the click | `browser.mjs` remark form opens, item stays closed<br>`browser.mjs` remark changed no item |  |
| R-REM-4 | Kind of remark | `test_background.py` remarks<br>`page.mjs` remarks |  |
| R-REM-5 | List of remarks | `test_background.py` remarks<br>`page.mjs` remarks |  |
| R-REM-6 | Marks on the page | `browser.mjs` mark is at the clicked place<br>`page.mjs` remarks |  |
| R-REM-7 | Export for development | `test_background.py` remarks |  |
| R-REM-8 | Trace to a change | `test_background.py` remarks |  |
| R-BOX-1 | Inbox as a source | `test_inbox.py` only chosen senders | Read a real mailbox. open: Not done, no mailbox is connected. |
| R-BOX-2 | Only chosen senders | `test_inbox.py` only chosen senders |  |
| R-BOX-3 | The mailbox stays unchanged | `test_inbox.py` only chosen senders |  |
| R-BOX-4 | Mailbox password | `test_inbox.py` password stays out<br>`test_system.py` backup into an empty database |  |
| R-BOX-5 | Hosting on the home server (R1) | `test_inbox.py` only chosen senders |  |
| R-HOST-1 | Runs as a service | `test_system.py` service settings | `tests/server.sh`: stop the program, it comes back. 2026-12-27: Passed with 1.10.3, back after 4 seconds.<br>After a planned restart of the machine, the newsroom is there again. open: Not done, the machine was not restarted since the installation. |
| R-HOST-2 | One private address | none | `tests/server.sh`: the private address answers over HTTPS. 2026-12-27: Passed with 1.10.3.<br>Open the address on a phone with mobile data. open: Not done. |
| R-HOST-3 | Not on the public internet | `test_system.py` service settings | `tests/server.sh`: not open to the internet, no direct door at the addresses of the server. 2026-12-27: Passed with 1.10.3. |
| R-HOST-4 | Only the reader has access | `test_background.py` only the reader |  |
| R-HOST-5 | Move without loss | `test_background.py` move from first version |  |
| R-HOST-6 | Backup | `test_system.py` backup into an empty database | `tests/server.sh`: read the backup into an empty database and compare with the data. 2026-12-27: Passed with 1.10.3. The copy on a second machine ran today. |
| R-HOST-7 | Limited disk use | `test_background.py` picture limit<br>`test_system.py` service settings<br>`test_system.py` one message when something is wrong |  |
| R-HOST-8 | Update and go back | `test_background.py` migration down and up | Go back one version on the server, then forward again. open: Not done with this version. |
| R-HOST-9 | Message when it fails | `test_system.py` one message when something is wrong | A message when a login has expired. open: Not built yet. Only the message for 24 hours without news, and for a full disk, exists. |
| R-HOST-10 | Accounts and logins (R2) | `test_background.py` two devices<br>`test_background.py` change is announced<br>`browser.mjs` other device sees it |  |
| R-QUA-1 | Fast | `page.mjs` speed. Alone, after all others: beside seven other browsers it would measure the computer, not the page | Ten loads on a phone with mobile data. open: Not done. The automated test measures on a computer. |
| R-QUA-2 | Nothing gets lost | `test_background.py` two devices<br>`test_system.py` confirmed changes survive a crash<br>`page.mjs` saving fails |  |
| R-QUA-3 | Outside content is never trusted | `test_background.py` hostile feed<br>`test_background.py` home network is out of reach<br>`browser.mjs` answer is text, not HTML |  |
| R-QUA-4 | Automated tests | none | `tests/trace.py` stops the tests when a built requirement has neither a test nor a line here. 2026-12-27: It runs before each update and on GitHub. |
| R-QUA-5 | Private data stays private | `test_system.py` only searches leave the machine<br>`browser.mjs` only its own server |  |
| R-QUA-6 | Readable for everyone | `page.mjs` readable | Use every page with the keyboard only. open: Not done completely. The automated test checks contrast, zoom, names and the Tab key. |
| R-QUA-7 | Version and change log | `browser.mjs` change log with this version |  |
| R-QUA-8 | Not included | `test_background.py` add and remove source |  |

Not built yet: R-REM-9, R-ACC-1, R-ACC-2, R-ACC-3, R-ACC-4, R-ACC-5, R-ACC-6, R-ACC-7, R-ACC-8, R-ACC-9, R-ACC-10, R-ACC-11, R-ACC-12, R-ACC-13, R-ACC-14, R-APP-1, R-APP-2, R-APP-3, R-APP-4, R-APP-5, R-APP-6, R-APP-7, R-APP-8, R-APP-9, R-APP-10.
