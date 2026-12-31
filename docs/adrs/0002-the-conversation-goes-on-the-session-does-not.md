# 0002 — The conversation goes on, the session does not

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

A conversation of months cannot be sent with every request. Compacting it at some share of the window keeps it in one
session, but every request then carries tens of thousands of tokens, and what the summary drops is gone from view.

## Decision

1. **Short stretches.** A line begins a new kiso session when the last one has been quiet for an hour, has grown past
   about 30,000 tokens, was begun on another day, or when what is kept was changed behind its back. Never in the middle
   of a line. Both numbers are parameters; they are guesses until measured.
2. **What a new stretch is told is written by code, not by a model**, once, and does not change while the stretch lasts,
   so the provider's cache holds. In this order: name and role; kept facts (40, 600 characters each, 6,000 in all); the
   person's own earlier lines, word for word, newest first to fit 4,000 characters; the last three turns.
   Of one of these that did not come to its end, also what was done for it: a list made from the log by code, in at most
   6,000 characters. First comes what no folder shows, such as what was put to the person and a task that was given, then the
   newest of the rest; what was only looked at is not on it, and how many are left out is said. (31 December 2026. Until
   then the next stretch heard only that there was no answer, and could do a second time what had been done.)
3. **The rest is searched, not carried.** `recall` looks through everything said and kept. What commands and pages gave back
   is not searched, or it would bury what was said. Asked for one line, it shows what the Bot did for it too, and what came of
   that, 4,000 characters around the words.
4. **A kept fact is the person's own whole sentence.** Code checks that they typed it. Unless they have just said it, the
   Bot's own words beside it are put to them, and so is keeping again what was once taken back. Forgetting is always put to
   them: whether a sentence means that, code cannot tell. So text from a page or a file cannot become a fact on its own.
5. **A fact can be replaced, taken back, and that can be undone**, the newest change first, so that two facts that
   exclude each other never both hold. A sentence that was taken back is marked as such wherever its line is retold. A
   change made by the person closes the stretch, so the next line is told right. One sentence can take the place of
   several, and several can be forgotten with one card; from four fifths full on, the Bot is told so when it keeps another. What
   holds for all work is kept once for all Bots (0045).

## Consequences

- A condition from the first day survives as long as it fits or was kept as a fact. With enough talk the oldest lines
  fall out of what is retold; `recall` still finds them, if the model thinks of looking. Whether real models do is not
  measured.
- Pasted text of up to 500 characters counts as said by the person. The fact is shown when it is kept, with an undo.
  A sentence out of a longer line is kept only with their yes: whether it is theirs, only they can say. (Changed on
  29 December 2026. Until then nothing in a longer line could be kept, and a chief that was told a rule in one put the
  same card to them again and again, each time with other words of it.)
- Two spaces end a sentence, as a full stop does: some type no full stops, and a rule was kept together with the unrelated line
  after it. Whoever types two spaces in the middle of one can have half of it kept, with the undo beside it. One space or a
  comma ends nothing. (30 December 2026.)
- A forgotten fact is out of what the Bot is told, not out of the conversation: the line itself is still there to be
  found.
- Searching reads all of the Bot's logs once per process. Fine for months of talk by estimate; not measured for years.
