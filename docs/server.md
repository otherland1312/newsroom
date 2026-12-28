# Run the newsroom on your own server

It runs in Docker Compose on a small server that is always on. [Tailscale](https://tailscale.com) Serve is the only door: no open port, and only your own login gets in.

## Install

1. Write the SSH name of your server into `deploy/server.local`.
2. On the server, make the folder `~/ways/newsroom` and put `private.env` there. Start from [`private.env.example`](../deploy/private.env.example).
3. On the server, run `tailscale serve --bg 8770`.
4. Here, run `deploy/deploy.sh`. It needs SSH and rsync here, and Docker on the server.

## Commands

| What | Command |
|---|---|
| Install or update: backup, new version. Goes back by itself if it does not start | `deploy/deploy.sh` |
| The same, but run all tests first | `deploy/deploy.sh test` |
| Go back one version | `deploy/deploy.sh back` |
| Connect Claude, with a token of your plan or an API key | on the server: `./server.sh claude` |
| Connect another model, also one on your own computer | on the server: `./server.sh model` |
| Connect a mailbox for newsletters, read only | on the server: `./server.sh inbox` |
| Restore the last backup into a test database and compare | on the server: `./server.sh restore-test` |
| State | on the server: `./server.sh status` |

Your interests and sources are on the page. The first ones come from [`interests.json`](../backend/config/interests.json) and [`sources.json`](../backend/config/sources.json). These files count only for the first start. After that, change them on the page.

The monthly limit for an API key is `AI_LIMIT` in `private.env`, in dollars. `./server.sh claude` asks for it.

## From an idea to a project

The folder [`skill/ideas`](../skill/ideas) is a command for Claude Code. It shows the ideas of your newsroom in every project on your computer, turns an approved one into a project, and reports back. The newsroom itself cannot start anything and has no access to your computer.

```sh
ln -s "$PWD/skill/ideas" ~/.claude/skills/ideas
mkdir -p ~/.config/newsroom && echo https://your-newsroom.example > ~/.config/newsroom/url
```

Then type `/ideas` in Claude Code.
