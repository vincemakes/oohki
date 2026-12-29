# 0039 — A phone opens what was made

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

What the Bots make can be opened on the computer (0017). Somebody who is away sees in the app that a game is done and cannot look at
it. A phone cannot use what 0017 has: a yes to `open` opens a window on the computer, and the list says what that computer can do
with a file. 0031 says that a phone may ask for what is on its list, and that files opened on the computer are not on it.

## Decision

1. **Two things more that a phone may ask for, and one that it may fetch.** `things`: what was made, for a goal or for all teams.
   `thing`: where the file of one of these is, looked for anew. `GET thing/<whose>/<path>`: that file, or one of its page.
2. **Only what 0017 would list and open.** The file is found by its real path, and only in the folder of a goal or a Bot. What begins
   with a dot is not there, also not by a link to it, and a link that leads out is not followed. A program or a script cannot be
   opened, only read as text like any other file.
3. **A page is held on the phone as on the computer.** It gets what lies beside it or below, one file after the other through the
   app, and never sees the computer's address or the phone's key. No internet, no other page, no download, nothing of the app's.
   `ios/Oohki/Held.swift` is to a phone what `src/desktop/held.ts` is to the computer. If the web cannot be shut off, it is not opened.
4. **Everything else is shown and not run:** text and tables by the app, the rest by the system's own preview. From there the person
   can share it.
5. **The list has pictures.** The phone opens each page once, unseen and silent, one after the other and only those in view, and
   keeps a small picture until the page changes. The computer does no work for it but to send the files.
6. **Nothing else stays.** What was opened is gone when it is closed, and what a page saves with it. The pictures go when the phone is
   unpaired.

## Consequences

- Whoever holds a paired phone can read every file in the Bots' and goals' folders that is not hidden, when they know its name.
  They could have asked a Bot for it before.
- A site that needs a server of its own (0021) is listed, and opens on the computer only. To bring it to a phone, the computer would
  have to run it for somebody who is not there, and pass on whatever it says.
- A picture of a page costs one load of it over the person's network.
- A game made for keys and mouse can be looked at and not played. The app stays upright, so a wide game is small.
