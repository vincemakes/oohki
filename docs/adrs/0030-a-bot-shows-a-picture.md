# 0030 — A Bot shows a picture by writing where it is

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-28

## Context

A Bot could make a picture and not show it. What it wrote as a picture was a link, for loading one from elsewhere tells its
server that somebody reads this. The person had to open the file to see what a page or a game looks like now, and of a video
there was no more than a name.

## Decision

1. **A Bot shows a picture or a video by writing it as one**: `![what it is](the file)`. That is how models write it anyway.
   There is no tool for it, and one sentence in the prompt says so. In code it is an example and stays one.
2. **It stands under the words, by itself**, and opens large with a click. There is no card around it. Everything else a Bot
   names stays what it was: its name in the sentence, which opens the file.
3. **It is kept when the answer is finished**, where the pictures lie that the person sent (0027), and the line keeps its name.
   A Bot writes the next version over the last one, and the first answer must still show the first version. On a Mac's disk the
   copy takes no room until the file is changed.
4. **Only what the Bot can read without asking is shown**: from the folder of the goal, its own, or one that is open to it.
   Or what another Bot of its team has shown under this name, so that a chief can pass on what it was told of.
5. **What it is, its first bytes say**: PNG, JPEG, GIF or WebP; MP4, MOV or WebM. Up to 100 MB each and 20 with one answer.
6. **What cannot be shown is a name**, to be clicked where there is a file. From elsewhere nothing is loaded, as before.

## Consequences

- An SVG is not shown: it can hold a script. Its name opens it in its own window, as before.
- While the Bot still writes, the name of the picture is seen, and the picture when it is done. Of an answer that was stopped
  the names stay.
- The page fetches a video whole, over the same way and with the same token as everything else.
- Nothing cleans the folder up yet, as with the pictures the person sends.
