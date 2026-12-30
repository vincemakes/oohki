# Security policy

Oohki keeps what you tell it, holds the key to your model, and serves a page on your own computer. Its safety comes
from who may talk to that server, where the key is kept, and what a Bot may do without asking you. A way around any
of those is a security issue.

## Supported versions

The newest version. Fixes land on `main` first and are in the next version; older ones get none.

## Reporting a vulnerability

Please do **not** open a public issue for a vulnerability.

- Use GitHub's private reporting: **Security → Report a vulnerability** on https://github.com/vincemakes/oohki.
- If that is unavailable to you, open an issue titled `security contact request` with no details, and the maintainer
  will provide a private channel.

Include the commit (`git log -1 --format=%h`), the system and browser, what you did, and what you observed. The
smallest way to make it happen again is the most useful thing you can send. Do not send your `~/.oohki` folder: it
holds your conversations and the token that opens your page.

You will get an acknowledgement within a few days, and a fix or a reasoned response as soon as the issue is
understood. You are credited with the finding unless you prefer otherwise.

## What is in scope

- **The server** answering another website, another device, or a program that does not have the token
  ([ADR-0003](docs/adrs/0003-the-page-is-a-stranger-until-it-shows-the-token.md)).
- **The token or a model key** reaching a file, a log, a command line, an answer, or an address it was not meant
  for.
- **What a model writes** running as code in the page, or making the page load something from elsewhere.
- **A Bot acting without the yes it needs**: a step that should have asked and did not, or a no that did not hold
  after a restart.
- **A command getting out of its box**, or a file being read or changed outside the Bot's own folder and what you opened
  ([ADR-0004](docs/adrs/0004-its-own-folder-freely-yours-when-opened.md)).
- **An address** that the Bot made up being opened without a yes, or anything on your computer or your network being read
  as if it were the web ([ADR-0005](docs/adrs/0005-an-address-can-carry-things-away.md)).
- **Work handed to another program** beginning without a yes, changing your own checkout or your branches, pushing, or
  being given a key or a sign-in ([ADR-0006](docs/adrs/0006-other-programs-are-hands.md)).
- **A Bot that runs on Claude Code** getting further, or asking less, than one that runs on a model with a key
  ([ADR-0007](docs/adrs/0007-a-bot-may-run-on-claude-code.md)).
- **Bots that work together** doing more than was agreed to: a goal begun without a yes, more tasks than its bound, a task
  from another Bot taken for your word, or a Bot getting at another's folder or memory
  ([ADR-0008](docs/adrs/0008-bots-work-on-a-goal-together.md)).
- **A connected service** being told more than its own key, one of its tools that did not say it only reads being used
  without a yes, or a Bot connecting a service itself
  ([ADR-0018](docs/adrs/0018-services-through-two-small-tools.md)).
- **A skill** being written or changed without a yes to all of its text
  ([ADR-0019](docs/adrs/0019-how-something-is-done-is-kept-in-a-file.md)).
- **Text the Bot has read** leading to one of the above.

## What is out of scope

- What a model answers, and what its provider does with what it is sent.
- A program that already runs as you on your computer: it can read what you can read.
- An Oohki whose server was made reachable from other devices by a change of the code or by a tunnel.
