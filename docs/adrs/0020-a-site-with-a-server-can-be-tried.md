# 0020 — A site with a server can be tried

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

A Bot can open the page it made, and play it (0015), as long as the page is a file. A site where one signs in, writes something
or pays has a server. A Bot could write one, but not start it: its commands may neither listen on this computer nor reach
what listens there. So it would say that signing in works without ever having signed in.

## Decision

1. **`try_page` can be given the command that serves the site.** No new tool: it is the same page, played in the same way, at an
   address instead of a file. The command goes on between calls and is begun again when the Bot asks for the page anew.
2. **The command runs in the Bot's box, as any other does**, without the internet, and with one port of this computer, which
   Oohki chooses. It can listen there and reach itself there. Everything else that listens on this computer stays shut:
   such a service trusts whoever reaches it.
3. **Only this computer reaches it.** The box cannot tell a server for everybody from one for this computer. So the system is asked
   where it listens, before the page is opened and at every call. One that others in the same network could reach is ended,
   and the Bot is told how to write it.
4. **The page reaches that server and nothing else.** From page to page it stays the same visitor, until it is begun anew.
5. **It asks nobody**, as a command in the Bot's own folder does not.
6. **It ends** with the page, ten minutes after the last try, and with Oohki, also when Oohki is killed.

## Consequences

- What the server prints is told to the Bot after each call, and what it answers with an error.
- For less than a tenth of a second a server that is written for everybody can be reached by others, until it is ended.
- Its memory counts in the limit for what the Bots run (0014).
- One server for each Bot at a time. A site with a second program, such as a database, starts both in one command, on one
  port; a database that needs a port of its own does not fit. A file of SQLite does.
- Signing in with another company, or paying with one, needs the internet and cannot be tried there.
- Only on a Mac, as commands are.
