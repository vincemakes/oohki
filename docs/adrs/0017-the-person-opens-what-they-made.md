# 0017 — The person opens what they made

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

A Bot writes into its own folder or into that of its goal, and names the files in what it says. Both folders are in
`~/.oohki`, which Finder does not show. Somebody who does not know that sees nothing of three days of work. They want to look
in at any time, see what is there, and play it.

## Decision

1. **What was made is listed where one looks anyway:** beside the conversation with a Bot, and with the goal. First what
   can be opened and used, the newest first; a few at once and the others behind one click. The papers of the work, which
   soon are hundreds, are one line below it; where there is nothing else, they are the list.
2. **Results, not files.** A folder with an `index.html` is one entry with the page's own title, as new as the newest file in
   it. Its sources, pictures and data are not listed. Beside those there are documents, and pictures or sound that lie at the
   top of the folder. Of a project that was built, it is the built page. A copy that lies deeper in the folders is not
   listed, and a single page that lies deep in them or has no title counts as a paper.
3. **A name can be clicked where a Bot writes it**, in code, in a link or in plain words, if there is such a file. If there is
   none, it stays a word.
4. **The server finds the file, not the page.** What the page sends is a name and whose folder. It is looked for anew at each
   click, by its real path, and only in that folder.
5. **A page opens in a window of its own, in real time**, with sound, keys and mouse; it may take the mouse and the whole
   screen, and Escape gives them back. It is held by the same rules as the hidden window in which Bots try their pages (0015),
   and these are written once, in `src/desktop/held.ts`: files beside it or below, no internet, no download, no other window,
   nothing of Oohki's.
6. **A document opens in the program the Mac has for files of its kind.** It is asked for the kind and not for the file: on a
   Mac a file can carry a mark that names the program to open it, and with that a Bot could have a terminal run what it wrote,
   outside of its sandbox.
7. **Everything else is shown in Finder and not opened:** programs, scripts, sources, folders, whatever is not known, and
   links that lead out.

## Consequences

- With `npm start` in a browser there is no window that could hold a page, so a page is shown in Finder. In a browser tab it
  would have the internet, and Oohki's own address beside it.
- What does not come from Oohki's own folders is not listed: a folder the person opened to a Bot is one they know, and work
  that was handed over has its own card (0006).
- What a game saves is there until Oohki ends, and then gone. A game that needs more than one evening will show whether it
  should be kept.
- What needs something from the internet does not run in it. A site with a server of its own does (0021).
- At most 40,000 files and folders are looked at for a list, the nearest first, and 200 things are shown. The rest is counted.
- On a system without macOS only pages can be opened.
