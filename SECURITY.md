# Security

## Report a problem

Please do not open a public issue. Use [Report a vulnerability](../../security/advisories/new) on GitHub. Only the maintainer sees it. This is a project of one person, so an answer can take some days.

Say which version you use, what happens, and how to repeat it. Leave out tokens, passwords and your own data.

## Which versions get repairs

Only the newest [release](../../releases). `deploy/deploy.sh` updates your server and makes a backup first.

## What it is built for

One reader, on a private server behind Tailscale Serve. It has no accounts and no password page of its own. **Do not put it on the open internet.**

- Text from outside is shown as text, never as part of the page. A strict content security policy stops foreign scripts.
- What a model draws runs in a closed frame, without internet and without access to the newsroom.
- Passwords and tokens are files on the server. They are not in the database, the backups or the logs.
