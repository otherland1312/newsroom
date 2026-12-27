# Manual checks

What a program cannot check, or not completely. "Not done" is an open point, not a pass.

| Requirement | Check | When | Result |
|---|---|---|---|
| R-QUA-4 | `tests/trace.py` stops the tests when a built requirement has neither a test nor a line here. | 2026-12-27 | It runs before each update and on GitHub. |
| R-HOST-2 | `tests/server.sh`: the HTTPS address answers. Open it on a phone with mobile data. | 2026-12-27 | See the line of R-HOST-1. The phone: not done. |
| R-CORE-9 | Paste the copied links into NotebookLM. | open | Not done. |
| R-ASK-1 | Read ten real summaries and compare them with the source. | open | Not done. |
| R-TOP-1 | Read the hot topics on three days. | open | Not done. |
| R-BOX-1 | Read a real mailbox. | open | Not done, no mailbox is connected. |
| R-HOST-1 | After a planned restart of the machine, the newsroom is there again. | open | Not done, the machine was not restarted since the installation. |
| R-HOST-8 | Go back one version on the server, then forward again. | open | Not done with this version. |
| R-HOST-9 | A message when a login has expired. | open | Not built yet. Only the message for 24 hours without news, and for a full disk, exists. |
| R-QUA-1 | Ten loads on a phone with mobile data. | open | Not done. The automated test measures on a computer. |
| R-QUA-6 | Use every page with the keyboard only. | open | Not done completely. The automated test checks contrast, zoom, names and the Tab key. |
