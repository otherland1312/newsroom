# Manual checks

What a program cannot check, or not completely. "Not done" is an open point, not a pass.

| Requirement | Check | When | Result |
|---|---|---|---|
| R-QUA-4 | `tests/trace.py` stops the tests when a built requirement has neither a test nor a line here. | 2026-12-27 | It runs before each update and on GitHub. |
| R-HOST-2 | `tests/server.sh`: the private address answers over HTTPS. | 2026-12-27 | Passed with 0.10.3. |
| R-HOST-2 | Open the address on a phone with mobile data. | open | Not done. |
| R-HOST-3 | `tests/server.sh`: not open to the internet, no direct door at the addresses of the server. | 2026-12-27 | Passed with 0.10.3. |
| R-HOST-1 | `tests/server.sh`: stop the program, it comes back. | 2026-12-27 | Passed with 0.10.3, back after 4 seconds. |
| R-HOST-6 | `tests/server.sh`: read the backup into an empty database and compare with the data. | 2026-12-27 | Passed with 0.10.3. The copy on a second machine ran today. |
| R-READ-2 | Use the back gesture on a phone: poster, chat, page. | open | Not done. The automated test uses the history of a browser on a computer. |
| R-CORE-9 | Paste the copied links into NotebookLM. | open | Not done. |
| R-ASK-1 | Read ten real summaries and compare them with the source. | open | Not done. |
| R-TOP-1 | Read the hot topics on three days. | open | Not done. |
| R-BOX-1 | Read a real mailbox. | open | Not done, no mailbox is connected. |
| R-HOST-1 | After a planned restart of the machine, the newsroom is there again. | open | Not done, the machine was not restarted since the installation. |
| R-HOST-8 | Go back one version on the server, then forward again. | open | Not done with this version. |
| R-HOST-9 | A message when a login has expired. | open | Not built yet. Only the message for 24 hours without news, and for a full disk, exists. |
| R-QUA-1 | Ten loads on a phone with mobile data. | open | Not done. The automated test measures on a computer. |
| R-QUA-6 | Use every page with the keyboard only. | open | Not done completely. The automated test checks contrast, zoom, names and the Tab key. |
