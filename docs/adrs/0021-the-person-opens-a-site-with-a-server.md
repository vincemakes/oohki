# 0021 — The person opens a site with a server

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

The person can open the pages and games that their Bots have made (0017). A site with a server is none of those: only a Bot
could start it, to try it (0020). Whoever has let Bots work on such a site for three days, and wants to see how far it is,
would have to find its folder and start it in a terminal, outside of the box that a Bot's commands are held in.

## Decision

1. **Oohki keeps how a Bot has started a site that it could open.** A Bot is told nothing about this and says nothing more than it
   did: it has tried its site, and with that the command is known. A site that never ran is not offered.
2. **The site is where its server runs.** The system is asked for that folder. So the site is one thing in the list of what was
   made, whichever Bot tried it and however the command is written; and a name that leads to the folder opens it. A folder
   that is not Oohki's is not listed, as before.
3. **A click starts the server anew, for the person alone,** in the box of the Bot that tried it, as 0020 says: without the
   internet, on one port, and ended when others in the network could reach it. A Bot can go on trying its own meanwhile.
4. **It opens in the window that a game opens in,** which reaches that server and nothing else.
5. **It runs as long as its window is open.** Opened again it is the site as it is then. While Oohki runs, whoever has signed
   in there is still signed in.

## Consequences

- Opening takes as long as the server does, at most half a minute. The list says so meanwhile, and says it when it did not start.
- The person and the Bot use the same files. What one orders in the shop, the other finds there.
- When a Bot was sent away, the chief's box is taken. A command that names the folder from the Bot's own no longer works then.
- What needs the internet does not work there either, such as signing in with another company or paying.
- Only on a Mac, as commands are.
